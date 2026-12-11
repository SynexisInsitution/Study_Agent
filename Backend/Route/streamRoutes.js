import express from "express";
import mongoose from "mongoose";
import Announcement from "../models/announcement.js";
import ClassEvent from "../models/classEvent.js";
import StreamComment from "../models/streamComment.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Homework } from "../models/homework.js";
import { requireRole } from "../middleware/requireRole.js";
import { paginate, pageParams, pageMeta } from "../middleware/paginate.js";
import { notify } from "../services/notify.js";

/**
 * Classroom stream (Google-Classroom style): announcements + assignments + vivas + docs,
 * newest first, plus upcoming due dates for the calendar.
 *   GET    /teacher/classrooms/:id/stream
 *   POST   /teacher/classrooms/:id/announcements   { text }
 *   PATCH  /teacher/announcements/:aid             { text?, pinned? }
 *   DELETE /teacher/announcements/:aid
 */
const router = express.Router();
const isTeacher = requireRole("teacher", "institution_admin");
const isId = (v) => mongoose.isValidObjectId(v);

async function ownClass(req, res) {
  const c = isId(req.params.id) && await StudentGroup.findOne({ _id: req.params.id, ownerId: String(req.dbUser._id), kind: { $ne: "group" } }).lean();
  if (!c) res.status(404).json({ success: false, message: "Classroom not found" });
  return c;
}

router.get("/teacher/classrooms/:id/stream", paginate("items", {
  // ?kind=all|announcement|...
  filter: (req, i) => !req.query.kind || req.query.kind === "all" || i.kind === req.query.kind,
}), isTeacher, async (req, res) => {
  try {
    const c = await ownClass(req, res);
    if (!c) return;
    const cid = String(c._id);
    const ids = [cid, ...(c.linkedGroups || [])];
    const [ann, hw, vivas, docs, events] = await Promise.all([
      Announcement.find({ classId: cid }).lean(),
      Homework.find({ ownerId: String(req.dbUser._id), groupIds: { $in: ids } }).select("title questions maxMarks dueAt createdAt studentEmails").lean(),
      VivaAssignment.find({ ownerId: String(req.dbUser._id), groupIds: { $in: ids } }).select("title sectionTitle difficulty count dueAt createdAt fileId").lean(),
      ClassDocAssignment.find({ detachedAt: null, groupId: cid }).lean(),
      ClassEvent.find({ classId: cid }).lean(),
    ]);
    const files = await UserFile.find({ _id: { $in: [...docs.map((d) => d.fileId), ...vivas.map((v) => v.fileId)].filter(isId) } }).select("fileName").lean();
    const fName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));

    const items = [
      ...ann.map((a) => ({ kind: "announcement", _id: String(a._id), text: a.text, pinned: a.pinned, at: a.createdAt, editedAt: a.updatedAt > a.createdAt ? a.updatedAt : null })),
      ...hw.map((h) => ({ kind: "assignment", _id: String(h._id), title: h.title, meta: `${h.questions.length} question${h.questions.length === 1 ? "" : "s"} · ${h.maxMarks} marks`, dueAt: h.dueAt, at: h.createdAt, href: `/teacher/assignments/${h._id}` })),
      ...vivas.map((v) => ({ kind: "viva", _id: String(v._id), title: v.title, meta: `${fName[v.fileId] || "Doc"}${v.sectionTitle ? ` · ${v.sectionTitle}` : ""} · ${v.count} questions · ${v.difficulty}`, dueAt: v.dueAt, at: v.createdAt, href: "/teacher/vivas" })),
      ...events.map((e) => ({ kind: "event", _id: String(e._id), title: e.title, description: e.description, location: e.location, startAt: e.startAt, endAt: e.endAt, dueAt: e.startAt, at: e.createdAt, meta: e.location || "" })),
      ...docs.map((d) => ({ kind: "doc", _id: String(d._id), title: fName[d.fileId] || "Doc", meta: `${d.sections.length} section${d.sections.length === 1 ? "" : "s"} shared`, at: d.createdAt, href: `/teacher/docs/${d.fileId}` })),
    ];
    const comments = await StreamComment.find({ classId: cid }).sort({ createdAt: 1 }).lean();
    items.forEach((i) => { i.comments = comments.filter((c) => c.itemId === i._id && c.itemKind === i.kind).map((c) => ({ _id: String(c._id), name: c.authorName || c.authorEmail, email: c.authorEmail, role: c.role, text: c.text, at: c.createdAt })); });
    items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.at) - new Date(a.at));

    const upcoming = items.filter((i) => i.dueAt).map((i) => ({ kind: i.kind, _id: i._id, title: i.title, dueAt: i.dueAt, href: i.href }))
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    res.json({ success: true, items, upcoming });
  } catch (err) {
    console.error("stream:", err);
    res.status(500).json({ success: false, message: "Couldn't load the stream" });
  }
});

