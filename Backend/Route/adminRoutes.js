import express from "express";
import mongoose from "mongoose";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  PERMISSIONS, SYSTEM_ROLES, DEFAULT_TEMPLATES,
  AdminRole, AdminMember, Batch, InstitutionSettings, AdminChannel, AdminMessage,
} from "../models/adminConfig.js";
import { invalidateUserCache } from "../middleware/requireRole.js";
import { hashToken, newToken, INVITE_TTL_DAYS } from "../services/inviteService.js";
import { sendTeacherInviteEmail } from "../services/emailService.js";

/**
 * /api/admin/* — institution admin panel (Admin/ Next.js app).
 *
 * Access: the institution's owner/admins (User.role = institution_admin) get every
 * permission. Anyone else listed as an AdminMember gets their AdminRole's permissions.
 * Faculty advisors only see the batches they advise.
 */
const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isId = (v) => mongoose.isValidObjectId(v);
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    console.error(`[admin] ${req.method} ${req.path}:`, err);
    if (err?.code === 11000) return fail(res, 409, "Already exists");
    fail(res, 500, "Server error");
  });

async function ensureSeed(institutionId) {
  const count = await AdminRole.countDocuments({ institutionId });
  if (!count) {
    await AdminRole.insertMany(
      SYSTEM_ROLES.map((r) => ({ ...r, institutionId, system: true })),
      { ordered: false }
    ).catch(() => {});
  }
  await InstitutionSettings.updateOne(
    { institutionId },
    { $setOnInsert: { institutionId, templates: DEFAULT_TEMPLATES } },
    { upsert: true }
  );
}

// Resolve institution + permissions for the signed-in user
async function adminContext(req, res, next) {
  try {
    const user = await User.findById(req.user?.userId).lean();
    if (!user) return fail(res, 401, "User not found");
    const uid = String(user._id);

    let institution = null;
    let role = null;

    if (user.role === "institution_admin" && user.institutionId) {
      institution = await Institution.findById(user.institutionId).lean();
      if (institution && institution.admins.includes(uid)) {
        await ensureSeed(institution._id);
        role = await AdminRole.findOne({ institutionId: institution._id, key: "owner" }).lean();
      } else institution = null;
    }

    if (!institution) {
      const wanted = req.headers["x-institution-id"];
      const q = { email: user.email.toLowerCase() };
      if (isId(wanted)) q.institutionId = wanted;
      const member = await AdminMember.findOne(q).lean();
      if (member) {
        institution = await Institution.findById(member.institutionId).lean();
        role = await AdminRole.findById(member.roleId).lean();
        if (!member.userId) AdminMember.updateOne({ _id: member._id }, { userId: uid }).catch(() => {});
      }
    }

    if (!institution || !role) return fail(res, 403, "You don't have access to the admin panel");

    req.dbUser = user;
    req.admin = {
      institution,
      institutionId: institution._id,
      role,
      perms: new Set(role.permissions),
      isAdvisorOnly: role.key === "faculty_advisor",
    };
    next();
  } catch (err) {
    console.error("[admin] context:", err);
    fail(res, 500, "Server error");
  }
}

const can = (perm) => (req, res, next) =>
  req.admin.perms.has(perm) ? next() : fail(res, 403, "Your role can't do this");

// Batches the current admin user may see
const batchScope = (req) => {
  const q = { institutionId: req.admin.institutionId };
  if (req.admin.isAdvisorOnly) q.advisorId = String(req.dbUser._id);
  return q;
};

router.use("/admin", adminContext);

/* ---------------- Me / overview ---------------- */

router.get("/admin/me", wrap(async (req, res) => {
  const { institution, role } = req.admin;
  const settings = await InstitutionSettings.findOne({ institutionId: institution._id }).select("branding").lean();
  res.json({
    success: true,
    user: { _id: req.dbUser._id, name: req.dbUser.name, email: req.dbUser.email, profilePicture: req.dbUser.profilePicture },
    institution: { _id: institution._id, name: institution.name },
    role: { _id: role._id, key: role.key, name: role.name },
    permissions: role.permissions,
    branding: settings?.branding || null,
  });
}));

