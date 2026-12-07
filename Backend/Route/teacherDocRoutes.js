import express from "express";
import mongoose from "mongoose";
import UserFile from "../models/userFile.js";
import StudentGroup from "../models/studentGroup.js";
import PermissionSection from "../models/permissionSection.js";
import SectionGrant from "../models/sectionGrant.js";
import Topic from "../models/topic.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { Batch, Department, InstitutionStudent, instOwner } from "../models/adminConfig.js";
import { currentWorkspace } from "../services/workspaceContext.js";
import { requireRole } from "../middleware/requireRole.js";
import { notify } from "../services/notify.js";
import { matchQ, paginate, pageParams, pageMeta } from "../middleware/paginate.js";
import { ensureTotalPages } from "../services/pageCount.js";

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
        const o = (a.overrides || []).find((x) => x.email === m.email && x.sectionId === k);
        const mode = o ? o.mode : s.mode;
        if (mode === "none") continue;
        if (!u[k] || RANK[mode] > RANK[u[k]]) u[k] = mode;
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
router.get("/teacher/docs", paginate("docs", {
  // ?unassigned=1 ?cls=all|none|<classId> ?q=
  filter: (req, d) => {
    if (req.query.unassigned === "1" && d.classes.length) return false;
    const cls = String(req.query.cls || "all");
    if (cls === "none" ? d.classes.length : cls !== "all" && !d.classes.some((c) => c._id === cls)) return false;
    return matchQ(req, d, ["fileName"]);
  },
  extra: (req, docs) => {
    const base = req.query.unassigned === "1" ? docs.filter((d) => !d.classes.length) : docs;
    return { totals: { docs: base.length, topics: base.reduce((n, d) => n + d.topics, 0), sections: base.reduce((n, d) => n + d.sections, 0), unassigned: docs.filter((d) => !d.classes.length).length } };
  },
}), isTeacher, async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const files = await UserFile.find({ userId: teacherId }).select("fileName fileSize uploadedAt assignedTo assignedDepartments totalPages").sort({ uploadedAt: -1 }).lean();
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
        assignedDepartments: f.assignedDepartments || [],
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
      req.query.sections === "0" || req.query.lite === "1"
        ? Topic.find({ fileId, level: 0 }).select("sectionId level title summary").lean()
        : Topic.find({ fileId, level: { $lte: 1 } }).select("sectionId level parentTopicId title summary").lean(),
      ClassDocAssignment.find({ fileId }).lean(),
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members archived").lean(),
      SectionGrant.find({ fileId, status: "active" }).lean(),
    ]);
    const gById = Object.fromEntries(groups.map((g) => [String(g._id), g]));
    const lite = req.query.lite === "1"; // ?lite=1 → no topic arrays (sections list has its own paginated API)
    const sectionRows = sections.map((s) => {
      const mains = topics.filter((t) => t.level === 0 && String(t.sectionId) === String(s._id));
      return {
        _id: String(s._id), title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, parseStatus: s.parseStatus, parseProgress: s.parseProgress,
        topicCount: mains.length,
        topics: lite ? [] : mains.map((t) => ({ title: t.title, summary: t.summary || "", subtopics: topics.filter((x) => String(x.parentTopicId) === String(t._id)).map((x) => x.title) })),
      };
    });
    const legacy = topics.filter((t) => t.level === 0 && !t.sectionId);
    res.json({
      success: true,
      doc: { _id: fileId, fileName: file.fileName, uploadedAt: file.uploadedAt, fileSize: file.fileSize, pages: await ensureTotalPages(file), students: (file.assignedTo || []).length, assignedDepartments: file.assignedDepartments || [] },
      // ?sections=0 → no section list at all (doc page: the Sections tab pages /sections itself)
      ...(req.query.sections === "0" ? {} : { sections: sectionRows }),
      sectionStats: {
        total: sectionRows.length,
        parsed: sectionRows.filter((x) => x.parseStatus === "parsed").length,
        parsing: sectionRows.filter((x) => x.parseStatus === "parsing").length,
        failed: sectionRows.filter((x) => x.parseStatus === "failed").length,
        topics: sectionRows.reduce((n, x) => n + x.topicCount, 0),
      },
      legacyTopics: legacy.map((t) => ({ title: t.title, summary: t.summary || "" })),
      classes: assigns.filter((a) => gById[a.groupId]).map((a) => ({
        _id: a.groupId, name: gById[a.groupId].name, archived: !!gById[a.groupId].archived, students: gById[a.groupId].members.length,
        sections: a.sections.map((s) => ({ sectionId: String(s.sectionId), mode: s.mode })), updatedAt: a.updatedAt, createdAt: a.createdAt,
        emails: gById[a.groupId].members.map((m) => m.email),
        members: gById[a.groupId].members.map((m) => ({ email: m.email, name: m.name || "" })),
        overrides: a.overrides || [],
      })),
      classrooms: groups.filter((g) => !g.archived).map((g) => ({ _id: String(g._id), name: g.name, students: g.members.length })),
      accessCount: grants.length,
      ...(req.query.sections === "0" ? {} : { access: grants.map((g) => ({ email: g.grantedToEmail, sections: g.sections.map((s) => ({ sectionId: String(s.sectionId), mode: s.mode, title: sections.find((x) => String(x._id) === String(s.sectionId))?.title || "Section" })) })) }),
    });
  } catch (err) {
    console.error("GET /teacher/docs/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to load doc" });
  }
});