/**
 * GET /api/teacher/recent-work?page&limit&q — vivas + written assignments in ONE list, newest first
 * (sidebar "Recent"). Each item: { _id, kind: "viva"|"assignment", title, meta, createdAt, dueAt }.
 */
router.get("/teacher/recent-work", isTeacher, async (req, res) => {
  try {
    const ownerId = String(req.dbUser._id);
    const q = String(req.query.q || "").trim();
    const rx = q ? { title: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } } : {};
    const p = pageParams({ query: { page: req.query.page || "1", limit: req.query.limit } });
    const need = p.skip + p.limit; // newest `need` of each kind is enough to build this page
    const [vivas, hw, nV, nH] = await Promise.all([
      VivaAssignment.find({ ownerId, ...rx }).sort({ createdAt: -1 }).limit(need).select("title createdAt dueAt studentEmails").lean(),
      Homework.find({ ownerId, ...rx }).sort({ createdAt: -1 }).limit(need).select("title createdAt dueAt").lean(),
      VivaAssignment.countDocuments({ ownerId, ...rx }),
      Homework.countDocuments({ ownerId, ...rx }),
    ]);
    const merged = [
      ...vivas.map((v) => ({ _id: String(v._id), kind: "viva", title: String(v.title || "").replace(/^viva:\s*/i, ""), meta: "Viva", createdAt: v.createdAt, dueAt: v.dueAt })),
      ...hw.map((h) => ({ _id: String(h._id), kind: "assignment", title: h.title, meta: "Written", createdAt: h.createdAt, dueAt: h.dueAt })),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ success: true, items: merged.slice(p.skip, p.skip + p.limit), pagination: pageMeta(p, nV + nH) });
  } catch (err) {
    console.error("recent-work:", err);
    res.status(500).json({ success: false, message: "Couldn't load recent work" });
  }
});

/**
 * GET /api/teacher/calendar?from=ISO&to=ISO — everything dated across all of this
 * teacher's classrooms: events, assignment deadlines, viva deadlines.
 */