router.get("/admin/overview", can("dashboard.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const batches = await Batch.find({ ...batchScope(req), archived: false }).lean();
  const studentEmails = new Set(batches.flatMap((b) => b.students.map((s) => s.email)));
  const teacherIds = institution.teachers.map((t) => t.userId);
  const groups = await StudentGroup.find({ ownerId: { $in: teacherIds }, archived: false }).select("members").lean();
  groups.forEach((g) => g.members.forEach((m) => studentEmails.add(m.email)));
  const [pendingInvites, adminCount] = await Promise.all([
    TeacherInvite.countDocuments({ institutionId: institution._id, status: "pending" }),
    AdminMember.countDocuments({ institutionId: institution._id }),
  ]);
  res.json({
    success: true,
    stats: {
      teachers: institution.teachers.length,
      students: studentEmails.size,
      batches: batches.length,
      classrooms: groups.length,
      pendingInvites,
      admins: adminCount + institution.admins.length,
      batchesWithoutAdvisor: batches.filter((b) => !b.advisorId).length,
    },
    recentBatches: batches.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, students: b.students.length, teachers: b.teacherIds.length, advisorId: b.advisorId })),
  });
}));

/* ---------------- Teachers ---------------- */

router.get("/admin/teachers", can("teachers.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const [batches, invites] = await Promise.all([
    Batch.find({ institutionId: institution._id, archived: false }).select("name teacherIds advisorId").lean(),
    req.admin.perms.has("teachers.manage")
      ? TeacherInvite.find({ institutionId: institution._id, status: "pending" }).select("email expiresAt createdAt").lean()
      : [],
  ]);
  const teachers = institution.teachers.map((t) => ({
    ...t,
    batches: batches.filter((b) => b.teacherIds.includes(t.userId)).map((b) => ({ _id: b._id, name: b.name })),
    advises: batches.filter((b) => b.advisorId === t.userId).map((b) => ({ _id: b._id, name: b.name })),
  }));
  res.json({ success: true, teachers, invites });
}));

router.post("/admin/teachers/invite", can("teachers.manage"), wrap(async (req, res) => {
  const institution = await Institution.findById(req.admin.institutionId);
  const emails = [...new Set((req.body?.emails || []).map((e) => String(e).trim().toLowerCase()))].filter((e) => EMAIL_RE.test(e));
  if (!emails.length) return fail(res, 400, "No valid emails");
  if (emails.length > 100) return fail(res, 400, "Max 100 invites at once");
  const members = new Set(institution.teachers.map((t) => t.email));
  const results = await Promise.all(emails.map(async (email) => {
    if (members.has(email)) return { email, status: "already_member" };
    const raw = newToken();
    await TeacherInvite.updateMany({ institutionId: institution._id, email, status: "pending" }, { status: "revoked" });
    await TeacherInvite.create({
      institutionId: institution._id, email, tokenHash: hashToken(raw), invitedBy: String(req.dbUser._id),
      expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86400000),
    });
    try {
      await sendTeacherInviteEmail(email, req.dbUser.name, institution.name, raw);
      return { email, status: "sent" };
    } catch {
      return { email, status: "email_failed" };
    }
  }));
  res.json({ success: true, results });
}));

router.delete("/admin/teachers/invites/:id", can("teachers.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await TeacherInvite.updateOne({ _id: req.params.id, institutionId: req.admin.institutionId }, { status: "revoked" });
  res.json({ success: true });
}));

// Removing a teacher makes them independent again (their own data stays theirs)
router.delete("/admin/teachers/:userId", can("teachers.manage"), wrap(async (req, res) => {
  const { userId } = req.params;
  const iid = req.admin.institutionId;
  await Institution.updateOne({ _id: iid }, { $pull: { teachers: { userId } } });
  await Batch.updateMany({ institutionId: iid }, { $pull: { teacherIds: userId } });
  await Batch.updateMany({ institutionId: iid, advisorId: userId }, { advisorId: null });
  await User.updateOne({ _id: userId, institutionId: iid, role: "teacher" }, { institutionId: null });
  invalidateUserCache(userId);
  res.json({ success: true });
}));

/* ---------------- Students ---------------- */