/**
 * GET /api/teacher/docs/:id/sections — paginated sections (DB-level skip/limit).
 * Query: page (default 1), limit (default 20, max 100), q (title), status (unparsed|parsing|parsed|failed),
 *        classId (only sections that classroom studies), topics=1 (include topic list per section)
 * Returns: sections, pagination, summary { total, parsed, topics }.
 */
router.get("/teacher/docs/:id/sections", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const fileId = String(file._id);
    const p = pageParams({ query: { page: req.query.page || "1", limit: req.query.limit } });
    const filter = { fileId };
    const q = String(req.query.q || "").trim();
    if (q) filter.title = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    if (["unparsed", "parsing", "parsed", "failed"].includes(req.query.status)) filter.parseStatus = req.query.status;
    if (req.query.classId) {
      const a = await ClassDocAssignment.findOne({ fileId, groupId: String(req.query.classId) }).lean();
      filter._id = { $in: (a?.sections || []).map((x) => x.sectionId) };
    }
    const [rows, total, allSummary] = await Promise.all([
      PermissionSection.find(filter).sort({ order: 1, pageStart: 1 }).skip(p.skip).limit(p.limit).lean(),
      PermissionSection.countDocuments(filter),
      PermissionSection.aggregate([{ $match: { fileId } }, { $group: { _id: null, total: { $sum: 1 }, parsed: { $sum: { $cond: [{ $eq: ["$parseStatus", "parsed"] }, 1, 0] } }, topics: { $sum: { $ifNull: ["$topicsCreated", 0] } } } }]),
    ]);
    const withTopics = req.query.topics === "1";
    const ids = rows.map((r) => r._id);
    const topics = withTopics
      ? await Topic.find({ fileId, sectionId: { $in: ids }, level: { $lte: 1 } }).select("sectionId level parentTopicId title summary").lean()
      : await Topic.find({ fileId, sectionId: { $in: ids }, level: 0 }).select("sectionId").lean();
    const sections = rows.map((s) => {
      const mains = topics.filter((t) => t.level === 0 && String(t.sectionId) === String(s._id));
      return {
        _id: String(s._id), title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, order: s.order, createdAt: s.createdAt,
        parseStatus: s.parseStatus, parseProgress: s.parseProgress, parseError: s.parseError, topicsCreated: s.topicsCreated,
        topicCount: mains.length,
        ...(withTopics ? { topics: mains.map((t) => ({ title: t.title, summary: t.summary || "", subtopics: topics.filter((x) => String(x.parentTopicId) === String(t._id)).map((x) => x.title) })) } : {}),
      };
    });
    const sm = allSummary[0] || { total: 0, parsed: 0, topics: 0 };
    res.json({ success: true, sections, pagination: pageMeta(p, total), summary: { total: sm.total, parsed: sm.parsed, topics: sm.topics } });
  } catch (err) {
    console.error("GET /teacher/docs/:id/sections error:", err);
    res.status(500).json({ success: false, message: "Failed to load sections" });
  }
});

