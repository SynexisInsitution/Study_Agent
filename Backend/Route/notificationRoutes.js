import express from "express";
import { studentClassFilter } from "../services/workspaceContext.js";
import mongoose from "mongoose";
import Notification from "../models/notification.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import User from "../models/user.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { paginate } from "../middleware/paginate.js";
import { syncDocAccess } from "./teacherDocRoutes.js";
import { ROUNDS_ENABLED, roundsVisibleFilter } from "../services/features.js";

const router = express.Router();

// Teachers see the bell for their current workspace; students can narrow to one institution
const wsFilter = (req) =>
  req.user?.role === "student"
    ? (req.studentWorkspace ? { workspaceId: req.studentWorkspace === "personal" ? null : req.studentWorkspace } : {})
    : { workspaceId: req.workspace ?? null };
const meEmail = (req) => String(req.user?.email || "").toLowerCase();

// GET /api/notifications — latest 100 + unread count
router.get("/notifications", paginate("items"), async (req, res) => {
  try {
    const email = meEmail(req);
    // Clean up pending invites to classrooms that no longer exist
    const pend = await Notification.find({ email, type: "class_invite", status: "pending" }).select("data.groupId").lean();
    if (pend.length) {
      const gids = [...new Set(pend.map((n) => String(n.data?.groupId)).filter((g) => mongoose.isValidObjectId(g)))];
      const alive = new Set((await StudentGroup.find({ _id: { $in: gids } }).select("_id").lean()).map((g) => String(g._id)));
      const dead = pend.filter((n) => !alive.has(String(n.data?.groupId))).map((n) => n._id);
      if (dead.length) await Notification.deleteMany({ _id: { $in: dead } });
    }
    const [items, unread] = await Promise.all([
      Notification.find({ email, ...wsFilter(req) }).sort({ createdAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ email, read: false, ...wsFilter(req) }),
    ]);
    res.json({ success: true, items, unread });
  } catch (err) {
    console.error("GET /notifications:", err);
    res.status(500).json({ success: false, message: "Failed to load notifications" });
  }
});

router.post("/notifications/read-all", async (req, res) => {
  await Notification.updateMany({ email: meEmail(req), read: false, ...wsFilter(req) }, { read: true });
  res.json({ success: true });
});

router.post("/notifications/:id/read", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false });
  await Notification.updateOne({ _id: req.params.id, email: meEmail(req) }, { read: true });
  res.json({ success: true });
});

// POST /api/notifications/:id/respond  body: { accept: boolean } — class invitations
router.post("/notifications/:id/respond", async (req, res) => {
  try {
    const email = meEmail(req);
    const n = mongoose.isValidObjectId(req.params.id) && await Notification.findOne({ _id: req.params.id, email, type: "class_invite" });
    if (!n) return res.status(404).json({ success: false, message: "Invitation not found" });
    if (n.status !== "pending") return res.status(409).json({ success: false, message: `Already ${n.status}` });
    const accept = !!req.body?.accept;
    const group = await StudentGroup.findById(n.data?.groupId);
    if (!group) { n.status = "declined"; n.read = true; await n.save(); return res.status(410).json({ success: false, message: "This classroom no longer exists" }); }

    if (accept) {
      group.members.forEach((m) => { if (m.email === email) m.joinedAt = new Date(); });
      group.markModified("members");
      await group.save();
    } else {
      group.members = group.members.filter((m) => m.email !== email);
      await group.save();
      const assigns = await ClassDocAssignment.find({ groupId: String(group._id) }).select("fileId").lean();
      const files = assigns.length ? await UserFile.find({ _id: { $in: assigns.map((a) => a.fileId) }, userId: group.ownerId }) : [];
      await Promise.all(files.map((file) => syncDocAccess(file, group.ownerId, [email]).catch(() => {})));
    }
    n.status = accept ? "accepted" : "declined";
    n.read = true;
    await n.save();
    res.json({ success: true, status: n.status, groupId: String(group._id) });
  } catch (err) {
    console.error("POST /notifications/:id/respond:", err);
    res.status(500).json({ success: false, message: "Could not respond" });
  }
});

// GET /api/student/classrooms — classes I've joined (or were added to before invites existed)
router.get("/student/classrooms", paginate("classrooms"), async (req, res) => {
  try {
    const email = meEmail(req);
    const [groups, pending] = await Promise.all([
      StudentGroup.find({ kind: { $ne: "group" }, "members.email": email, archived: { $ne: true }, ...roundsVisibleFilter(), ...studentClassFilter() }).lean(),
      Notification.find({ email, type: "class_invite", status: "pending" }).select("data").lean(),
    ]);
    const pendingIds = new Set(pending.map((p) => String(p.data?.groupId)));
    const joined = groups.filter((g) => !pendingIds.has(String(g._id)));
    const owners = await User.find({ _id: { $in: joined.map((g) => g.ownerId).filter((i) => mongoose.isValidObjectId(i)) } }).select("name profilePicture").lean();
    const ownerBy = Object.fromEntries(owners.map((o) => [String(o._id), o]));
    const ids = joined.map((g) => String(g._id));
    const allIds = [...new Set(joined.flatMap((g) => [String(g._id), ...(g.linkedGroups || [])]))];
    const [docAssigns, vivas] = await Promise.all([
      ClassDocAssignment.find({ groupId: { $in: ids } }).lean(),
      VivaAssignment.find(allIds.length ? { $or: [{ studentEmails: email }, { groupIds: { $in: allIds } }] } : { studentEmails: email }).select("title fileId groupIds dueAt createdAt").lean(),
    ]);
    const files = await UserFile.find({ _id: { $in: [...new Set(docAssigns.map((a) => a.fileId))] } }).select("fileName").lean();
    const fname = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    res.json({
      success: true,
      classrooms: joined.map((g) => ({
        _id: String(g._id), name: g.name, description: g.description || "",
        pipelineId: ROUNDS_ENABLED ? g.pipelineId || null : null, round: ROUNDS_ENABLED && g.pipelineId ? g.round || 1 : null,
        teacher: ownerBy[g.ownerId]?.name || "Teacher", teacherPicture: ownerBy[g.ownerId]?.profilePicture || null,
        students: g.members.length,
        docs: docAssigns.filter((a) => a.groupId === String(g._id)).map((a) => ({ _id: a.fileId, fileName: fname[a.fileId] || "Doc", sections: a.sections.length })),
        vivas: vivas.filter((v) => (v.groupIds || []).includes(String(g._id))).map((v) => ({ _id: String(v._id), title: v.title, dueAt: v.dueAt })),
      })),
    });
  } catch (err) {
    console.error("GET /student/classrooms:", err);
    res.status(500).json({ success: false, message: "Failed to load classrooms" });
  }
});

export default router;