router.get("/admin/students", can("students.view"), wrap(async (req, res) => {
  const search = String(req.query.search || "").toLowerCase().trim();
  const batches = await Batch.find({ ...batchScope(req), archived: false }).select("name students").lean();
  const map = new Map();
  const add = (s, src) => {
    const cur = map.get(s.email) || { email: s.email, name: s.name || "", batches: [], classrooms: [] };
    if (!cur.name && s.name) cur.name = s.name;
    cur[src.type].push({ _id: src._id, name: src.name });
    map.set(s.email, cur);
  };
  batches.forEach((b) => b.students.forEach((s) => add(s, { type: "batches", _id: b._id, name: b.name })));
  if (!req.admin.isAdvisorOnly) {
    const ids = req.admin.institution.teachers.map((t) => t.userId);
    const groups = await StudentGroup.find({ ownerId: { $in: ids }, archived: false, kind: "classroom" }).select("name members").lean();
    groups.forEach((g) => g.members.forEach((m) => add(m, { type: "classrooms", _id: g._id, name: g.name })));
  }
  let students = [...map.values()];
  if (search) students = students.filter((s) => s.email.includes(search) || s.name.toLowerCase().includes(search));
  students.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  res.json({ success: true, students, total: students.length });
}));

/* ---------------- Batches ---------------- */

const cleanStudents = (list = []) => {
  const seen = new Set();
  return list
    .map((s) => (typeof s === "string" ? { email: s } : s))
    .map((s) => ({ name: String(s.name || "").trim(), email: String(s.email || "").trim().toLowerCase() }))
    .filter((s) => EMAIL_RE.test(s.email) && !seen.has(s.email) && seen.add(s.email));
};
const teacherSet = (req) => new Set(req.admin.institution.teachers.map((t) => t.userId));

router.get("/admin/batches", can("batches.view"), wrap(async (req, res) => {
  const q = batchScope(req);
  if (req.query.archived !== "true") q.archived = false;
  const batches = await Batch.find(q).sort({ updatedAt: -1 }).lean();
  res.json({ success: true, batches });
}));

router.get("/admin/batches/:id", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...batchScope(req), _id: req.params.id }).lean();
  if (!batch) return fail(res, 404, "Batch not found");
  res.json({ success: true, batch });
}));

router.post("/admin/batches", can("batches.manage"), wrap(async (req, res) => {
  const { name, code, year, description, teacherIds = [], advisorId = null, students = [] } = req.body || {};
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const valid = teacherSet(req);
  if (advisorId && !valid.has(advisorId)) return fail(res, 400, "Advisor must be a teacher in this institution");
  const batch = await Batch.create({
    institutionId: req.admin.institutionId, name, code, year, description,
    teacherIds: teacherIds.filter((t) => valid.has(t)), advisorId, students: cleanStudents(students),
  });
  res.status(201).json({ success: true, batch });
}));

// Body may contain any of: name, code, year, description, archived, teacherIds, advisorId,
// students (replace), addStudents, removeEmails
router.patch("/admin/batches/:id", wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...batchScope(req), _id: req.params.id });
  if (!batch) return fail(res, 404, "Batch not found");
  const b = req.body || {};
  const full = req.admin.perms.has("batches.manage");
  const studentsOnly = req.admin.perms.has("students.manage"); // advisors maintain rosters

  const touchesStructure = ["name", "code", "year", "description", "archived", "teacherIds", "advisorId"].some((k) => k in b);
  if (touchesStructure && !full) return fail(res, 403, "Your role can't edit batch settings");
  if (("students" in b || "addStudents" in b || "removeEmails" in b) && !full && !studentsOnly)
    return fail(res, 403, "Your role can't edit students");

  const valid = teacherSet(req);
  for (const k of ["name", "code", "year", "description", "archived"]) if (k in b) batch[k] = b[k];
  if ("teacherIds" in b) batch.teacherIds = (b.teacherIds || []).filter((t) => valid.has(t));
  if ("advisorId" in b) {
    if (b.advisorId && !valid.has(b.advisorId)) return fail(res, 400, "Advisor must be a teacher in this institution");
    batch.advisorId = b.advisorId || null;
    if (b.advisorId && !batch.teacherIds.includes(b.advisorId)) batch.teacherIds.push(b.advisorId);
  }
  if ("students" in b) batch.students = cleanStudents(b.students);
  if (b.addStudents) batch.students = cleanStudents([...batch.students.map((s) => s.toObject?.() || s), ...b.addStudents]);
  if (b.removeEmails) {
    const rm = new Set(b.removeEmails.map((e) => String(e).toLowerCase()));
    batch.students = batch.students.filter((s) => !rm.has(s.email));
  }
  await batch.save();
  res.json({ success: true, batch });
}));