/**
 * GET /api/teacher/docs/:id/access — students who can open this doc (paginated, searchable).
 * Query: page (default 1), limit (default 20, max 100), q (name or email), tab (all | direct | <classId>)
 * Returns: access [{ email, name, classes:[{_id,name}], sections:[{sectionId,title,mode}] }], pagination,
 *          tabs [{ _id, name, n }] (counts ignore q so the tab badges stay stable).
 */
router.get("/teacher/docs/:id/access", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const fileId = String(file._id), teacherId = String(req.dbUser._id);
    const [grants, assigns, groups, sections] = await Promise.all([
      SectionGrant.find({ fileId, status: "active" }).lean(),
      ClassDocAssignment.find({ fileId }).lean(),
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members").lean(),
      PermissionSection.find({ fileId }).select("title").lean(),
    ]);
    const assigned = groups.filter((g) => assigns.some((a) => a.groupId === String(g._id)));
    const title = Object.fromEntries(sections.map((x) => [String(x._id), x.title]));
    const rows = grants.map((g) => {
      const email = g.grantedToEmail;
      const cls = assigned.filter((c) => c.members.some((m) => m.email === email));
      const member = cls.flatMap((c) => c.members).find((m) => m.email === email);
      return {
        email, name: member?.name || "",
        classes: cls.map((c) => ({ _id: String(c._id), name: c.name })),
        sections: (g.sections || []).map((x) => ({ sectionId: String(x.sectionId), mode: x.mode, title: title[String(x.sectionId)] || "Section" })),
      };
    });
    const inTab = (r, tab) => tab === "all" || (tab === "direct" ? !r.classes.length : r.classes.some((c) => c._id === tab));
    const tabs = [
      { _id: "all", name: "All students", n: rows.length },
      ...assigned.map((c) => ({ _id: String(c._id), name: c.name, n: rows.filter((r) => inTab(r, String(c._id))).length })),
      ...(rows.some((r) => !r.classes.length) ? [{ _id: "direct", name: "Direct shares", n: rows.filter((r) => !r.classes.length).length }] : []),
    ];
    const tab = String(req.query.tab || "all");
    const q = String(req.query.q || "").trim().toLowerCase();
    const filtered = rows
      .filter((r) => inTab(r, tab) && (!q || `${r.name} ${r.email}`.toLowerCase().includes(q)))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    const p = pageParams({ query: { page: req.query.page || "1", limit: req.query.limit } });
    res.json({ success: true, access: filtered.slice(p.skip, p.skip + p.limit), pagination: pageMeta(p, filtered.length), tabs });
  } catch (err) {
    console.error("GET /teacher/docs/:id/access error:", err);
    res.status(500).json({ success: false, message: "Failed to load student access" });
  }
});