router.get("/teacher/calendar", isTeacher, async (req, res) => {
  try {
    const ownerId = String(req.dbUser._id);
    const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 45 * 864e5);
    const to = req.query.to ? new Date(req.query.to) : new Date(Date.now() + 90 * 864e5);
    const classes = await StudentGroup.find({ ownerId, kind: { $ne: "group" }, archived: { $ne: true } }).select("name linkedGroups").lean();
    const groups = await StudentGroup.find({ ownerId, kind: "group" }).select("name").lean();
    const cName = Object.fromEntries(classes.map((c) => [String(c._id), c.name]));
    const gName = Object.fromEntries(groups.map((g) => [String(g._id), g.name]));
    // which classroom(s) an assignment/viva belongs to: direct class ids, or classes linking its groups
    const classesOf = (ids = []) => [...new Set(ids.flatMap((id) => cName[id] ? [id] : classes.filter((c) => (c.linkedGroups || []).includes(id)).map((c) => String(c._id))))];
    const [events, hw, vivas] = await Promise.all([
      ClassEvent.find({ ownerId, startAt: { $gte: from, $lte: to } }).lean(),
      Homework.find({ ownerId, dueAt: { $gte: from, $lte: to } }).select("title dueAt groupIds maxMarks").lean(),
      VivaAssignment.find({ ownerId, dueAt: { $gte: from, $lte: to } }).select("title dueAt groupIds count").lean(),
    ]);
    const items = [
      ...events.filter((e) => cName[e.classId]).map((e) => ({ kind: "event", _id: String(e._id), title: e.title, at: e.startAt, end: e.endAt, location: e.location, description: e.description, classIds: [e.classId], href: `/teacher/classrooms/${e.classId}?tab=Stream` })),
      ...hw.map((h) => ({ kind: "assignment", _id: String(h._id), title: h.title, at: h.dueAt, meta: `${h.maxMarks} marks`, classIds: classesOf(h.groupIds), groups: (h.groupIds || []).filter((g) => gName[g]).map((g) => gName[g]), href: `/teacher/assignments/${h._id}` })),
      ...vivas.map((v) => ({ kind: "viva", _id: String(v._id), title: v.title, at: v.dueAt, meta: `${v.count} questions`, classIds: classesOf(v.groupIds), groups: (v.groupIds || []).filter((g) => gName[g]).map((g) => gName[g]), href: `/teacher/vivas/results/${v._id}` })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
    res.json({ success: true, items, classrooms: classes.map((c) => ({ _id: String(c._id), name: c.name })) });
  } catch (err) {
    console.error("calendar:", err);
    res.status(500).json({ success: false, message: "Couldn't load the calendar" });
  }
});

router.post("/teacher/classrooms/:id/announcements", isTeacher, async (req, res) => {
  try {
    const c = await ownClass(req, res);
    if (!c) return;
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ success: false, message: "Write something first" });
    const a = await Announcement.create({ ownerId: String(req.dbUser._id), classId: String(c._id), text: text.slice(0, 5000) });
    await notify(c.members.map((m) => m.email), {
      type: "announcement", actorName: req.dbUser.name, title: `${c.name}: new announcement`, body: text.slice(0, 200),
      link: "/student", data: { groupId: String(c._id), groupName: c.name, announcementId: String(a._id) },
    });
    res.status(201).json({ success: true, announcement: a });
  } catch (err) {
    console.error("announce:", err);
    res.status(500).json({ success: false, message: "Couldn't post" });
  }
});

router.post("/teacher/classrooms/:id/events", isTeacher, async (req, res) => {
  try {
    const c = await ownClass(req, res);
    if (!c) return;
    const b = req.body || {};
    const title = String(b.title || "").trim();
    const startAt = b.startAt && !isNaN(new Date(b.startAt)) ? new Date(b.startAt) : null;
    if (!title || !startAt) return res.status(400).json({ success: false, message: "Add a title and a start time" });
    const endAt = b.endAt && !isNaN(new Date(b.endAt)) && new Date(b.endAt) > startAt ? new Date(b.endAt) : null;
    const e = await ClassEvent.create({ ownerId: String(req.dbUser._id), classId: String(c._id), title: title.slice(0, 160), description: String(b.description || "").slice(0, 2000), location: String(b.location || "").slice(0, 200), startAt, endAt });
    await notify(c.members.map((m) => m.email), {
      type: "event", actorName: req.dbUser.name, title: `${c.name}: ${title}`,
      body: `${startAt.toLocaleString()}${e.location ? ` · ${e.location}` : ""}`, link: "/student",
      data: { groupId: String(c._id), groupName: c.name, eventId: String(e._id) },
    });
    res.status(201).json({ success: true, event: e });
  } catch (err) {
    console.error("create event:", err);
    res.status(500).json({ success: false, message: "Couldn't create the event" });
  }
});

