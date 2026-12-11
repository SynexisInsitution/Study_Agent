import mongoose from "mongoose";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { Batch } from "../models/adminConfig.js";

/**
 * Institution classes (Batch) → teacher classrooms.
 * Every subject a teacher teaches in a class (Batch.subjects row) becomes its own classroom the
 * teacher owns in the institution workspace (StudentGroup with batchId + subjectId): docs, vivas,
 * homework, stream — scoped to that subject. Roster = the class's batch students, kept in sync.
 * Being faculty advisor does NOT create a classroom; the advisor gets the cross-subject view.
 * Returns [{ batchId, subjectId, classroomId }].
 */
export async function syncAssignedClassrooms(ws, teacherId) {
  const out = [];
  if (!ws || !teacherId) return out;
  const uid = String(teacherId), wsId = String(ws);
  const batches = await Batch.find({ institutionId: ws, archived: false, $or: [{ teacherIds: uid }, { "subjects.teacherId": uid }] })
    .select("name code year groupIds subjects advisorId teacherIds").lean();
  const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds || []) } }).select("members").lean();
  const byId = new Map(groups.map((g) => [String(g._id), g.members || []]));
  const existing = await StudentGroup.find({ ownerId: uid, workspaceId: wsId, batchId: { $ne: null } }).select("batchId subjectId members").lean();
  const key = (b, s) => `${b}|${s || ""}`;
  const mine = new Map(existing.map((c) => [key(c.batchId, c.subjectId), c]));
  const keep = new Set();

  for (const b of batches) {
    const bid = String(b._id);
    let rows = (b.subjects || []).filter((s) => s.teacherId === uid);
    // Legacy: assigned as a teacher (not just advisor) but no subject set yet → one plain classroom
    if (!rows.length && (b.teacherIds || []).includes(uid) && b.advisorId !== uid) rows = [null];
    for (const s of rows) {
      const sid = s ? String(s._id) : null;
      const k = key(bid, sid);
      const prev = mine.get(k);
      const joined = new Map((prev?.members || []).map((m) => [m.email, m.joinedAt]));
      const roster = new Map();
      (b.groupIds || []).forEach((id) => (byId.get(String(id)) || []).forEach((m) => {
        if (!roster.has(m.email)) roster.set(m.email, { name: m.name || "", email: m.email, joinedAt: joined.get(m.email) || new Date() });
      }));
      const base = s ? `${b.name} · ${s.subject}` : b.name;
      const set = {
        description: [s?.subjectCode, s?.credits != null ? `${s.credits} credits` : "", b.code, b.year].filter(Boolean).join(" · "),
        members: [...roster.values()], linkedGroups: (b.groupIds || []).map(String), archived: false, archivedAt: null,
      };
      for (const name of [base, `${base} (assigned)`, `${base} (${(sid || bid).slice(-4)})`]) {
        try {
          const doc = await StudentGroup.findOneAndUpdate({ ownerId: uid, workspaceId: wsId, batchId: bid, subjectId: sid },
            { $set: { ...set, name }, $setOnInsert: { kind: "classroom" } },
            { upsert: true, returnDocument: "after", projection: { _id: 1 } }).lean();
          out.push({ batchId: bid, subjectId: sid, classroomId: String(doc._id) });
          keep.add(k);
          break;
        } catch (e) { if (e?.code !== 11000) throw e; }
      }
    }
  }
  const goneRooms = existing.filter((c) => !keep.has(key(c.batchId, c.subjectId)));
  const gone = goneRooms.map((c) => c._id);
  if (gone.length) await StudentGroup.updateMany({ _id: { $in: gone }, workspaceId: wsId }, { $set: { archived: true, archivedAt: new Date() } });
  if (goneRooms.length) await detachDocsOfGoneRooms(goneRooms, uid);
  return out;
}

/** fileId → subjectId for one class: docs assigned to its subject classrooms, else the owner's only subject. */
export async function subjectOfFiles(batch, fileIds) {
  const map = new Map();
  const subjects = batch.subjects || [];
  if (!subjects.length || !fileIds.length) return map;
  const rooms = await StudentGroup.find({ batchId: String(batch._id), subjectId: { $ne: null } }).select("subjectId").lean();
  const roomSubject = new Map(rooms.map((r) => [String(r._id), r.subjectId]));
  const assigns = rooms.length ? await ClassDocAssignment.find({ groupId: { $in: [...roomSubject.keys()] }, fileId: { $in: fileIds } }).select("fileId groupId").lean() : [];
  assigns.forEach((a) => !map.has(a.fileId) && map.set(a.fileId, roomSubject.get(a.groupId)));
  const rest = fileIds.filter((f) => !map.has(f));
  if (rest.length) {
    const owners = await UserFile.find({ _id: { $in: rest } }).select("userId").lean();
    for (const f of owners) {
      const own = subjects.filter((s) => s.teacherId === String(f.userId));
      if (own.length === 1) map.set(String(f._id), String(own[0]._id));
    }
  }
  return map;
}

/**
 * Suggested by Claude: the teacher lost this subject (moved to another teacher / removed) while the class is
 * still active → the docs they assigned there become UNASSIGNED in their library and the students lose access.
 * An archived class keeps its docs (restoring the class brings everything back). Rows are marked, not deleted,
 * so old viva results still follow the subject (classVivaScope / subjectOfFiles read them).
 */
async function detachDocsOfGoneRooms(goneRooms, teacherId) {
  const active = new Set((await Batch.find({ _id: { $in: goneRooms.map((c) => c.batchId).filter(Boolean) }, archived: false }).select("_id").lean()).map((b) => String(b._id)));
  const rooms = goneRooms.filter((c) => active.has(String(c.batchId)));
  if (!rooms.length) return;
  const roomIds = rooms.map((c) => String(c._id));
  const rows = await ClassDocAssignment.find({ groupId: { $in: roomIds }, detachedAt: null }).select("fileId groupId").lean();
  if (!rows.length) return;
  await ClassDocAssignment.updateMany({ groupId: { $in: roomIds }, detachedAt: null }, { $set: { detachedAt: new Date() } });
  const emailsOf = new Map(rooms.map((c) => [String(c._id), (c.members || []).map((m) => m.email)]));
  const { syncDocAccess } = await import("../Route/teacherDocRoutes.js"); // lazy: avoids an import cycle
  for (const fileId of new Set(rows.map((r) => r.fileId))) {
    const file = mongoose.isValidObjectId(fileId) ? await UserFile.findById(fileId).setOptions({ allWorkspaces: true }) : null;
    if (!file) continue;
    const affected = [...new Set(rows.filter((r) => r.fileId === fileId).flatMap((r) => emailsOf.get(r.groupId) || []))];
    await syncDocAccess(file, String(teacherId), affected).catch((e) => console.warn("[docs] access resync failed:", e.message));
  }
}
