import express from "express";
import mongoose from "mongoose";
import UserFile from "../models/userFile.js";
import StudentGroup from "../models/studentGroup.js";
import PermissionSection from "../models/permissionSection.js";
import SectionGrant from "../models/sectionGrant.js";
import Topic from "../models/topic.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { requireRole } from "../middleware/requireRole.js";
import { notify } from "../services/notify.js";

const router = express.Router();
const isTeacher = requireRole("teacher", "institution_admin");
const RANK = { see: 1, assign: 2, full: 3 };
const MODES = new Set(["see", "assign", "full"]);

async function ownFile(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(400).json({ success: false, message: "Invalid doc id" }); return null; }
  const file = await UserFile.findOne({ _id: req.params.id, userId: String(req.dbUser._id) });
  if (!file) { res.status(404).json({ success: false, message: "Doc not found" }); return null; }
  return file;
}

/**
 * Re-derive SectionGrants for every student touched by this doc's class
 * assignments: grant = union of sections across all their classes (highest
 * mode wins). Students who lose every class assignment are revoked and removed
 * from file.assignedTo.
 */
async function syncDocAccess(file, teacherId, affectedEmails = []) {
  const fileId = String(file._id);
  const assignments = await ClassDocAssignment.find({ fileId }).lean();
  const groups = await StudentGroup.find({ kind: { $ne: "group" }, _id: { $in: assignments.map((a) => a.groupId) }, ownerId: teacherId }).select("members archived").lean();
  const groupById = Object.fromEntries(groups.map((g) => [String(g._id), g]));

  const union = {}; // email -> { sectionId: mode }
  for (const a of assignments) {
    const g = groupById[a.groupId];
    if (!g) continue;
    for (const m of g.members) {
      const u = (union[m.email] ||= {});
      for (const s of a.sections) {
        const k = String(s.sectionId);
        if (!u[k] || RANK[s.mode] > RANK[u[k]]) u[k] = s.mode;
      }
    }
  }

  const emails = new Set([...Object.keys(union), ...affectedEmails]);
  const ops = [];
  for (const email of emails) {
    const secs = union[email];
    if (secs && Object.keys(secs).length) {
      ops.push({ updateOne: {
        filter: { fileId, grantedToEmail: email },
        update: { $set: { sections: Object.entries(secs).map(([sectionId, mode]) => ({ sectionId, mode })), grantedBy: teacherId, status: "active" }, $setOnInsert: { fileId, grantedToEmail: email } },
        upsert: true,
      } });
    } else {
      ops.push({ updateOne: { filter: { fileId, grantedToEmail: email }, update: { $set: { status: "revoked", sections: [] } } } });
    }
  }
  if (ops.length) await SectionGrant.bulkWrite(ops, { ordered: false });

  const keep = new Set(Object.keys(union).filter((e) => Object.keys(union[e]).length));
  const removed = new Set(affectedEmails.filter((e) => !keep.has(e)));
  file.assignedTo = [...new Set([...(file.assignedTo || []).filter((e) => !removed.has(e)), ...keep])];
  await file.save();
  return { students: keep.size };
}

// GET /api/teacher/docs — library with sections, topics and class assignments
router.get("/teacher/docs", isTeacher, async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const files = await UserFile.find({ userId: teacherId }).select("fileName fileSize uploadedAt assignedTo totalPages").sort({ uploadedAt: -1 }).lean();
    const ids = files.map((f) => String(f._id));
    const [sections, topicCounts, assigns, groups] = await Promise.all([
      PermissionSection.find({ fileId: { $in: ids } }).select("fileId parseStatus topicsCreated").lean(),
      Topic.aggregate([{ $match: { fileId: { $in: ids }, level: 0 } }, { $group: { _id: "$fileId", n: { $sum: 1 } } }]),
      ClassDocAssignment.find({ fileId: { $in: ids } }).lean(),
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members archived").lean(),
    ]);
    const tc = Object.fromEntries(topicCounts.map((t) => [t._id, t.n]));
    const gName = Object.fromEntries(groups.map((g) => [String(g._id), g]));
    const docs = files.map((f) => {
      const id = String(f._id);
      const secs = sections.filter((s) => s.fileId === id);
      const classes = assigns.filter((a) => a.fileId === id && gName[a.groupId]).map((a) => ({
        _id: a.groupId, name: gName[a.groupId].name, archived: !!gName[a.groupId].archived, sections: a.sections.length, students: gName[a.groupId].members.length,
      }));
      return {
        _id: id, fileName: f.fileName, fileSize: f.fileSize, uploadedAt: f.uploadedAt, pages: f.totalPages || null,
        sections: secs.length, parsed: secs.filter((s) => s.parseStatus === "parsed").length,
        parsing: secs.filter((s) => s.parseStatus === "parsing").length, failed: secs.filter((s) => s.parseStatus === "failed").length,
        topics: tc[id] || 0, students: (f.assignedTo || []).length, classes,
      };
    });
    res.json({ success: true, docs, classrooms: groups.filter((g) => !g.archived).map((g) => ({ _id: String(g._id), name: g.name, students: g.members.length })) });
  } catch (err) {
    console.error("GET /teacher/docs error:", err);
    res.status(500).json({ success: false, message: "Failed to load docs" });
  }
});