router.delete("/teacher/events/:eid", isTeacher, async (req, res) => {
  try {
    const r = isId(req.params.eid) && await ClassEvent.deleteOne({ _id: req.params.eid, ownerId: String(req.dbUser._id) });
    if (!r?.deletedCount) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("delete event:", err);
    res.status(500).json({ success: false, message: "Couldn't delete" });
  }
});

// ── Comments (teacher + students of the class) ─────────────────────────────
const KINDS = new Set(["announcement", "assignment", "viva", "doc", "event"]);
async function postComment(c, req, res, role) {
  const { kind, itemId, text } = req.body || {};
  const t = String(text || "").trim();
  if (!KINDS.has(kind) || !itemId || !t) return res.status(400).json({ success: false, message: "Write something first" });
  const email = String(req.user?.email || "").toLowerCase();
  const name = role === "teacher" ? req.dbUser?.name : (c.members.find((m) => m.email === email)?.name || "");
  const doc = await StreamComment.create({ classId: String(c._id), itemKind: kind, itemId: String(itemId), authorEmail: email, authorName: name || email, role, text: t.slice(0, 2000) });
  // Teacher comments notify the class; student comments notify the teacher
  if (role === "teacher") await notify(c.members.map((m) => m.email), { type: "comment", actorName: name, title: `${c.name}: new comment`, body: t.slice(0, 200), link: "/student", data: { groupId: String(c._id), itemId: String(itemId) } });
  res.status(201).json({ success: true, comment: { _id: String(doc._id), name: doc.authorName, email, role, text: doc.text, at: doc.createdAt } });
}

router.post("/teacher/classrooms/:id/comments", isTeacher, async (req, res) => {
  try { const c = await ownClass(req, res); if (c) await postComment(c, req, res, "teacher"); }
  catch (err) { console.error("comment:", err); res.status(500).json({ success: false, message: "Couldn't post" }); }
});

router.delete("/teacher/comments/:cid", isTeacher, async (req, res) => {
  try {
    const cm = isId(req.params.cid) && await StreamComment.findById(req.params.cid).lean();
    const c = cm && await StudentGroup.findOne({ _id: cm.classId, ownerId: String(req.dbUser._id) }).lean();
    if (!c) return res.status(404).json({ success: false, message: "Not found" });
    await StreamComment.deleteOne({ _id: cm._id });
    res.json({ success: true });
  } catch (err) { console.error("delete comment:", err); res.status(500).json({ success: false, message: "Couldn't delete" }); }
});

// Students of the class can comment too (used by the student classroom page)
router.post("/student/classrooms/:id/comments", async (req, res) => {
  try {
    const email = String(req.user?.email || "").toLowerCase();
    const c = isId(req.params.id) && await StudentGroup.findOne({ _id: req.params.id, "members.email": email }).lean();
    if (!c) return res.status(404).json({ success: false, message: "Classroom not found" });
    await postComment(c, req, res, "student");
  } catch (err) { console.error("student comment:", err); res.status(500).json({ success: false, message: "Couldn't post" }); }
});

router.patch("/teacher/announcements/:aid", isTeacher, async (req, res) => {
  try {
    const a = isId(req.params.aid) && await Announcement.findOne({ _id: req.params.aid, ownerId: String(req.dbUser._id) });
    if (!a) return res.status(404).json({ success: false, message: "Not found" });
    if (req.body?.text !== undefined) a.text = String(req.body.text).trim().slice(0, 5000) || a.text;
    if (req.body?.pinned !== undefined) a.pinned = !!req.body.pinned;
    await a.save();
    res.json({ success: true });
  } catch (err) {
    console.error("edit announcement:", err);
    res.status(500).json({ success: false, message: "Couldn't update" });
  }
});

router.delete("/teacher/announcements/:aid", isTeacher, async (req, res) => {
  try {
    const r = isId(req.params.aid) && await Announcement.deleteOne({ _id: req.params.aid, ownerId: String(req.dbUser._id) });
    if (!r?.deletedCount) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("delete announcement:", err);
    res.status(500).json({ success: false, message: "Couldn't delete" });
  }
});

export default router;
