import StudentGroup from "../models/studentGroup.js";
import { Batch } from "../models/adminConfig.js";

/**
 * Institution classes (Batch) assigned to a teacher become real classrooms the teacher owns
 * in that institution's workspace (StudentGroup with batchId). The teacher then uses them like
 * any class: docs, vivas, homework, stream. Roster = students of the class's batches, kept in sync.
 * Returns Map(batchId → classroomId).
 */
export async function syncAssignedClassrooms(ws, teacherId) {
  const out = new Map();
  if (!ws || !teacherId) return out;
  const uid = String(teacherId), wsId = String(ws);
  const batches = await Batch.find({ institutionId: ws, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }] })
    .select("name code year groupIds subjects").lean();
  const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds || []) } }).select("members").lean();
  const byId = new Map(groups.map((g) => [String(g._id), g.members || []]));
  const existing = await StudentGroup.find({ ownerId: uid, workspaceId: wsId, batchId: { $ne: null } }).select("batchId members name").lean();
  const mine = new Map(existing.map((c) => [c.batchId, c]));

  for (const b of batches) {
    const bid = String(b._id);
    const prev = mine.get(bid);
    const joined = new Map((prev?.members || []).map((m) => [m.email, m.joinedAt]));
    const roster = new Map();
    (b.groupIds || []).forEach((id) => (byId.get(String(id)) || []).forEach((m) => {
      if (!roster.has(m.email)) roster.set(m.email, { name: m.name || "", email: m.email, joinedAt: joined.get(m.email) || new Date() });
    }));
    const set = {
      description: [
        (b.subjects || []).filter((x) => x.teacherId === uid).map((x) => [x.subject, x.credits != null ? `${x.credits} cr` : ""].filter(Boolean).join(" · ")).join(", "),
        b.code, b.year,
      ].filter(Boolean).join(" · "),
      members: [...roster.values()], linkedGroups: (b.groupIds || []).map(String), archived: false, archivedAt: null,
    };
    const filter = { ownerId: uid, workspaceId: wsId, batchId: bid };
    for (const name of [b.name, `${b.name} (assigned)`, `${b.name} (${bid.slice(-4)})`]) {
      try {
        const doc = await StudentGroup.findOneAndUpdate(filter,
          { $set: { ...set, ...(prev ? {} : { name }) }, $setOnInsert: { kind: "classroom", ...(prev ? {} : {}) } },
          { upsert: true, returnDocument: "after", projection: { _id: 1 } }).lean();
        out.set(bid, String(doc._id));
        break;
      } catch (e) { if (e?.code !== 11000) throw e; }
    }
  }
  // Unassigned / archived classes → archive the mirror (data kept)
  const gone = existing.filter((c) => !out.has(c.batchId)).map((c) => c._id);
  if (gone.length) await StudentGroup.updateMany({ _id: { $in: gone }, workspaceId: wsId }, { $set: { archived: true, archivedAt: new Date() } });
  return out;
}