/** GET /api/teacher/docs/:id/sections/:sectionId — one section with all its topics + tags. */
router.get("/teacher/docs/:id/sections/:sectionId", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    if (!mongoose.isValidObjectId(req.params.sectionId)) return res.status(400).json({ success: false, message: "Invalid section id" });
    const s = await PermissionSection.findOne({ _id: req.params.sectionId, fileId: String(file._id) }).lean();
    if (!s) return res.status(404).json({ success: false, message: "Section not found" });
    const topics = await Topic.find({ fileId: String(file._id), sectionId: s._id, level: { $lte: 1 } }).select("level parentTopicId title summary").lean();
    const mains = topics.filter((t) => t.level === 0);
    res.json({
      success: true,
      doc: { _id: String(file._id), fileName: file.fileName },
      section: {
        _id: String(s._id), title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, parseStatus: s.parseStatus,
        topics: mains.map((t) => ({ title: t.title, summary: t.summary || "", subtopics: topics.filter((x) => String(x.parentTopicId) === String(t._id)).map((x) => x.title) })),
      },
    });
  } catch (err) {
    console.error("GET /teacher/docs/:id/sections/:sectionId error:", err);
    res.status(500).json({ success: false, message: "Failed to load section" });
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
    const ownedSecs = await PermissionSection.find({ fileId: String(file._id) }).select("_id parseStatus").lean();
    const owned = new Set(ownedSecs.map((s) => String(s._id)));
    const parsedSet = new Set(ownedSecs.filter((s) => s.parseStatus === "parsed").map((s) => String(s._id)));
    const existingDoc = await ClassDocAssignment.findOne({ fileId: String(file._id), groupId: String(group._id) }).select("sections").lean();
    const prevModeBySid = Object.fromEntries((existingDoc?.sections || []).map((x) => [String(x.sectionId), x.mode]));

    // { allSections: true } → give the class every parsed section (Chat)
    const sections = (req.body?.allSections ? [...parsedSet].map((sectionId) => ({ sectionId, mode: "assign" })) : (req.body?.sections || []))
      .filter((s) => owned.has(String(s?.sectionId)))
      .map((s) => ({ sectionId: s.sectionId, mode: MODES.has(s.mode) ? s.mode : "assign" }));

    const blocked = sections.find(
      (s) => !parsedSet.has(String(s.sectionId)) && (s.mode === "assign" || s.mode === "full") && prevModeBySid[String(s.sectionId)] !== s.mode
    );
    if (blocked) {
      return res.status(400).json({ success: false, message: "Chat access cannot be granted until the section is parsed." });
    }
    // Empty list is allowed: the doc stays assigned to the class with every section set to "No access".

    const existed = !!existingDoc;
    const titles = (await PermissionSection.find({ _id: { $in: sections.map((x) => x.sectionId) } }).select("title").lean()).map((x) => x.title);
    if (sections.length) await notify(group.members.map((m) => m.email), {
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
/**
 * PUT /api/teacher/docs/:id/classes/:groupId/overrides
 * { email, sectionId, mode: "none"|"assign"|"see"|"full"|null } — null clears the exception.
 * Also accepts { sectionId, mode } without email to change the class default for that section.
 */
router.put("/teacher/docs/:id/classes/:groupId/overrides", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const teacherId = String(req.dbUser._id);
    const a = await ClassDocAssignment.findOne({ fileId: String(file._id), groupId: req.params.groupId });
    if (!a) return res.status(404).json({ success: false, message: "Doc isn't assigned to this class" });
    const group = await StudentGroup.findOne({ _id: req.params.groupId, ownerId: teacherId }).lean();
    if (!group) return res.status(404).json({ success: false, message: "Classroom not found" });
    const { email, sectionId, mode } = req.body || {};
    const sid = String(sectionId || "");
    if (!a.sections.some((s) => String(s.sectionId) === sid)) return res.status(400).json({ success: false, message: "Section isn't open to this class" });
    if (!email) {
      if (!["assign", "see", "full"].includes(mode)) return res.status(400).json({ success: false, message: "Bad mode" });
      a.sections.forEach((s) => { if (String(s.sectionId) === sid) s.mode = mode; });
      a.markModified("sections");
    } else {
      const e = String(email).toLowerCase();
      if (!group.members.some((m) => m.email === e)) return res.status(400).json({ success: false, message: "Not a student of this class" });
      a.overrides = (a.overrides || []).filter((o) => !(o.email === e && o.sectionId === sid));
      if (mode && ["none", "assign", "see", "full"].includes(mode)) a.overrides.push({ email: e, sectionId: sid, mode });
    }
    await a.save();
    const r = await syncDocAccess(file, teacherId, email ? [String(email).toLowerCase()] : group.members.map((m) => m.email));
    res.json({ success: true, ...r });
  } catch (err) {
    console.error("overrides:", err);
    res.status(500).json({ success: false, message: "Couldn't update access" });
  }
});

// POST /api/teacher/docs/:id/assign-department — HOD assigns doc to their whole department
router.post("/teacher/docs/:id/assign-department", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const ws = currentWorkspace();
    if (!ws) return res.status(403).json({ success: false, message: "Switch to an institution workspace first" });
    const uid = String(req.dbUser._id);
    const myDepts = await Department.find({ institutionId: ws, hodId: uid }).lean();
    if (!myDepts.length) return res.status(403).json({ success: false, message: "Only an HOD can assign to a whole department" });

    const reqDeptId = String(req.body?.departmentId || "");
    const dept = myDepts.find((d) => String(d._id) === reqDeptId) || myDepts[0];
    const did = String(dept._id);

    const [deptBatches, dirStudents] = await Promise.all([
      StudentGroup.find({ ownerId: instOwner(ws), kind: "group", departmentId: did }).select("_id members").lean(),
      InstitutionStudent.find({ institutionId: ws, departmentId: did }).select("email").lean(),
    ]);
    const deptBatchIds = deptBatches.map((g) => String(g._id));
    const deptClasses = await Batch.find({
      institutionId: ws,
      archived: false,
      $or: [{ departmentId: did }, ...(deptBatchIds.length ? [{ groupIds: { $in: deptBatchIds } }] : [])],
    }).select("_id").lean();
    const deptClassIds = deptClasses.map((c) => String(c._id));
    const classrooms = deptClassIds.length
      ? await StudentGroup.find({ workspaceId: String(ws), kind: { $ne: "group" }, archived: { $ne: true }, batchId: { $in: deptClassIds } }).select("_id members").lean()
      : [];

    const emails = new Set([
      ...dirStudents.map((s) => String(s.email).toLowerCase()),
      ...deptBatches.flatMap((g) => (g.members || []).map((m) => String(m.email).toLowerCase())),
      ...classrooms.flatMap((c) => (c.members || []).map((m) => String(m.email).toLowerCase())),
    ]);

    const fileId = String(file._id);
    const secs = await PermissionSection.find({ fileId }).select("_id").lean();
    if (secs.length && emails.size) {
      const secPairs = secs.map((s) => ({ sectionId: String(s._id), mode: "assign" }));
      await SectionGrant.bulkWrite(
        [...emails].map((email) => ({
          updateOne: {
            filter: { fileId, grantedToEmail: email },
            update: { $set: { sections: secPairs, grantedBy: uid, status: "active" }, $setOnInsert: { fileId, grantedToEmail: email } },
            upsert: true,
          },
        })),
        { ordered: false }
      );
    }

    if (secs.length && classrooms.length) {
      const secPairs = secs.map((s) => ({ sectionId: String(s._id), mode: "assign" }));
      await ClassDocAssignment.bulkWrite(
        classrooms.map((c) => ({
          updateOne: {
            filter: { fileId, groupId: String(c._id) },
            update: { $set: { sections: secPairs, ownerId: uid }, $setOnInsert: { fileId, groupId: String(c._id) } },
            upsert: true,
          },
        })),
        { ordered: false }
      );
    }

    file.assignedTo = [...new Set([...(file.assignedTo || []).map((e) => String(e).toLowerCase()), ...emails])];
    const existing = (file.assignedDepartments || []).filter((d) => String(d.departmentId) !== did);
    file.assignedDepartments = [
      ...existing,
      { departmentId: did, name: dept.name, code: dept.code || "", assignedBy: uid, assignedAt: new Date() },
    ];
    await file.save();

    res.json({
      success: true,
      department: { _id: did, name: dept.name, code: dept.code || "" },
      students: emails.size,
      assignedDepartments: file.assignedDepartments,
    });
  } catch (err) {
    console.error("POST /teacher/docs/:id/assign-department:", err);
    res.status(500).json({ success: false, message: "Failed to assign doc to department" });
  }
});

// DELETE /api/teacher/docs/:id/departments/:deptId — remove department assignment badge
router.delete("/teacher/docs/:id/departments/:deptId", isTeacher, async (req, res) => {
  try {
    const file = await ownFile(req, res);
    if (!file) return;
    const did = String(req.params.deptId || "");
    file.assignedDepartments = (file.assignedDepartments || []).filter((d) => String(d.departmentId) !== did);
    await file.save();
    await syncDocAccess(file, String(req.dbUser._id));
    res.json({ success: true, assignedDepartments: file.assignedDepartments });
  } catch (err) {
    console.error("DELETE /teacher/docs/:id/departments/:deptId:", err);
    res.status(500).json({ success: false, message: "Failed to unassign department" });
  }
});

export default router;