// GET /api/teacher/docs/:id — one doc: sections with topics, class assignments, student access
router.get("/teacher/docs/:id", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const teacherId = String(req.dbUser._id);
    const fileId = String(file._id);
    const [sections, topics, assigns, groups, grants] = await Promise.all([
      PermissionSection.find({ fileId }).sort({ order: 1, pageStart: 1 }).lean(),
      Topic.find({ fileId, level: { $lte: 1 } }).select("sectionId level parentTopicId title summary").lean(),
      ClassDocAssignment.find({ fileId }).lean(),
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members archived").lean(),
      SectionGrant.find({ fileId, status: "active" }).lean(),
    ]);
    const gById = Object.fromEntries(groups.map((g) => [String(g._id), g]));
    const sectionRows = sections.map((s) => {
      const mains = topics.filter((t) => t.level === 0 && String(t.sectionId) === String(s._id));
      return {
        _id: String(s._id), title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, parseStatus: s.parseStatus, parseProgress: s.parseProgress,
        topics: mains.map((t) => ({ title: t.title, summary: t.summary || "", subtopics: topics.filter((x) => String(x.parentTopicId) === String(t._id)).map((x) => x.title) })),
      };
    });
    const legacy = topics.filter((t) => t.level === 0 && !t.sectionId);
    res.json({
      success: true,
      doc: { _id: fileId, fileName: file.fileName, uploadedAt: file.uploadedAt, fileSize: file.fileSize, pages: file.totalPages || null, students: (file.assignedTo || []).length },
      sections: sectionRows,
      legacyTopics: legacy.map((t) => ({ title: t.title, summary: t.summary || "" })),
      classes: assigns.filter((a) => gById[a.groupId]).map((a) => ({
        _id: a.groupId, name: gById[a.groupId].name, archived: !!gById[a.groupId].archived, students: gById[a.groupId].members.length,
        sections: a.sections.map((s) => ({ sectionId: String(s.sectionId), mode: s.mode })), updatedAt: a.updatedAt, createdAt: a.createdAt,
        emails: gById[a.groupId].members.map((m) => m.email),
      })),
      classrooms: groups.filter((g) => !g.archived).map((g) => ({ _id: String(g._id), name: g.name, students: g.members.length })),
      access: grants.map((g) => ({ email: g.grantedToEmail, sections: g.sections.map((s) => ({ sectionId: String(s.sectionId), mode: s.mode })) })),
    });
  } catch (err) {
    console.error("GET /teacher/docs/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to load doc" });
  }
});

// PUT /api/teacher/docs/:id/classes/:groupId  body: { sections: [{ sectionId, mode }] }
router.put("/teacher/docs/:id/classes/:groupId", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const teacherId = String(req.dbUser._id);
    const group = mongoose.isValidObjectId(req.params.groupId) && await StudentGroup.findOne({ _id: req.params.groupId, ownerId: teacherId }).lean();
    if (!group) return res.status(404).json({ success: false, message: "Classroom not found" });
    const owned = new Set((await PermissionSection.find({ fileId: String(file._id) }).select("_id").lean()).map((s) => String(s._id)));
    const sections = (req.body?.sections || [])
      .filter((s) => owned.has(String(s?.sectionId)))
      .map((s) => ({ sectionId: s.sectionId, mode: MODES.has(s.mode) ? s.mode : "assign" }));
    if (!sections.length) return res.status(400).json({ success: false, message: "Pick at least one section" });

    const existed = await ClassDocAssignment.exists({ fileId: String(file._id), groupId: String(group._id) });
    const titles = (await PermissionSection.find({ _id: { $in: sections.map((x) => x.sectionId) } }).select("title").lean()).map((x) => x.title);
    await notify(group.members.map((m) => m.email), {
      type: "doc_assigned", actorName: req.dbUser.name,
      title: existed ? `Topics updated in ${file.fileName}` : `New material in ${group.name}: ${file.fileName}`,
      body: `Sections open to you: ${titles.join(", ")}`,
      link: "/student", data: { groupId: String(group._id), groupName: group.name, fileId: String(file._id), sections: titles },
    });
    await ClassDocAssignment.updateOne(
      { fileId: String(file._id), groupId: String(group._id) },
      { $set: { sections, teacherId }, $setOnInsert: { fileId: String(file._id), groupId: String(group._id) } },
      { upsert: true }
    );
    const r = await syncDocAccess(file, teacherId, group.members.map((m) => m.email));
    res.json({ success: true, ...r });
  } catch (err) {
    console.error("PUT /teacher/docs/:id/classes error:", err);
    res.status(500).json({ success: false, message: "Failed to assign doc" });
  }
});

// DELETE /api/teacher/docs/:id/classes/:groupId — unassign doc from a class
router.delete("/teacher/docs/:id/classes/:groupId", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const teacherId = String(req.dbUser._id);
    const group = await StudentGroup.findOne({ _id: req.params.groupId, ownerId: teacherId }).lean();
    await ClassDocAssignment.deleteOne({ fileId: String(file._id), groupId: req.params.groupId });
    const r = await syncDocAccess(file, teacherId, group ? group.members.map((m) => m.email) : []);
    res.json({ success: true, ...r });
  } catch (err) {
    console.error("DELETE /teacher/docs/:id/classes error:", err);
    res.status(500).json({ success: false, message: "Failed to unassign doc" });
  }
});

// POST /api/teacher/docs/:id/sync — re-apply class assignments (e.g. after adding students to a class)
router.post("/teacher/docs/:id/sync", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const r = await syncDocAccess(file, String(req.dbUser._id));
    res.json({ success: true, ...r });
  } catch (err) {
    console.error("POST /teacher/docs/:id/sync error:", err);
    res.status(500).json({ success: false, message: "Sync failed" });
  }
});

export { syncDocAccess };
export default router;
