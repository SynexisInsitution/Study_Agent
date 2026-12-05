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
import { currentWorkspace } from "../services/workspaceContext.js";
import { InstitutionSettings, AdminRole } from "../models/adminConfig.js";

/** Settings shared by the teacher (and student) app: profile, notification preferences, usage. */
const router = express.Router();
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(`[account] ${req.path}:`, e); fail(res, 500, "Server error"); });

// ── Profile ──────────────────────────────────────────────────────────────
router.get("/me/profile", wrap(async (req, res) => {
  const u = await User.findById(req.user.userId).select("name email profilePicture role institutionId createdAt").lean();
  if (!u) return fail(res, 404, "User not found");
  let institution = null;
  const ws = currentWorkspace();
  if (ws) {
    const inst = await Institution.findById(ws).select("name").lean();
    const policy = u.role === "teacher" ? await getTeacherPolicy(u._id) : null;
    institution = inst ? { _id: inst._id, name: inst.name, role: policy?.role?.name || null } : null;
  }
  const memberships = await Institution.countDocuments({ $or: [{ "teachers.userId": String(u._id) }, { admins: String(u._id) }] });
  res.json({ success: true, profile: { ...u, institution, workspace: ws || "personal", memberships } });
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

  const ws = currentWorkspace();
  if (ws) {
    const batches = await Batch.find({ institutionId: ws, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }] })
      .select("name code advisorId groupIds").lean();
    const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("members").lean();
    const gm = new Map(groups.map((g) => [String(g._id), g.members.map((m) => m.email)]));
    batches.forEach((b) => units.push({
      id: String(b._id), name: b.name, kind: "batch", meta: b.advisorId === uid ? "advisor" : null,
      emails: [...new Set(b.groupIds.flatMap((id) => gm.get(id) || []))],
    }));
  }
  res.json({ success: true, workspace: ws || "personal", ...(await computeUsage({ units, from, to, days, teacherIds: [uid], workspaceId: ws })) });
}));

// ── Workspaces: Personal + every institution this user teaches in (or runs) ──
router.get("/me/workspaces", wrap(async (req, res) => {
  const uid = String(req.user.userId);
  const insts = await Institution.find({ $or: [{ "teachers.userId": uid }, { admins: uid }] }).select("name teachers admins").lean();
  const settings = await InstitutionSettings.find({ institutionId: { $in: insts.map((i) => i._id) } }).select("institutionId branding").lean();
  const brand = new Map(settings.map((x) => [String(x.institutionId), x.branding]));
  const roleIds = insts.map((i) => i.teachers.find((t) => t.userId === uid)?.roleId).filter(Boolean);
  const roles = roleIds.length ? await AdminRole.find({ _id: { $in: roleIds } }).select("name").lean() : [];
  const roleName = new Map(roles.map((r) => [String(r._id), r.name]));
  const batchCounts = await Batch.aggregate([
    { $match: { institutionId: { $in: insts.map((i) => i._id) }, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }] } },
    { $group: { _id: "$institutionId", n: { $sum: 1 }, advises: { $sum: { $cond: [{ $eq: ["$advisorId", uid] }, 1, 0] } } } },
  ]);
  const bc = new Map(batchCounts.map((b) => [String(b._id), b]));
  res.json({
    success: true,
    current: currentWorkspace() || "personal",
    workspaces: [
      { id: "personal", name: "Personal", kind: "personal", role: "Your own classes" },
      ...insts.map((i) => {
        const t = i.teachers.find((x) => x.userId === uid);
        const b = brand.get(String(i._id)) || {};
        const c = bc.get(String(i._id));
        return {
          id: String(i._id), name: i.name, kind: "institution",
          role: i.admins.includes(uid) && !t ? "Owner" : (t?.roleId && roleName.get(t.roleId)) || "Teacher",
          classes: c?.n || 0, advises: c?.advises || 0,
          logoUrl: b.logoUrl || "", primaryColor: b.primaryColor || "", appName: b.appName || "",
        };
      }),
    ],
  });
}));

// ── Student workspaces: All classes, Personal (independent teachers), each institution ──
router.get("/student/workspaces", wrap(async (req, res) => {
  const email = String(req.user.email || "").toLowerCase();
  const { InstitutionStudent } = await import("../models/adminConfig.js");
  const [classes, dir] = await Promise.all([
    StudentGroup.find({ kind: { $ne: "group" }, "members.email": email, archived: { $ne: true } }).select("workspaceId").lean(),
    InstitutionStudent.find({ email }).select("institutionId").lean(),
  ]);
  const count = new Map();
  classes.forEach((c) => count.set(c.workspaceId || "personal", (count.get(c.workspaceId || "personal") || 0) + 1));
  const instIds = [...new Set([...classes.map((c) => c.workspaceId).filter(Boolean), ...dir.map((d) => String(d.institutionId))])];
  const [insts, settings] = await Promise.all([
    Institution.find({ _id: { $in: instIds } }).select("name").lean(),
    InstitutionSettings.find({ institutionId: { $in: instIds } }).select("institutionId branding").lean(),
  ]);
  const brand = new Map(settings.map((x) => [String(x.institutionId), x.branding || {}]));
  res.json({
    success: true,
    current: req.studentWorkspace || "all",
    workspaces: [
      { id: "all", name: "All classes", kind: "all", role: `${classes.length} class${classes.length === 1 ? "" : "es"}`, classes: classes.length },
      ...(count.get("personal") ? [{ id: "personal", name: "Independent teachers", kind: "personal", role: "Classes outside an institution", classes: count.get("personal") }] : []),
      ...insts.map((i) => ({
        id: String(i._id), name: i.name, kind: "institution", role: "Student", classes: count.get(String(i._id)) || 0,
        logoUrl: brand.get(String(i._id))?.logoUrl || "", primaryColor: brand.get(String(i._id))?.primaryColor || "",
      })),
    ],
  });
}));

export default router;
