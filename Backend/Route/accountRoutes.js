import express from "express";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import Notification from "../models/notification.js";
import NotificationPref, { NOTIFICATION_TYPES, DEFAULT_PREFS } from "../models/notificationPref.js";
import { Institution } from "../models/institution.js";
import { Batch } from "../models/adminConfig.js";
import { invalidateUserCache, requireRole } from "../middleware/requireRole.js";
import { getTeacherPolicy } from "../services/teacherPolicy.js";
import { computeUsage, rangeFrom } from "../services/usageService.js";

/** Settings shared by the teacher (and student) app: profile, notification preferences, usage. */
const router = express.Router();
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(`[account] ${req.path}:`, e); fail(res, 500, "Server error"); });

// ── Profile ──────────────────────────────────────────────────────────────
router.get("/me/profile", wrap(async (req, res) => {
  const u = await User.findById(req.user.userId).select("name email profilePicture role institutionId createdAt").lean();
  if (!u) return fail(res, 404, "User not found");
  let institution = null;
  if (u.institutionId) {
    const inst = await Institution.findById(u.institutionId).select("name").lean();
    const policy = u.role === "teacher" ? await getTeacherPolicy(u._id) : null;
    institution = inst ? { _id: inst._id, name: inst.name, role: policy?.role?.name || null } : null;
  }
  res.json({ success: true, profile: { ...u, institution } });
}));

router.patch("/me/profile", wrap(async (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 80);
  if (name.length < 2) return fail(res, 400, "Name must be at least 2 characters");
  const u = await User.findByIdAndUpdate(req.user.userId, { name }, { returnDocument: "after" }).select("name email profilePicture role").lean();
  invalidateUserCache(req.user.userId);
  // keep the institution's teacher list in sync
  if (u?.role === "teacher") await Institution.updateMany({ "teachers.userId": String(u._id) }, { $set: { "teachers.$.name": name } });
  res.json({ success: true, profile: u });
}));

// ── Notification preferences ─────────────────────────────────────────────
router.get("/me/notification-prefs", wrap(async (req, res) => {
  const doc = await NotificationPref.findOne({ userId: String(req.user.userId) }).lean();
  const unread = await User.findById(req.user.userId).select("email").lean()
    .then((u) => (u ? Notification.countDocuments({ email: u.email, read: false }) : 0));
  res.json({ success: true, types: NOTIFICATION_TYPES, prefs: { ...DEFAULT_PREFS, ...(doc?.prefs || {}) }, unread });
}));

router.put("/me/notification-prefs", wrap(async (req, res) => {
  const incoming = req.body?.prefs || {};
  const prefs = {};
  for (const t of NOTIFICATION_TYPES) {
    const p = incoming[t.key] || {};
    prefs[t.key] = { inApp: p.inApp !== false, email: !!p.email };
  }
  await NotificationPref.updateOne({ userId: String(req.user.userId) }, { $set: { prefs } }, { upsert: true });
  res.json({ success: true, prefs });
}));

// ── Teacher usage: by classroom and by assigned batch ───────────────────
router.get("/teacher/usage", requireRole("teacher", "institution_admin"), wrap(async (req, res) => {
  const uid = String(req.dbUser._id);
  const { days, from, to } = rangeFrom(req.query.days);
  const classrooms = await StudentGroup.find({ ownerId: uid, kind: { $ne: "group" }, archived: { $ne: true } }).select("name members").lean();
  const units = classrooms.map((c) => ({ id: String(c._id), name: c.name, kind: "classroom", emails: c.members.map((m) => m.email) }));

  if (req.dbUser.institutionId) {
    const batches = await Batch.find({ institutionId: req.dbUser.institutionId, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }] })
      .select("name code advisorId groupIds").lean();
    const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("members").lean();
    const gm = new Map(groups.map((g) => [String(g._id), g.members.map((m) => m.email)]));
    batches.forEach((b) => units.push({
      id: String(b._id), name: b.name, kind: "batch", meta: b.advisorId === uid ? "advisor" : null,
      emails: [...new Set(b.groupIds.flatMap((id) => gm.get(id) || []))],
    }));
  }
  res.json({ success: true, ...(await computeUsage({ units, from, to, days, teacherIds: [uid] })) });
}));

export default router;