router.delete("/admin/batches/:id", can("batches.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await Batch.deleteOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  await AdminChannel.deleteMany({ batchId: req.params.id });
  res.json({ success: true });
}));

/* ---------------- Roles & admin access (RBAC) ---------------- */

router.get("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const roles = await AdminRole.find({ institutionId: req.admin.institutionId }).sort({ system: -1, name: 1 }).lean();
  const counts = await AdminMember.aggregate([
    { $match: { institutionId: req.admin.institutionId } },
    { $group: { _id: "$roleId", n: { $sum: 1 } } },
  ]);
  const byRole = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ success: true, roles: roles.map((r) => ({ ...r, members: byRole[String(r._id)] || 0 })), permissions: PERMISSIONS });
}));

const cleanPerms = (p = []) => [...new Set(p)].filter((x) => PERMISSIONS.includes(x));

router.post("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const { name, description = "", permissions = [] } = req.body || {};
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const key = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
  const role = await AdminRole.create({ institutionId: req.admin.institutionId, key, name, description, permissions: cleanPerms(permissions) });
  res.status(201).json({ success: true, role });
}));

router.patch("/admin/roles/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const role = await AdminRole.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!role) return fail(res, 404, "Role not found");
  if (role.key === "owner") return fail(res, 400, "The Owner role can't be changed");
  const { name, description, permissions } = req.body || {};
  if (name !== undefined && !role.system) role.name = name;
  if (description !== undefined) role.description = description;
  if (permissions !== undefined) role.permissions = cleanPerms(permissions);
  await role.save();
  res.json({ success: true, role });
}));

router.delete("/admin/roles/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const role = await AdminRole.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!role) return fail(res, 404, "Role not found");
  if (role.system) return fail(res, 400, "Built-in roles can't be deleted");
  if (await AdminMember.exists({ roleId: role._id })) return fail(res, 400, "Move members off this role first");
  await role.deleteOne();
  res.json({ success: true });
}));

router.get("/admin/members", can("roles.manage"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  const [members, owners] = await Promise.all([
    AdminMember.find({ institutionId: iid }).populate("roleId", "name key").sort({ createdAt: -1 }).lean(),
    User.find({ _id: { $in: req.admin.institution.admins } }).select("name email profilePicture").lean(),
  ]);
  res.json({ success: true, members, owners });
}));

router.post("/admin/members", can("roles.manage"), wrap(async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const { roleId } = req.body || {};
  if (!EMAIL_RE.test(email)) return fail(res, 400, "Valid email required");
  if (!isId(roleId) || !(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId })))
    return fail(res, 400, "Pick a role");
  const existing = await User.findOne({ email }).select("_id").lean();
  const member = await AdminMember.create({
    institutionId: req.admin.institutionId, email, roleId, userId: existing ? String(existing._id) : null,
    addedBy: String(req.dbUser._id),
  });
  res.status(201).json({ success: true, member });
}));

router.patch("/admin/members/:id", can("roles.manage"), wrap(async (req, res) => {
  const { roleId } = req.body || {};
  if (!isId(req.params.id) || !isId(roleId)) return fail(res, 400, "Bad id");
  if (!(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId }))) return fail(res, 400, "Unknown role");
  await AdminMember.updateOne({ _id: req.params.id, institutionId: req.admin.institutionId }, { roleId });
  res.json({ success: true });
}));

router.delete("/admin/members/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await AdminMember.deleteOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  res.json({ success: true });
}));

/* ---------------- Settings: branding / email / templates / integrations ---------------- */

const SECTION_PERM = { branding: "branding.manage", email: "email.manage", templates: "email.manage", integrations: "integrations.manage" };

router.get("/admin/settings", wrap(async (req, res) => {
  const s = await InstitutionSettings.findOne({ institutionId: req.admin.institutionId }).lean();
  const out = {};
  for (const [k, perm] of Object.entries(SECTION_PERM)) if (req.admin.perms.has(perm)) out[k] = s?.[k];
  res.json({ success: true, settings: out });
}));

router.patch("/admin/settings/:section", wrap(async (req, res) => {
  const { section } = req.params;
  const perm = SECTION_PERM[section];
  if (!perm) return fail(res, 404, "Unknown section");
  if (!req.admin.perms.has(perm)) return fail(res, 403, "Your role can't do this");
  const body = req.body || {};
  let update;
  if (section === "templates") {
    if (!Array.isArray(body.templates)) return fail(res, 400, "templates array required");
    update = {
      templates: body.templates.map((t) => ({
        key: String(t.key), name: String(t.name || t.key), subject: String(t.subject || ""),
        html: String(t.html || ""), enabled: t.enabled !== false,
      })),
    };
  } else {
    const allowed = Object.keys(InstitutionSettings.schema.path(section)?.schema?.paths || InstitutionSettings.schema.obj[section] || {});
    update = {};
    for (const [k, v] of Object.entries(body)) if (allowed.includes(k)) update[`${section}.${k}`] = v;
  }
  const s = await InstitutionSettings.findOneAndUpdate(
    { institutionId: req.admin.institutionId }, { $set: update }, { new: true, upsert: true }
  ).lean();
  res.json({ success: true, [section]: s[section] });
}));

/* ---------------- Chat ---------------- */

router.get("/admin/channels", can("chat.use"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  if (!(await AdminChannel.exists({ institutionId: iid, kind: "staff" })))
    await AdminChannel.create({ institutionId: iid, name: "Staff room", kind: "staff" });
  const q = { institutionId: iid };
  if (req.admin.isAdvisorOnly) {
    const mine = await Batch.find(batchScope(req)).select("_id").lean();
    q.$or = [{ kind: "staff" }, { batchId: { $in: mine.map((b) => b._id) } }];
  }
  const channels = await AdminChannel.find(q).sort({ lastMessageAt: -1, createdAt: 1 }).lean();
  res.json({ success: true, channels });
}));

router.post("/admin/channels", can("chat.use"), wrap(async (req, res) => {
  const { name, batchId } = req.body || {};
  if (batchId) {
    if (!isId(batchId)) return fail(res, 400, "Bad batch");
    const batch = await Batch.findOne({ ...batchScope(req), _id: batchId }).lean();
    if (!batch) return fail(res, 404, "Batch not found");
    const ch = await AdminChannel.findOneAndUpdate(
      { institutionId: req.admin.institutionId, batchId },
      { $setOnInsert: { name: batch.name, kind: "batch" } },
      { new: true, upsert: true }
    );
    return res.json({ success: true, channel: ch });
  }
  if (!String(name || "").trim()) return fail(res, 400, "Name required");
  const ch = await AdminChannel.create({ institutionId: req.admin.institutionId, name, kind: "staff" });
  res.status(201).json({ success: true, channel: ch });
}));

async function loadChannel(req, res) {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id"), null;
  const ch = await AdminChannel.findOne({ _id: req.params.id, institutionId: req.admin.institutionId }).lean();
  if (!ch) return fail(res, 404, "Channel not found"), null;
  if (req.admin.isAdvisorOnly && ch.kind === "batch" && !(await Batch.exists({ ...batchScope(req), _id: ch.batchId })))
    return fail(res, 403, "No access"), null;
  return ch;
}

router.get("/admin/channels/:id/messages", can("chat.use"), wrap(async (req, res) => {
  const ch = await loadChannel(req, res);
  if (!ch) return;
  const q = { channelId: ch._id };
  if (req.query.after && !isNaN(Date.parse(req.query.after))) q.createdAt = { $gt: new Date(req.query.after) };
  const messages = await AdminMessage.find(q).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, messages: messages.reverse() });
}));

router.post("/admin/channels/:id/messages", can("chat.use"), wrap(async (req, res) => {
  const ch = await loadChannel(req, res);
  if (!ch) return;
  const text = String(req.body?.text || "").trim();
  if (!text) return fail(res, 400, "Message is empty");
  const msg = await AdminMessage.create({ channelId: ch._id, senderId: String(req.dbUser._id), senderName: req.dbUser.name, text: text.slice(0, 4000) });
  AdminChannel.updateOne({ _id: ch._id }, { lastMessageAt: msg.createdAt }).catch(() => {});
  res.status(201).json({ success: true, message: msg });
}));

export default router;
