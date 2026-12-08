import express from "express";
import mongoose from "mongoose";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  PERMISSIONS, SYSTEM_ROLES, DEFAULT_TEMPLATES,
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, AdminMessage, InstitutionStudent, instOwner,
  JoinRequest, BatchAnnouncement, TEACHER_PERMISSIONS, TeacherCode, AdminAiChat,
} from "../models/adminConfig.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { invalidateUserCache, requireRole } from "../middleware/requireRole.js";
import { hashToken, newToken, INVITE_TTL_DAYS } from "../services/inviteService.js";
import { sendTeacherInviteEmail } from "../services/emailService.js";
import { getTeacherPolicy, invalidateTeacherPolicy, seedTeacherRoles } from "../services/teacherPolicy.js";
import { computeUsage, rangeFrom } from "../services/usageService.js";
import { currentWorkspace, invalidateWorkspaceCache } from "../services/workspaceContext.js";
import { syncAssignedClassrooms, subjectOfFiles } from "../services/assignedClasses.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import ChatSession from "../models/chatSession.js";
import UserFile from "../models/userFile.js";
import { model as aiModel } from "./chat/chatbotGraph.js";
import { lfConfig } from "../services/langfuse.js";
import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import { tenant, batchFilter, institutionTeacherIds, canSeeStudent, canSeeTeacher } from "../services/adminScope.js";

/**
 * /api/admin/* â€” institution admin panel (Admin/ Next.js app).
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
  await seedTeacherRoles(institutionId);
  const existingRoles = await AdminRole.find({ institutionId, scope: { $ne: "teacher" } }).select("key").lean();
  const roleKeys = new Set(existingRoles.map((r) => r.key));
  const missingRoles = SYSTEM_ROLES.filter((r) => !roleKeys.has(r.key));
  if (missingRoles.length) {
    await AdminRole.insertMany(
      missingRoles.map((r) => ({ ...r, institutionId, system: true })),
      { ordered: false }
    ).catch(() => {});
  }
  await Promise.all(
    SYSTEM_ROLES.filter((r) => roleKeys.has(r.key)).map((r) =>
      AdminRole.updateOne(
        { institutionId, key: r.key, scope: { $ne: "teacher" }, system: true },
        { $addToSet: { permissions: { $each: r.permissions } } }
      )
    ),
    AdminRole.updateOne(
      { institutionId, key: "faculty_advisor", scope: { $ne: "teacher" }, system: true },
      { $pull: { permissions: "departments.view" } }
    ),
  );
  const settings = await InstitutionSettings.findOneAndUpdate(
    { institutionId },
    { $setOnInsert: { institutionId, templates: DEFAULT_TEMPLATES } },
    { upsert: true, returnDocument: "after" }
  ).select("templates").lean();
  const list = settings?.templates || [];
  // Remove duplicates left by earlier concurrent seeding (keep the first = the admin's edited copy)
  const seen = new Set();
  const unique = list.filter((t) => !seen.has(t.key) && seen.add(t.key));
  if (unique.length !== list.length) await InstitutionSettings.updateOne({ institutionId }, { $set: { templates: unique } });
  // Add missing defaults atomically: the filter skips the push if another request already added that key
  await Promise.all(
    DEFAULT_TEMPLATES.filter((t) => !seen.has(t.key)).map((t) =>
      InstitutionSettings.updateOne({ institutionId, "templates.key": { $ne: t.key } }, { $push: { templates: t } })
    )
  );
}

// Resolve institution + permissions for the signed-in user
/**
 * RLS-style scope for institution-assigned classrooms:
 * Only active (non-archived), batch-linked classrooms inside this institution workspace
 * owned by the institution's teachers â€” never personal or archived classrooms.
 */
function instClassroomsQuery(req, teacherIds, extra = {}) {
  return {
    workspaceId: String(req.admin.institutionId),
    ownerId: Array.isArray(teacherIds) ? { $in: teacherIds } : String(teacherIds),
    kind: { $ne: "group" },
    archived: { $ne: true },
    batchId: { $ne: null },
    ...extra,
  };
}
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
        role = await AdminRole.findOne({ institutionId: institution._id, key: "owner", scope: { $ne: "teacher" } }).lean();
      } else institution = null;
    }

    if (!institution) {
      const wanted = req.headers["x-institution-id"];
      const q = { email: user.email.toLowerCase() };
      if (isId(wanted)) q.institutionId = wanted;
      let member = await AdminMember.findOne(q).lean();
      if (!member) {
        const instFilter = isId(wanted) ? { institutionId: wanted } : {};
        const deptHod = await Department.findOne({ ...instFilter, hodId: uid }).select("institutionId").lean();
        const batchAdv = deptHod ? null : await Batch.findOne({ ...instFilter, archived: false, advisorId: uid }).select("institutionId").lean();
        const targetIid = deptHod?.institutionId || batchAdv?.institutionId;
        if (targetIid) {
          await syncInstitutionalRoles(targetIid);
          member = await AdminMember.findOne({ email: user.email.toLowerCase(), institutionId: targetIid }).lean();
        }
      }
      if (member) {
        institution = await Institution.findById(member.institutionId).lean();
        role = await AdminRole.findById(member.roleId).lean();
        // Keep auto-synced HOD / FA access fresh on every request (handles unassignment / downgrade immediately)
        if (institution && role && (role.key === "hod" || role.key === "faculty_advisor")) {
          const stillActive = role.key === "hod"
            ? await Department.exists({ institutionId: institution._id, hodId: uid })
            : await Batch.exists({ institutionId: institution._id, archived: false, advisorId: uid });
          if (!stillActive) {
            await syncInstitutionalRoles(institution._id);
            member = await AdminMember.findOne({ email: user.email.toLowerCase(), institutionId: institution._id }).lean();
            role = member ? await AdminRole.findById(member.roleId).lean() : null;
          }
        }
        if (member && !member.userId) AdminMember.updateOne({ _id: member._id }, { userId: uid }).catch(() => {});
      }
    }

    if (!institution || !role) return fail(res, 403, "You don't have access to the admin panel");

    const isAdvisorOnly = role.key === "faculty_advisor";
    const filteredPerms = isAdvisorOnly
      ? (role.permissions || []).filter((p) => p !== "departments.view" && p !== "departments.manage")
      : role.permissions;
    const perms = new Set(filteredPerms);
    if (isAdvisorOnly && filteredPerms.length !== (role.permissions || []).length) {
      role = { ...role, permissions: filteredPerms };
      AdminRole.updateOne({ _id: role._id }, { $pull: { permissions: { $in: ["departments.view", "departments.manage"] } } }).catch(() => {});
    }
    const isHodOnly = role.key === "hod";
    const hodDeptIds = isHodOnly
      ? (await Department.find({ institutionId: institution._id, hodId: uid }).select("_id").lean()).map((d) => String(d._id))
      : [];

    req.dbUser = user;
    req.admin = {
      institution,
      institutionId: institution._id,
      role,
      perms,
      isAdvisorOnly,
      isHodOnly,
      hodDeptIds,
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
// Row-level rules live in services/adminScope.js
const batchScope = (req) => batchFilter(req);

/* ---------------- Teacher / student facing (not /admin) ---------------- */

// GET /api/teacher/policy â€” the teacher app reads this to hide actions and apply white label
router.get("/teacher/policy", wrap(async (req, res) => {
  const policy = await getTeacherPolicy(req.user.userId);
  res.json({ success: true, ...policy, allPermissions: TEACHER_PERMISSIONS });
}));

// â”€â”€ Join with a code (main app) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// One box accepts either an institution code (students + teachers) or a teacher's personal code (students).
const codeOf = (v) => String(v || "").trim().toUpperCase().replace(/\s+/g, "");
const randomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// Token may outlive its user (e.g. after a DB reset) â€” fall back to the email in the token.
async function joinUser(req) {
  const f = "name email role institutionId";
  return (isId(req.user?.userId) && await User.findById(req.user.userId).select(f).lean())
    || (req.user?.email && await User.findOne({ email: String(req.user.email).toLowerCase() }).select(f).lean()) || null;
}
const STALE = "Your session is out of date. Please sign out and sign in again.";

router.post("/join", wrap(async (req, res) => {
  const code = codeOf(req.body?.code);
  if (!code) return fail(res, 400, "Enter a code");
  const user = await joinUser(req);
  if (!user) return fail(res, 401, STALE);
  const role = user.role === "teacher" ? "teacher" : user.role === "student" ? "student" : null;
  if (!role) return fail(res, 400, "Choose whether you're a student or a teacher first");
  const message = String(req.body?.message || "").slice(0, 500);

  const settings = await InstitutionSettings.findOne({ joinCode: code }).select("institutionId").lean();
  if (settings) {
    const iid = settings.institutionId;
    const inst = await Institution.findById(iid).select("name teachers").lean();
    if (!inst) return fail(res, 404, "Institution not found");
    if (role === "teacher") {
      if (inst.teachers.some((t) => t.userId === String(user._id))) return res.json({ success: true, status: "member", kind: "institution", name: inst.name });
    } else if (await InstitutionStudent.exists({ institutionId: iid, email: user.email })) {
      return res.json({ success: true, status: "member", kind: "institution", name: inst.name });
    }
    const pending = await JoinRequest.findOne({ kind: "institution", institutionId: iid, email: user.email, status: "pending" }).lean();
    if (!pending) await JoinRequest.create({ kind: "institution", role, institutionId: iid, userId: String(user._id), name: user.name, email: user.email, message });
    return res.status(pending ? 200 : 201).json({ success: true, status: "pending", kind: "institution", role, name: inst.name });
  }

  // Batch code (each batch has its own)
  const cls = await StudentGroup.findOne({ joinCode: code, kind: "group", archived: { $ne: true } }).select("ownerId name members.email").lean();
  if (cls) {
    if (role !== "student") return fail(res, 400, "Batch codes are for students. Use an institution code to join an institution.");
    if (cls.ownerId === String(user._id)) return fail(res, 400, "That's your own batch");
    if ((cls.members || []).some((m) => m.email === user.email)) return res.json({ success: true, status: "member", kind: "batch", name: cls.name });
    const pending = await JoinRequest.findOne({ kind: "teacher", classId: String(cls._id), email: user.email, status: "pending" }).lean();
    if (!pending) await JoinRequest.create({ kind: "teacher", role: "student", teacherId: cls.ownerId, classId: String(cls._id), userId: String(user._id), name: user.name, email: user.email, message });
    return res.status(pending ? 200 : 201).json({ success: true, status: "pending", kind: "batch", name: cls.name });
  }

  // Legacy teacher-wide code
  const tc = await TeacherCode.findOne({ code }).lean();
  if (tc) {
    if (role !== "student") return fail(res, 400, "Teacher codes are for students. Use an institution code to join an institution.");
    if (tc.userId === String(user._id)) return fail(res, 400, "That's your own code");
    const teacher = await User.findById(tc.userId).select("name").lean();
    const inClass = await StudentGroup.exists({ ownerId: tc.userId, kind: { $ne: "group" }, "members.email": user.email });
    if (inClass) return res.json({ success: true, status: "member", kind: "teacher", name: teacher?.name || "Teacher" });
    const pending = await JoinRequest.findOne({ kind: "teacher", teacherId: tc.userId, email: user.email, status: "pending" }).lean();
    if (!pending) await JoinRequest.create({ kind: "teacher", role: "student", teacherId: tc.userId, userId: String(user._id), name: user.name, email: user.email, message });
    return res.status(pending ? 200 : 201).json({ success: true, status: "pending", kind: "teacher", name: teacher?.name || "Teacher" });
  }
  fail(res, 404, "That code doesn't match any institution or batch");
}));

// GET /api/join/mine â€” my requests (and what they're for)
router.get("/join/mine", wrap(async (req, res) => {
  const me = await joinUser(req);
  if (!me) return res.json({ success: true, requests: [] });
  const reqs = await JoinRequest.find({ userId: String(me._id) }).sort({ createdAt: -1 }).limit(20).lean();
  const [insts, teachers] = await Promise.all([
    Institution.find({ _id: { $in: reqs.map((r) => r.institutionId).filter(Boolean) } }).select("name").lean(),
    User.find({ _id: { $in: reqs.map((r) => r.teacherId).filter(isId) } }).select("name").lean(),
  ]);
  const n = new Map([...insts, ...teachers].map((x) => [String(x._id), x.name]));
  res.json({ success: true, requests: reqs.map((r) => ({ _id: r._id, kind: r.kind, role: r.role, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, name: n.get(String(r.institutionId || r.teacherId)) || "" })) });
}));

// Teacher's own code + incoming student requests
const isTeacherUser = requireRole("teacher", "institution_admin");

router.get("/teacher/join-code", isTeacherUser, wrap(async (req, res) => {
  const userId = String(req.dbUser._id);
  let tc = await TeacherCode.findOne({ userId }).lean();
  for (let i = 0; !tc && i < 5; i++) tc = await TeacherCode.create({ userId, code: randomCode() }).then((d) => d.toObject()).catch(() => null);
  res.json({ success: true, joinCode: tc?.code || null });
}));

router.post("/teacher/join-code/regenerate", isTeacherUser, wrap(async (req, res) => {
  let tc = null;
  for (let i = 0; !tc && i < 5; i++)
    tc = await TeacherCode.findOneAndUpdate({ userId: String(req.dbUser._id) }, { code: randomCode() }, { upsert: true, returnDocument: "after" }).lean().catch(() => null);
  res.json({ success: true, joinCode: tc?.code || null });
}));

// Per-batch join code
async function myClass(req) {
  if (!isId(req.params.id)) return null;
  const uid = String(req.dbUser._id);
  const owned = await StudentGroup.findOne({ _id: req.params.id, ownerId: uid, kind: "group" });
  if (owned) return owned;
  const ws = currentWorkspace();
  if (!ws) return null;
  const [inst, teaching] = await Promise.all([
    Institution.findById(ws).select("admins").lean(),
    Batch.find({ institutionId: ws, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }, { "subjects.teacherId": uid }] }).select("groupIds").lean(),
  ]);
  const isAdmin = (inst?.admins || []).map(String).includes(uid);
  const teachingGroupIds = teaching.flatMap((b) => (b.groupIds || []).map(String));
  const doc = await StudentGroup.findOne({ _id: req.params.id, ownerId: instOwner(ws), kind: "group" });
  if (!doc) return null;
  if (isAdmin || teachingGroupIds.includes(String(doc._id))) return doc;
  return null;
}
async function setClassCode(cls) {
  for (let i = 0; i < 6; i++) {
    try { cls.joinCode = randomCode(); await cls.save(); return cls.joinCode; } catch (e) { if (e?.code !== 11000) throw e; }
  }
  return null;
}
router.get("/teacher/groups/:id/join-code", isTeacherUser, wrap(async (req, res) => {
  const cls = await myClass(req);
  if (!cls) return fail(res, 404, "Batch not found");
  res.json({ success: true, joinCode: cls.joinCode || await setClassCode(cls) });
}));
router.post("/teacher/groups/:id/join-code/regenerate", isTeacherUser, wrap(async (req, res) => {
  const cls = await myClass(req);
  if (!cls) return fail(res, 404, "Batch not found");
  res.json({ success: true, joinCode: await setClassCode(cls) });
}));

// Join requests belong to the teacher's own (Personal) batches â€” hidden inside an institution workspace
const personalOnly = (req, res, next) => (currentWorkspace() ? fail(res, 403, "Join requests are only available in your Personal workspace") : next());

router.get("/teacher/join-requests", isTeacherUser, personalOnly, wrap(async (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const teacherId = String(req.dbUser._id);
  const [requests, counts] = await Promise.all([
    JoinRequest.find({ kind: "teacher", teacherId, status }).sort({ createdAt: -1 }).limit(500).lean(),
    JoinRequest.aggregate([{ $match: { kind: "teacher", teacherId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const classIds = [...new Set(requests.map((r) => r.classId).filter(isId))];
  const cls = classIds.length ? await StudentGroup.find({ _id: { $in: classIds } }).select("name").lean() : [];
  const cn = new Map(cls.map((c) => [String(c._id), c.name]));
  res.json({ success: true, requests: requests.map((r) => ({ ...r, className: cn.get(String(r.classId)) || "" })), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
}));

// body: { ids, decision: "approve"|"reject", targetId } â€” targetId = one of my classrooms or groups
router.post("/teacher/join-requests/decide", isTeacherUser, personalOnly, wrap(async (req, res) => {
  const teacherId = String(req.dbUser._id);
  const { ids = [], decision, targetId } = req.body || {};
  if (!["approve", "reject"].includes(decision)) return fail(res, 400, "Bad decision");
  const reqs = await JoinRequest.find({ _id: { $in: ids.filter(isId) }, kind: "teacher", teacherId, status: "pending" });
  if (!reqs.length) return fail(res, 404, "No pending requests");
  if (decision === "approve") {
    // targetId overrides; otherwise each request goes to the class whose code it used
    const byTarget = new Map();
    for (const r of reqs) {
      const t = isId(targetId) ? targetId : r.classId;
      if (!isId(t)) return fail(res, 400, "Pick a classroom or group to add them to");
      byTarget.set(t, [...(byTarget.get(t) || []), r]);
    }
    const policy = await getTeacherPolicy(teacherId);
    for (const [t, list] of byTarget) {
      const target = await StudentGroup.findOne({ _id: t, ownerId: teacherId });
      if (!target) return fail(res, 404, "Classroom or group not found");
      const need = target.kind === "group" ? "groups.manage" : "classrooms.direct";
      if (!policy.independent && !policy.permissions.includes(need))
        return fail(res, 403, target.kind === "group" ? "Your institution doesn't allow you to manage groups" : "Add them to a group, then link the group to the classroom");
      const have = new Set(target.members.map((m) => m.email));
      const now = new Date();
      list.forEach((r) => !have.has(r.email) && (have.add(r.email), target.members.push({ name: r.name, email: r.email, joinedAt: now })));
      await target.save();
    }
  }
  await JoinRequest.updateMany({ _id: { $in: reqs.map((r) => r._id) } }, {
    status: decision === "approve" ? "approved" : "rejected", decidedBy: teacherId, decidedAt: new Date(),
  });
  res.json({ success: true, count: reqs.length });
}));

// GET /api/student/institution-announcements â€” batch stream posts for every batch the student is in
router.get("/student/institution-announcements", wrap(async (req, res) => {
  const user = await User.findById(req.user.userId).select("email").lean();
  if (!user) return fail(res, 401, "User not found");
  const groups = await StudentGroup.find({ ownerId: /^inst:/, kind: "group", "members.email": user.email }).select("_id").lean();
  const batches = await Batch.find({ groupIds: { $in: groups.map((g) => String(g._id)) }, archived: false }).select("name").lean();
  const items = await BatchAnnouncement.find({ batchId: { $in: batches.map((b) => b._id) } }).sort({ pinned: -1, createdAt: -1 }).limit(50).lean();
  const names = new Map(batches.map((b) => [String(b._id), b.name]));
  res.json({ success: true, announcements: items.map((a) => ({ ...a, batchName: names.get(String(a.batchId)) })) });
}));

// â”€â”€ Institution batches a teacher is assigned to (teacher app) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
async function teacherBatchQuery(req) {
  const ws = currentWorkspace();
  if (!ws) return null; // Personal workspace has no institution classes
  const uid = String(req.user.userId);
  return { institutionId: ws, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }, { "subjects.teacherId": uid }] };
}

router.get("/teacher/batches", wrap(async (req, res) => {
  const q = await teacherBatchQuery(req);
  if (!q) return res.json({ success: true, batches: [], institution: null });
  const [batches, rooms, inst, depts] = await Promise.all([
    Batch.find(q).select("-students").sort({ name: 1 }).lean(),
    syncAssignedClassrooms(q.institutionId, req.user.userId),
    Institution.findById(q.institutionId).select("name teachers").lean(),
    Department.find({ institutionId: q.institutionId }).select("name code").lean(),
  ]);
  const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("name members").lean();
  const byId = new Map(groups.map((g) => [String(g._id), g]));
  const tName = new Map((inst?.teachers || []).map((t) => [t.userId, t.name || t.email]));
  const dName = new Map(depts.map((d) => [String(d._id), d.code || d.name]));
  res.json({
    success: true,
    institution: inst ? { _id: inst._id, name: inst.name } : null,
    batches: batches.map((b) => {
      const gs = b.groupIds.map((id) => byId.get(id)).filter(Boolean);
      return {
        _id: b._id,
        departmentId: b.departmentId || null,
        departmentName: b.departmentId ? (dName.get(String(b.departmentId)) || null) : null,
        // one entry per subject this teacher teaches here â†’ its classroom
        teaching: rooms.filter((r) => r.batchId === String(b._id)).map((r) => {
          const sub = (b.subjects || []).find((x) => String(x._id) === r.subjectId);
          const tid = sub?.teacherId ? String(sub.teacherId) : null;
          return { classroomId: r.classroomId, subjectId: r.subjectId, subject: sub?.subject || null, subjectCode: sub?.subjectCode || "", teacherId: tid, teacherName: (tid && tName.get(tid)) || null, credits: sub?.credits ?? null, hoursPerWeek: sub?.hoursPerWeek ?? null, startDate: sub?.startDate || null, endDate: sub?.endDate || null };
        }),
        name: b.name, code: b.code, year: b.year,
        isAdvisor: b.advisorId === String(req.user.userId),
        advisorId: b.advisorId || null, advisor: tName.get(b.advisorId) || null, groups: gs.map((g) => ({ _id: g._id, name: g.name, members: g.members.length })),
        studentCount: new Set(gs.flatMap((g) => g.members.map((m) => m.email))).size,
        teachers: b.teacherIds.map((id) => tName.get(id)).filter(Boolean),
      };
    }),
  });
}));

// Teacher profile within the same institution (for teacher app hyperlinks)
router.get("/teacher/teachers/:userId/profile", wrap(async (req, res) => {
  const q = await teacherBatchQuery(req);
  if (!q) return fail(res, 404, "Institution not found");
  const uid = String(req.params.userId || "").trim();
  const inst = await Institution.findById(q.institutionId).select("name teachers").lean();
  const entry = (inst?.teachers || []).find((t) => String(t.userId) === uid);
  if (!entry) return fail(res, 404, "Teacher not found in your institution");

  const [user, batches, roleDoc] = await Promise.all([
    isId(uid) ? User.findById(uid).select("name email profilePicture createdAt").lean() : null,
    Batch.find({ institutionId: q.institutionId, archived: false, $or: [{ teacherIds: uid }, { advisorId: uid }, { "subjects.teacherId": uid }] })
      .select("name code year advisorId subjects")
      .sort({ name: 1 })
      .lean(),
    entry.roleId && isId(entry.roleId) ? AdminRole.findById(entry.roleId).select("name").lean() : null,
  ]);

  const subjects = batches.flatMap((b) =>
    (b.subjects || [])
      .filter((s) => String(s.teacherId) === uid)
      .map((s) => ({
        _id: String(s._id),
        subject: s.subject,
        subjectCode: s.subjectCode || "",
        credits: s.credits ?? null,
        hoursPerWeek: s.hoursPerWeek ?? null,
        startDate: s.startDate || null,
        endDate: s.endDate || null,
        batchId: String(b._id),
        batchName: b.name,
        batchCode: b.code || "",
      }))
  );

  const advising = batches
    .filter((b) => String(b.advisorId) === uid)
    .map((b) => ({ _id: String(b._id), name: b.name, code: b.code || "", year: b.year || "" }));

  res.json({
    success: true,
    institution: { _id: String(inst._id), name: inst.name },
    teacher: {
      userId: uid,
      name: user?.name || entry.name || "",
      email: user?.email || entry.email || "",
      profilePicture: user?.profilePicture || null,
      joinedAt: entry.addedAt || user?.createdAt || null,
      roleName: roleDoc?.name === "Restricted teacher" ? "Subject teacher" : (roleDoc?.name || "Teacher"),
    },
    subjects,
    advising,
  });
}));

// Faculty advisor view: the whole class across every subject
async function advisorBatch(req) {
  const q = await teacherBatchQuery(req);
  if (!q || !isId(req.params.id)) return null;
  return Batch.findOne({ institutionId: q.institutionId, archived: false, _id: req.params.id, advisorId: String(req.user.userId) })
    .select("name code year advisorId groupIds teacherIds subjects").lean();
}

router.get("/teacher/batches/:id", wrap(async (req, res) => {
  const batch = await advisorBatch(req);
  if (!batch) return fail(res, 403, "Only the faculty advisor can open the whole-class view");
  const groups = await StudentGroup.find({ _id: { $in: batch.groupIds } }).select("name members").lean();
  const people = new Map();
  const groupsOf = new Map();
  groups.forEach((g) => g.members.forEach((m) => {
    if (!people.has(m.email)) people.set(m.email, m.name);
    groupsOf.set(m.email, [...(groupsOf.get(m.email) || []), g.name]);
  }));
  const [perf, announcements, bySub] = await Promise.all([
    batchPerformance({ batch, people }),
    BatchAnnouncement.find({ batchId: batch._id }).sort({ pinned: -1, createdAt: -1 }).limit(20).lean(),
    subjectBreakdown(batch, people),
  ]);
  res.json({
    success: true,
    batch: { _id: batch._id, name: batch.name, code: batch.code, year: batch.year, isAdvisor: true },
    groups: groups.map((g) => ({ _id: g._id, name: g.name, members: g.members.length })),
    ...perf,
    subjects: bySub.subjects,
    students: perf.students.map((s) => ({ ...s, groups: groupsOf.get(s.email) || [], bySubject: bySub.perStudent.get(s.email) || {} })),
    announcements,
  });
}));

// One student across all subjects of the class (faculty advisor)
router.get("/teacher/batches/:id/students/:email", wrap(async (req, res) => {
  const batch = await advisorBatch(req);
  if (!batch) return fail(res, 403, "Only the faculty advisor can see a student across subjects");
  const email = String(req.params.email || "").toLowerCase();
  const inClass = await StudentGroup.exists({ _id: { $in: batch.groupIds }, "members.email": email });
  if (!inClass) return fail(res, 404, "Student not in this class");
  const people = new Map([[email, ""]]);
  const bySub = await subjectBreakdown(batch, people, true);
  const u = await User.findOne({ email }).select("name").lean();
  res.json({ success: true, student: { email, name: u?.name || "" }, batch: { _id: batch._id, name: batch.name }, subjects: bySub.subjects, sessions: bySub.sessions });
}));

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
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const bFilter = hodScope ? hodScope.batchFilter : batchScope(req);
  const batches = await Batch.find({ ...bFilter, archived: false }).select("-students").lean();
  const [students, groups, pendingInvites, adminCount] = await Promise.all([
    hodScope
      ? InstitutionStudent.countDocuments({
          institutionId: institution._id,
          $or: [
            { departmentId: { $in: hodScope.dids } },
            ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
          ],
        })
      : InstitutionStudent.countDocuments({ institutionId: institution._id }),
    hodScope
      ? Promise.resolve(hodScope.groupIds.length)
      : StudentGroup.countDocuments({ ownerId: instOwner(institution._id), kind: "group" }),
    TeacherInvite.countDocuments({ institutionId: institution._id, status: "pending" }),
    AdminMember.countDocuments({ institutionId: institution._id }),
  ]);
  res.json({
    success: true,
    stats: {
      teachers: institution.teachers.length,
      students,
      groups,
      batches: batches.length,
      pendingInvites,
      admins: adminCount + institution.admins.length,
      batchesWithoutAdvisor: batches.filter((b) => !b.advisorId).length,
    },
    recentBatches: batches.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, groups: b.groupIds.length, teachers: b.teacherIds.length, advisorId: b.advisorId })),
  });
}));

/* ---------------- Teachers ---------------- */

async function scopedTeacherSet(req) {
  const selfId = String(req.dbUser._id);
  if (req.admin.isAdvisorOnly) {
    const batches = await Batch.find(batchScope(req)).select("advisorId teacherIds subjects.teacherId").lean();
    const ids = new Set([selfId]);
    batches.forEach((b) => {
      if (b.advisorId) ids.add(String(b.advisorId));
      (b.teacherIds || []).forEach((id) => ids.add(String(id)));
      (b.subjects || []).forEach((s) => s.teacherId && ids.add(String(s.teacherId)));
    });
    return ids;
  }
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    const ids = new Set([selfId]);
    if (!dids.length) return ids;
    const { batchFilter } = await hodScopeData(req);
    const [depts, batches] = await Promise.all([
      Department.find({ institutionId: req.admin.institutionId, _id: { $in: dids } }).select("hodId").lean(),
      Batch.find({ ...batchFilter, archived: false }).select("advisorId teacherIds subjects.teacherId").lean(),
    ]);
    (req.admin.institution.teachers || []).forEach((t) => {
      if (t.departmentId && dids.includes(String(t.departmentId))) ids.add(String(t.userId));
    });
    depts.forEach((d) => d.hodId && ids.add(String(d.hodId)));
    batches.forEach((b) => {
      if (b.advisorId) ids.add(String(b.advisorId));
      (b.teacherIds || []).forEach((id) => ids.add(String(id)));
      (b.subjects || []).forEach((s) => s.teacherId && ids.add(String(s.teacherId)));
    });
    return ids;
  }
  return null;
}

router.get("/admin/teachers", can("teachers.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const allowedIds = await scopedTeacherSet(req);
  const memberEmails = [...new Set((institution.teachers || []).map((t) => String(t.email || "").trim().toLowerCase()).filter(Boolean))];
  const bScope = await resolveBatchScope(req);
  const [batches, invites, depts] = await Promise.all([
    Batch.find({ ...bScope, archived: false }).select("name teacherIds advisorId subjects.teacherId").lean(),
    req.admin.perms.has("teachers.manage")
      ? TeacherInvite.find({
          institutionId: institution._id,
          status: "pending",
          expiresAt: { $gt: new Date() },
          ...(memberEmails.length ? { email: { $nin: memberEmails } } : {}),
        }).select("email expiresAt createdAt").lean()
      : [],
    Department.find({ institutionId: institution._id }).select("name code").lean(),
  ]);
  const deptNameById = new Map(depts.map((d) => [String(d._id), d.name]));
  const teachers = institution.teachers
    .filter((t) => !allowedIds || allowedIds.has(String(t.userId)))
    .map((t) => ({
      ...t,
      departmentId: t.departmentId || null,
      departmentName: (t.departmentId && deptNameById.get(String(t.departmentId))) || null,
      batches: batches.filter((b) => b.teacherIds.includes(t.userId) || (b.subjects || []).some((s) => String(s.teacherId || "") === t.userId)).map((b) => ({ _id: b._id, name: b.name })),
      advises: batches.filter((b) => b.advisorId === t.userId).map((b) => ({ _id: b._id, name: b.name })),
    }));
  res.json({ success: true, teachers, invites });
}));

router.post("/admin/teachers/invite", can("teachers.manage"), wrap(async (req, res) => {
  const institution = await Institution.findById(req.admin.institutionId);
  const emails = [...new Set((req.body?.emails || []).map((e) => String(e).trim().toLowerCase()))].filter((e) => EMAIL_RE.test(e));
  if (!emails.length) return fail(res, 400, "No valid emails");
  if (emails.length > 100) return fail(res, 400, "Max 100 invites at once");
  const members = new Set(institution.teachers.map((t) => String(t.email || "").trim().toLowerCase()).filter(Boolean));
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
  const other = await Institution.findOne({ _id: { $ne: iid }, "teachers.userId": userId }).select("_id").lean();
  await User.updateOne({ _id: userId, institutionId: iid, role: "teacher" }, { institutionId: other?._id || null });
  invalidateUserCache(userId);
  invalidateTeacherPolicy(userId);
  invalidateWorkspaceCache(userId);
  res.json({ success: true });
}));

/* ---------------- Students (institution directory) ---------------- */

const cleanStudents = (list = []) => {
  const seen = new Set();
  return list
    .map((s) => (typeof s === "string" ? { email: s } : s))
    .map((s) => ({ name: String(s.name || "").trim(), email: String(s.email || "").trim().toLowerCase(), rollNo: String(s.rollNo || "").trim() }))
    .filter((s) => EMAIL_RE.test(s.email) && !seen.has(s.email) && seen.add(s.email));
};

// Upsert into the directory; existing names are filled, never blanked
async function addToDirectory(req, list) {
  const iid = req.admin.institutionId;
  if (!list.length) return 0;
  const r = await InstitutionStudent.bulkWrite(list.map((s) => ({
    updateOne: {
      filter: { institutionId: iid, email: s.email },
      update: {
        $setOnInsert: { institutionId: iid, email: s.email, addedBy: String(req.dbUser._id) },
        ...(s.name || s.rollNo ? { $set: { ...(s.name ? { name: s.name } : {}), ...(s.rollNo ? { rollNo: s.rollNo } : {}) } } : {}),
      },
      upsert: true,
    },
  })), { ordered: false });
  // Students who already have an account are active straight away
  const existing = await User.find({ email: { $in: list.map((s) => s.email) } }).select("email").lean();
  if (existing.length)
    await InstitutionStudent.updateMany(
      { institutionId: iid, email: { $in: existing.map((u) => u.email) }, status: "invited" },
      { $set: { status: "active", joinedAt: new Date() } }
    );
  return r.upsertedCount || 0;
}

// Groups / batches the current admin may see (advisors: only groups in batches they advise)
async function scopedGroupIds(req) {
  if (!req.admin.isAdvisorOnly) return null;
  const batches = await Batch.find(batchScope(req)).select("groupIds").lean();
  return [...new Set(batches.flatMap((b) => b.groupIds))];
}

async function hodScopeData(req) {
  const iid = req.admin.institutionId;
  const dids = req.admin.hodDeptIds || [];
  if (!dids.length) return { dids: [], batchFilter: { ...tenant(req), _id: null }, groupIds: [], emails: [] };
  const deptGroups = await StudentGroup.find({
    ownerId: instOwner(iid),
    kind: "group",
    departmentId: { $in: dids },
  }).select("_id").lean();
  const deptGroupIds = deptGroups.map((g) => String(g._id));
  const batchFilter = {
    ...tenant(req),
    $or: [
      { departmentId: { $in: dids } },
      ...(deptGroupIds.length ? [{ $or: [{ departmentId: null }, { departmentId: "" }], groupIds: { $in: deptGroupIds } }] : []),
    ],
  };
  const hodBatches = await Batch.find({ ...batchFilter, archived: false }).select("groupIds").lean();
  const groupIds = [...new Set([...deptGroupIds, ...hodBatches.flatMap((b) => (b.groupIds || []).map(String))])];
  const allGroups = groupIds.length
    ? await StudentGroup.find({ _id: { $in: groupIds } }).select("members.email").lean()
    : [];
  const emails = [...new Set(allGroups.flatMap((g) => (g.members || []).map((m) => m.email)))];
  return { dids, batchFilter, groupIds, emails };
}

async function resolveBatchScope(req) {
  if (!req.admin.isHodOnly) return batchScope(req);
  const { batchFilter } = await hodScopeData(req);
  return batchFilter;
}

router.get("/admin/students", can("students.view"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  const search = String(req.query.search || "").toLowerCase().trim();
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const scoped = await scopedGroupIds(req);
  const groupQ = { ownerId: instOwner(iid), kind: "group" };
  if (scoped) groupQ._id = { $in: scoped };
  else if (hodScope) groupQ._id = { $in: hodScope.groupIds };
  const dirQ = hodScope
    ? {
        institutionId: iid,
        $or: [
          { departmentId: { $in: hodScope.dids } },
          ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
        ],
      }
    : { institutionId: iid };
  const [dir, groups, batches, depts] = await Promise.all([
    InstitutionStudent.find(dirQ).sort({ name: 1, email: 1 }).lean(),
    StudentGroup.find(groupQ).select("name members departmentId year").lean(),
    Batch.find({ ...(hodScope ? hodScope.batchFilter : batchScope(req)), archived: false }).select("name groupIds departmentId").lean(),
    Department.find({ institutionId: iid }).select("name code durationYears").lean(),
  ]);
  const deptNameById = new Map(depts.map((d) => [String(d._id), d.name]));
  const groupsOf = new Map();
  groups.forEach((g) => g.members.forEach((m) => {
    if (!groupsOf.has(m.email)) groupsOf.set(m.email, []);
    groupsOf.get(m.email).push({ _id: g._id, name: g.name, departmentId: g.departmentId || null, year: g.year || null });
  }));
  let students = dir.map((s) => {
    const gs = groupsOf.get(s.email) || [];
    const gIds = new Set(gs.map((g) => String(g._id)));
    const deptId = s.departmentId || gs.find((g) => g.departmentId)?.departmentId || null;
    const yr = s.year || gs.find((g) => g.year)?.year || null;
    return {
      _id: s._id, name: s.name, email: s.email, rollNo: s.rollNo, createdAt: s.createdAt,
      status: s.status || "invited", source: s.source || "admin", invitedAt: s.invitedAt || s.createdAt, joinedAt: s.joinedAt,
      departmentId: deptId,
      departmentName: (deptId && deptNameById.get(String(deptId))) || null,
      year: yr,
      groups: gs.map(({ _id, name }) => ({ _id, name })),
      batches: batches.filter((b) => b.groupIds.some((id) => gIds.has(id))).map((b) => ({ _id: b._id, name: b.name })),
    };
  });
  if (scoped) students = students.filter((s) => s.groups.length); // advisors see only their batches' students
  if (search) students = students.filter((s) => s.email.includes(search) || s.name.toLowerCase().includes(search) || s.rollNo.toLowerCase().includes(search));

  // Enrich with scoped activity & performance metrics (matching Teacher Portal /teacher/students)
  const stuEmails = students.map((s) => s.email);
  if (stuEmails.length) {
    const teacherIds = institutionTeacherIds(req);
    const [users, instFiles] = await Promise.all([
      User.find({ email: { $in: stuEmails } }).select("_id email").lean(),
      UserFile.find({ workspaceId: String(iid), userId: { $in: teacherIds } }).select("_id").lean(),
    ]);
    const uidByEmail = new Map(users.map((u) => [u.email, String(u._id)]));
    const emailByUid = new Map(users.map((u) => [String(u._id), u.email]));
    const uidList = users.map((u) => String(u._id));
    const fileIds = instFiles.map((f) => String(f._id));
    const [sessions, chatRows] = fileIds.length
      ? await Promise.all([
          EvaluationSession.find({
            fileId: { $in: fileIds },
            status: "completed",
            $or: [{ userEmail: { $in: stuEmails } }, ...(uidList.length ? [{ userId: { $in: uidList } }] : [])],
          }).select("userId userEmail totalScore maxScore completedAt createdAt").lean(),
          uidList.length
            ? ChatSession.find({ fileId: { $in: fileIds }, userId: { $in: uidList } }).select("userId updatedAt createdAt").lean()
            : [],
        ])
      : [[], []];

    const sessByEmail = new Map();
    for (const s of sessions) {
      const em = (s.userEmail || emailByUid.get(String(s.userId)) || "").toLowerCase();
      if (!em) continue;
      if (!sessByEmail.has(em)) sessByEmail.set(em, []);
      sessByEmail.get(em).push(s);
    }
    const chatsByEmail = new Map();
    for (const c of chatRows) {
      const em = (emailByUid.get(String(c.userId)) || "").toLowerCase();
      if (!em) continue;
      if (!chatsByEmail.has(em)) chatsByEmail.set(em, []);
      chatsByEmail.get(em).push(c);
    }
    const now = Date.now();
    const FOURTEEN_D = 14 * 864e5;
    students = students.map((st) => {
      const sv = sessByEmail.get(st.email) || [];
      const sc = chatsByEmail.get(st.email) || [];
      const scored = sv.filter((x) => x.maxScore > 0);
      const avgScore = scored.length
        ? Math.round(scored.reduce((a, x) => a + (x.totalScore / x.maxScore) * 100, 0) / scored.length)
        : null;
      const times = [
        st.joinedAt ? +new Date(st.joinedAt) : 0,
        ...sv.map((x) => +new Date(x.completedAt || x.createdAt || 0)),
        ...sc.map((x) => +new Date(x.updatedAt || x.createdAt || 0)),
      ].filter(Boolean);
      const lastMs = times.length ? Math.max(...times) : 0;
      const lastActive = lastMs ? new Date(lastMs).toISOString() : null;
      let health = "on_track";
      if (!lastMs && !sv.length && !sc.length) health = "never_active";
      else if (lastMs && now - lastMs > FOURTEEN_D) health = "inactive";
      else if (avgScore !== null && avgScore < 40) health = "needs_help";
      else if (avgScore !== null && avgScore < 60) health = "struggling";
      else if (sv.length === 0) health = "not_tested";
      return { ...st, avgScore, vivas: sv.length, chats: sc.length, lastActive, health };
    });
  }

  res.json({ success: true, students, total: students.length });
}));

// body: { students: [{ name, email, rollNo }] | string[] }
router.post("/admin/students", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Advisors add students through their batch groups");
  const list = cleanStudents(req.body?.students);
  if (!list.length) return fail(res, 400, "No valid emails");
  if (list.length > 5000) return fail(res, 400, "Max 5000 at once");
  const added = await addToDirectory(req, list);
  res.json({ success: true, added, skipped: list.length - added });
}));

// Removes from the directory and every institution group
router.post("/admin/students/remove", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const emails = (req.body?.emails || []).map((e) => String(e).toLowerCase());
  const iid = req.admin.institutionId;
  await InstitutionStudent.deleteMany({ institutionId: iid, email: { $in: emails } });
  await StudentGroup.updateMany({ ownerId: instOwner(iid) }, { $pull: { members: { email: { $in: emails } } } });
  res.json({ success: true });
}));

/* ---------------- Groups (institution-owned; assigned to batches) ---------------- */

const groupView = (g, batches, deptNameById = new Map()) => ({
  _id: g._id, name: g.name, description: g.description, members: g.members, updatedAt: g.updatedAt,
  departmentId: g.departmentId || null,
  departmentName: (g.departmentId && deptNameById.get(String(g.departmentId))) || null,
  year: g.year || null,
  batches: batches.filter((b) => b.groupIds.includes(String(g._id))).map((b) => ({ _id: b._id, name: b.name })),
});

async function loadGroup(req, res) {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id"), null;
  const scoped = await scopedGroupIds(req);
  if (scoped && !scoped.includes(req.params.id)) return fail(res, 404, "Group not found"), null;
  if (req.admin.isHodOnly) {
    const { groupIds } = await hodScopeData(req);
    if (!groupIds.includes(req.params.id)) return fail(res, 404, "Group not found"), null;
  }
  const g = await StudentGroup.findOne({ _id: req.params.id, ownerId: instOwner(req.admin.institutionId), kind: "group" });
  if (!g) return fail(res, 404, "Group not found"), null;
  return g;
}

router.get("/admin/groups", can("students.view"), wrap(async (req, res) => {
  const scoped = await scopedGroupIds(req);
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const q = { ownerId: instOwner(req.admin.institutionId), kind: "group" };
  if (scoped) q._id = { $in: scoped };
  else if (hodScope) q._id = { $in: hodScope.groupIds };
  const [groups, batches, depts] = await Promise.all([
    StudentGroup.find(q).sort({ name: 1 }).lean(),
    Batch.find({ institutionId: req.admin.institutionId }).select("name groupIds").lean(),
    Department.find({ institutionId: req.admin.institutionId }).select("name").lean(),
  ]);
  const deptNameById = new Map(depts.map((d) => [String(d._id), d.name]));
  res.json({ success: true, groups: groups.map((g) => groupView(g, batches, deptNameById)) });
}));

router.post("/admin/groups", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Ask an admin to create groups");
  const { name, description = "", members = [], year = null } = req.body || {};
  let { departmentId = null } = req.body || {};
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return fail(res, 403, "No department assigned");
    departmentId = dids.length === 1 ? dids[0] : (dids.includes(String(departmentId || "")) ? departmentId : dids[0]);
  }
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const list = cleanStudents(members);
  await addToDirectory(req, list);
  const yr = year != null && year !== "" ? Number(year) : null;
  const g = await StudentGroup.create({
    ownerId: instOwner(req.admin.institutionId), kind: "group", name: String(name).trim(), description,
    departmentId: departmentId || null,
    year: yr,
    members: list.map(({ name, email }) => ({ name, email })),
  });
  if (departmentId || yr) {
    await InstitutionStudent.updateMany(
      { institutionId: req.admin.institutionId, email: { $in: list.map((m) => m.email) } },
      { $set: { ...(departmentId ? { departmentId } : {}), ...(yr ? { year: yr } : {}) } }
    );
  }
  res.status(201).json({ success: true, group: g });
}));

// body: name?, description?, departmentId?, year?, members? (replace), addMembers?, removeEmails?
router.patch("/admin/groups/:id", can("students.manage"), wrap(async (req, res) => {
  const g = await loadGroup(req, res);
  if (!g) return;
  const b = req.body || {};
  if ("name" in b) g.name = String(b.name).trim() || g.name;
  if ("description" in b) g.description = b.description;
  if ("departmentId" in b && !req.admin.isHodOnly && !req.admin.isAdvisorOnly) g.departmentId = b.departmentId || null;
  if ("year" in b) g.year = b.year != null && b.year !== "" ? Number(b.year) : null;
  const current = g.members.map((m) => ({ name: m.name, email: m.email }));
  let next = current;
  if ("members" in b) next = cleanStudents(b.members);
  if (b.addMembers) next = cleanStudents([...next, ...b.addMembers]);
  if (b.removeEmails) {
    const rm = new Set(b.removeEmails.map((e) => String(e).toLowerCase()));
    next = next.filter((m) => !rm.has(m.email));
  }
  if (next !== current) {
    await addToDirectory(req, next);
    // keep joinedAt for members that stay
    const old = new Map(g.members.map((m) => [m.email, m.joinedAt]));
    g.members = next.map(({ name, email }) => ({ name, email, joinedAt: old.get(email) || null }));
  }
  await g.save();
  res.json({ success: true, group: g });
}));

router.delete("/admin/groups/:id", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const g = await loadGroup(req, res);
  if (!g) return;
  await Batch.updateMany({ institutionId: req.admin.institutionId }, { $pull: { groupIds: String(g._id) } });
  await g.deleteOne();
  res.json({ success: true });
}));

/* ---------------- Batches (groups â†’ batch) ---------------- */

const teacherSet = (req) => new Set(req.admin.institution.teachers.map((t) => t.userId));

async function validGroupIds(req, ids = []) {
  const clean = [...new Set(ids.map(String))].filter(isId);
  const found = await StudentGroup.find({ _id: { $in: clean }, ownerId: instOwner(req.admin.institutionId), kind: "group" }).select("_id").lean();
  return found.map((g) => String(g._id));
}

// Adds groups (with member counts) and the de-duplicated student count
async function withGroups(batches) {
  const ids = [...new Set(batches.flatMap((b) => b.groupIds))];
  const deptIds = [...new Set(batches.map((b) => b.departmentId).filter(isId))];
  const [groups, depts] = await Promise.all([
    StudentGroup.find({ _id: { $in: ids } }).select("name members").lean(),
    deptIds.length ? Department.find({ _id: { $in: deptIds } }).select("name").lean() : [],
  ]);
  const byId = new Map(groups.map((g) => [String(g._id), g]));
  const deptById = new Map(depts.map((d) => [String(d._id), d.name]));
  return batches.map((b) => {
    const gs = b.groupIds.map((id) => byId.get(id)).filter(Boolean);
    const emails = new Set(gs.flatMap((g) => g.members.map((m) => m.email)));
    return {
      ...b,
      departmentId: b.departmentId || null,
      departmentName: (b.departmentId && deptById.get(String(b.departmentId))) || null,
      groups: gs.map((g) => ({ _id: g._id, name: g.name, members: g.members.length })),
      studentCount: emails.size,
    };
  });
}

router.get("/admin/batches", can("batches.view"), wrap(async (req, res) => {
  const q = await resolveBatchScope(req);
  if (req.query.archived !== "true") q.archived = false;
  const batches = await Batch.find(q).select("-students").sort({ updatedAt: -1 }).lean();
  res.json({ success: true, batches: await withGroups(batches) });
}));

router.get("/admin/batches/:id", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id }).select("-students").lean();
  if (!batch) return fail(res, 404, "Batch not found");
  const [withG] = await withGroups([batch]);
  const groups = await StudentGroup.find({ _id: { $in: batch.groupIds } }).select("name members").lean();
  const students = new Map();
  groups.forEach((g) => g.members.forEach((m) => {
    const cur = students.get(m.email) || { name: m.name, email: m.email, groups: [] };
    cur.groups.push(g.name);
    students.set(m.email, cur);
  }));
  res.json({ success: true, batch: withG, students: [...students.values()] });
}));

router.post("/admin/batches", can("batches.manage"), wrap(async (req, res) => {
  const { name, code, year, description, teacherIds = [], advisorId = null, groupIds = [] } = req.body || {};
  let { departmentId = null } = req.body || {};
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return fail(res, 403, "No department assigned");
    departmentId = dids.length === 1 ? dids[0] : (dids.includes(String(departmentId || "")) ? departmentId : dids[0]);
  }
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const valid = teacherSet(req);
  const deptTeachers = req.admin.isHodOnly ? await scopedTeacherSet(req) : null;
  if (advisorId && !valid.has(advisorId)) return fail(res, 400, "Advisor must be a teacher in this institution");
  if (deptTeachers && advisorId && !deptTeachers.has(String(advisorId))) return fail(res, 400, "Teacher must belong to your department");
  if (deptTeachers && teacherIds.some((t) => valid.has(t) && !deptTeachers.has(String(t)))) return fail(res, 400, "Teacher must belong to your department");
  const batch = await Batch.create({
    institutionId: req.admin.institutionId, name, code, year, description, departmentId: departmentId || null,
    teacherIds: [...new Set(teacherIds.filter((t) => valid.has(t)))],
    advisorId, groupIds: await validGroupIds(req, groupIds),
  });
  await Promise.all((batch.teacherIds || []).map((tid) => syncAssignedClassrooms(req.admin.institutionId, tid)));
  if (advisorId) await syncInstitutionalRoles(req.admin.institutionId);
  res.status(201).json({ success: true, batch });
}));

// Body may contain any of: name, code, year, description, archived, teacherIds, advisorId, groupIds
router.patch("/admin/batches/:id", can("batches.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id });
  if (!batch) return fail(res, 404, "Batch not found");
  const b = req.body || {};
  const valid = teacherSet(req);
  const deptTeachers = req.admin.isHodOnly ? await scopedTeacherSet(req) : null;
  for (const k of ["name", "code", "year", "description", "archived"]) if (k in b) batch[k] = b[k];
  if ("departmentId" in b && !req.admin.isHodOnly) batch.departmentId = b.departmentId || null;
  if ("teacherIds" in b) {
    const tids = (b.teacherIds || []).filter((t) => valid.has(t));
    if (deptTeachers && tids.some((t) => !deptTeachers.has(String(t)))) return fail(res, 400, "Teacher must belong to your department");
    batch.teacherIds = tids;
  }
  if ("advisorId" in b) {
    if (b.advisorId && !valid.has(b.advisorId)) return fail(res, 400, "Advisor must be a teacher in this institution");
    if (deptTeachers && b.advisorId && !deptTeachers.has(String(b.advisorId))) return fail(res, 400, "Teacher must belong to your department");
    batch.advisorId = b.advisorId || null;
  }
  if ("groupIds" in b) batch.groupIds = await validGroupIds(req, b.groupIds || []);
  if ("subjects" in b) {
    const num = (v) => (v === "" || v == null || isNaN(+v) ? null : +v);
    const day = (v) => (v && !isNaN(new Date(v)) ? new Date(v) : null);
    const rows = [];
    for (const r of Array.isArray(b.subjects) ? b.subjects.slice(0, 100) : []) {
      const tid = String(r?.teacherId || "").trim();
      if (tid && !valid.has(tid)) return fail(res, 400, "Teacher must be from this institution");
      if (deptTeachers && tid && !deptTeachers.has(tid)) return fail(res, 400, "Teacher must belong to your department");
      const subject = String(r.subject || "").trim();
      if (!subject) return fail(res, 400, "Course name is required");
      const row = { teacherId: tid, subject, subjectCode: String(r.subjectCode || "").trim(), credits: num(r.credits), hoursPerWeek: num(r.hoursPerWeek), startDate: day(r.startDate), endDate: day(r.endDate) };
      if (row.startDate && row.endDate && row.endDate < row.startDate) return fail(res, 400, `"${subject}": end date is before start date`);
      rows.push(row);
    }
    batch.subjects = rows;
    // Assigned teachers = whoever teaches a course here
    batch.teacherIds = [...new Set(rows.map((r) => r.teacherId).filter(Boolean))];
  }
  if ("teacherIds" in b && !("subjects" in b)) batch.subjects = (batch.subjects || []).filter((r) => batch.teacherIds.includes(r.teacherId));
  const prevTeachers = new Set(batch.teacherIds || []);
  await batch.save();
  const syncTeachers = [...new Set([...prevTeachers, ...(batch.teacherIds || [])])];
  await Promise.all(syncTeachers.map((tid) => syncAssignedClassrooms(req.admin.institutionId, tid)));
  if ("advisorId" in b || "archived" in b) await syncInstitutionalRoles(req.admin.institutionId);
  const [out] = await withGroups([batch.toObject()]);
  delete out.students;
  res.json({ success: true, batch: out });
}));

router.delete("/admin/batches/:id", can("batches.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await Batch.deleteOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  await AdminChannel.deleteMany({ batchId: req.params.id });
  await syncInstitutionalRoles(req.admin.institutionId);
  res.json({ success: true });
}));

/* ---------------- Detail pages: student & teacher ---------------- */

const pct = (s) => (s.maxScore > 0 ? Math.round((s.totalScore / s.maxScore) * 100) : null);
const mean = (a) => (a.length ? Math.round(a.reduce((n, x) => n + x, 0) / a.length) : null);

router.get("/admin/students/:email/detail", can("students.view"), wrap(async (req, res) => {
  const email = String(req.params.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return fail(res, 400, "Bad email");
  if (!(await canSeeStudent(req, email))) return fail(res, 404, "Student not found in your institution");

  const iid = req.admin.institutionId;
  const teacherIds = institutionTeacherIds(req);
  const teacherName = new Map(req.admin.institution.teachers.map((t) => [t.userId, t.name || t.email]));

  const [user, dir, instGroups, depts, classrooms] = await Promise.all([
    User.findOne({ email }).select("name email profilePicture role createdAt").lean(),
    InstitutionStudent.findOne({ ...tenant(req), email }).lean(),
    StudentGroup.find({ ownerId: instOwner(iid), kind: "group", "members.email": email }).select("name members departmentId year").lean(),
    Department.find({ institutionId: iid }).select("name code").lean(),
    StudentGroup.find(instClassroomsQuery(req, teacherIds, { "members.email": email })).select("name ownerId batchId archived members").lean(),
  ]);
  const deptNameById = new Map(depts.map((d) => [String(d._id), d.name]));
  const studentDeptId = dir?.departmentId || instGroups.find((g) => g.departmentId)?.departmentId || null;
  const studentYear = dir?.year || instGroups.find((g) => g.year)?.year || null;
  const gIds = instGroups.map((g) => String(g._id));
  const batches = await Batch.find({ ...batchFilter(req), groupIds: { $in: gIds } }).select("name code advisorId groupIds").lean();
  const classIds = classrooms.map((c) => String(c._id));
  const studentId = user ? String(user._id) : null;

  const [vivas, homework] = await Promise.all([
    VivaAssignment.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds }, $or: [{ studentEmails: email }, { groupIds: { $in: classIds } }] })
      .select("title ownerId fileId sectionTitle difficulty dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
    Homework.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds }, studentEmails: email }).select("title ownerId maxMarks dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  const teacherFiles = await UserFile.find({ workspaceId: String(req.admin.institutionId), userId: { $in: teacherIds } }).select("_id fileName").lean();
  const fileName = new Map(teacherFiles.map((f) => [String(f._id), f.fileName]));
  const [sessions, subs] = await Promise.all([
    EvaluationSession.find({
      fileId: { $in: [...fileName.keys()] },
      $or: [{ userEmail: email }, ...(studentId ? [{ userId: studentId }] : [])],
    }).select("assignmentId fileId status totalScore maxScore completedAt createdAt questions.topicTitle questions.score report.weakTopics").sort({ createdAt: -1 }).limit(500).lean(),
    HomeworkSubmission.find({ homeworkId: { $in: homework.map((h) => String(h._id)) }, email }).select("homeworkId submittedAt marks").lean(),
  ]);

  const completed = sessions.filter((s) => s.status === "completed" && s.maxScore > 0);
  const byAssignment = new Map();
  sessions.forEach((s) => { if (s.assignmentId && !byAssignment.has(s.assignmentId)) byAssignment.set(s.assignmentId, s); });

  const topicMap = {};
  completed.forEach((s) => (s.questions || []).forEach((q) => {
    if (q.score == null || !q.topicTitle) return;
    (topicMap[q.topicTitle] ||= []).push(q.score * 10);
  }));
  const topics = Object.entries(topicMap).map(([topic, v]) => ({ topic, score: mean(v), attempts: v.length })).sort((a, b) => a.score - b.score);

  const subBy = new Map(subs.map((x) => [x.homeworkId, x]));
  const now = Date.now();
  const hw = homework.map((h) => {
    const sub = subBy.get(String(h._id));
    const status = sub ? (sub.marks != null ? "graded" : "submitted") : h.dueAt && +new Date(h.dueAt) < now ? "missing" : "pending";
    return { _id: h._id, title: h.title, teacher: teacherName.get(h.ownerId) || "", dueAt: h.dueAt, maxMarks: h.maxMarks, status, marks: sub?.marks ?? null, submittedAt: sub?.submittedAt || null };
  });

  res.json({
    success: true,
    student: {
      email, name: user?.name || dir?.name || instGroups[0]?.members.find((m) => m.email === email)?.name || "",
      profilePicture: user?.profilePicture || null, hasAccount: !!user, accountSince: user?.createdAt || null,
      rollNo: dir?.rollNo || "", status: dir?.status || (user ? "active" : "invited"), inDirectory: !!dir,
      departmentId: studentDeptId,
      departmentName: (studentDeptId && deptNameById.get(String(studentDeptId))) || null,
      year: studentYear,
      invitedAt: dir?.invitedAt || null, joinedAt: dir?.joinedAt || null, source: dir?.source || null,
    },
    stats: {
      vivasAssigned: vivas.length, vivasCompleted: completed.length, vivaAvg: mean(completed.map(pct)),
      homeworkAssigned: hw.length, homeworkSubmitted: hw.filter((h) => h.status === "submitted" || h.status === "graded").length,
      homeworkMissing: hw.filter((h) => h.status === "missing").length,
      lastActive: sessions[0]?.createdAt || subs.map((x) => x.submittedAt).sort().pop() || null,
    },
    groups: instGroups.map((g) => ({ _id: g._id, name: g.name, members: g.members.length })),
    batches: batches.map((b) => ({ _id: b._id, name: b.name, code: b.code, advisor: teacherName.get(b.advisorId) || null })),
    classrooms: classrooms.map((c) => ({ _id: c._id, name: c.name, batchId: c.batchId ? String(c.batchId) : null, teacherId: c.ownerId ? String(c.ownerId) : null, teacher: teacherName.get(c.ownerId) || "", archived: !!c.archived, members: c.members.length })),
    vivas: vivas.map((v) => {
      const s = byAssignment.get(String(v._id));
      return {
        _id: v._id, title: v.title, doc: fileName.get(v.fileId) || "", section: v.sectionTitle, difficulty: v.difficulty, teacher: teacherName.get(v.ownerId) || "",
        dueAt: v.dueAt, status: s ? s.status : v.dueAt && +new Date(v.dueAt) < now ? "missed" : "not_started", score: s && s.status === "completed" ? pct(s) : null,
        completedAt: s?.completedAt || null,
      };
    }),
    practice: completed.filter((s) => !s.assignmentId).slice(0, 20).map((s) => ({ _id: s._id, doc: fileName.get(s.fileId) || "Viva", score: pct(s), completedAt: s.completedAt })),
    homework: hw,
    topics: { weakest: topics.slice(0, 6), strongest: [...topics].reverse().slice(0, 6) },
  });
}));

router.get("/admin/teachers/:userId/detail", can("teachers.view"), wrap(async (req, res) => {
  const uid = String(req.params.userId);
  if (!(await canSeeTeacher(req, uid))) return fail(res, 404, "Teacher not found in your institution");
  const member = req.admin.institution.teachers.find((t) => t.userId === uid);

  const [user, batches, groupsAll, files, vivas, homework, depts] = await Promise.all([
    User.findById(uid).select("name email profilePicture createdAt").lean(),
    Batch.find({ ...batchFilter(req), $or: [{ teacherIds: uid }, { advisorId: uid }] }).select("name code year advisorId groupIds").lean(),
    StudentGroup.find(instClassroomsQuery(req, uid)).select("name kind archived batchId members linkedGroups createdAt updatedAt").lean(),
    UserFile.find({ workspaceId: String(req.admin.institutionId), userId: uid }).select("fileName uploadedAt").lean(),
    VivaAssignment.find({ workspaceId: String(req.admin.institutionId), ownerId: uid }).select("title fileId sectionTitle difficulty studentEmails groupIds dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
    Homework.find({ workspaceId: String(req.admin.institutionId), ownerId: uid }).select("title studentEmails maxMarks dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
    Department.find({ institutionId: req.admin.institutionId }).select("name code").lean(),
  ]);
  const deptNameById = new Map(depts.map((d) => [String(d._id), d.name]));
  await seedTeacherRoles(req.admin.institutionId);
  const role = member.roleId
    ? await AdminRole.findById(member.roleId).select("name permissions").lean()
    : await AdminRole.findOne({ ...tenant(req), scope: "teacher", key: "teacher" }).select("name permissions").lean();

  const classrooms = groupsAll.filter((g) => g.kind !== "group" && !g.archived && Boolean(g.batchId));
  const groups = groupsAll.filter((g) => g.kind === "group");
  const fileName = new Map(files.map((f) => [String(f._id), f.fileName]));

  // students under this teacher = members of their classrooms
  const students = new Map();
  classrooms.filter((c) => !c.archived).forEach((c) => c.members.forEach((m) => {
    const cur = students.get(m.email) || { email: m.email, name: m.name, classes: [], joined: !!m.joinedAt };
    cur.classes.push(c.name);
    students.set(m.email, cur);
  }));

  const [sessions, subs, batchGroups] = await Promise.all([
    EvaluationSession.find({ assignmentId: { $in: vivas.map((v) => String(v._id)) } }).select("assignmentId status totalScore maxScore").lean(),
    HomeworkSubmission.find({ homeworkId: { $in: homework.map((h) => String(h._id)) } }).select("homeworkId marks").lean(),
    StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("members").lean(),
  ]);
  const groupSize = new Map(batchGroups.map((g) => [String(g._id), g.members.map((m) => m.email)]));
  const teacherName = new Map(req.admin.institution.teachers.map((t) => [t.userId, t.name || t.email]));

  const vivaRows = vivas.map((v) => {
    const ss = sessions.filter((s) => s.assignmentId === String(v._id));
    const done = ss.filter((s) => s.status === "completed" && s.maxScore > 0);
    return {
      _id: v._id, title: v.title, doc: fileName.get(v.fileId) || "", section: v.sectionTitle, difficulty: v.difficulty, dueAt: v.dueAt, createdAt: v.createdAt,
      assigned: v.studentEmails?.length || 0, completed: done.length, avg: mean(done.map(pct)),
    };
  });
  const hwRows = homework.map((h) => {
    const ss = subs.filter((s) => s.homeworkId === String(h._id));
    return { _id: h._id, title: h.title, dueAt: h.dueAt, createdAt: h.createdAt, maxMarks: h.maxMarks, assigned: h.studentEmails?.length || 0, submitted: ss.length, graded: ss.filter((s) => s.marks != null).length };
  });
  const allDone = sessions.filter((s) => s.status === "completed" && s.maxScore > 0);

  res.json({
    success: true,
    teacher: {
      userId: uid, name: user?.name || member.name, email: member.email, profilePicture: user?.profilePicture || null,
      departmentId: member.departmentId || null,
      departmentName: (member.departmentId && deptNameById.get(String(member.departmentId))) || null,
      joinedAt: member.joinedAt, role: role ? { name: role.name, permissions: role.permissions } : null,
    },
    stats: {
      batches: batches.length, classrooms: classrooms.filter((c) => !c.archived).length, groups: groups.length, students: students.size,
      docs: files.length, vivas: vivas.length, vivaCompletions: allDone.length, vivaAvg: mean(allDone.map(pct)),
      homework: homework.length, toGrade: subs.filter((s) => s.marks == null).length,
    },
    batches: batches.map((b) => {
      const emails = new Set(b.groupIds.flatMap((id) => groupSize.get(id) || []));
      return { _id: b._id, name: b.name, code: b.code, year: b.year, isAdvisor: b.advisorId === uid, advisor: teacherName.get(b.advisorId) || null, groups: b.groupIds.length, students: emails.size };
    }),
    classrooms: classrooms.map((c) => ({ _id: c._id, name: c.name, batchId: c.batchId ? String(c.batchId) : null, archived: !!c.archived, members: c.members.length, joined: c.members.filter((m) => m.joinedAt).length, linkedGroups: (c.linkedGroups || []).length, assignedAt: c.createdAt || c.updatedAt || null, updatedAt: c.updatedAt })),
    groups: groups.map((g) => ({ _id: g._id, name: g.name, members: g.members.length, linkedTo: classrooms.filter((c) => (c.linkedGroups || []).includes(String(g._id))).map((c) => c.name) })),
    students: [...students.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)),
    vivas: vivaRows,
    homework: hwRows,
    docs: files.map((f) => ({ _id: f._id, name: f.fileName, uploadedAt: f.uploadedAt })).slice(0, 50),
  });
}));

// body: { batchIds: string[], advisorOf?: string[] } â€” set exactly which batches this teacher is on
router.put("/admin/teachers/:userId/batches", can("batches.manage"), wrap(async (req, res) => {
  const uid = String(req.params.userId);
  if (!(await canSeeTeacher(req, uid))) return fail(res, 404, "Teacher not found in your institution");
  const want = new Set((req.body?.batchIds || []).filter(isId).map(String));
  const all = await Batch.find(tenant(req)).select("teacherIds advisorId");
  await Promise.all(all.map((b) => {
    const on = b.teacherIds.includes(uid);
    const id = String(b._id);
    if (want.has(id) && !on) b.teacherIds.push(uid);
    else if (!want.has(id) && on) {
      b.teacherIds = b.teacherIds.filter((t) => t !== uid);
      if (b.advisorId === uid) b.advisorId = null; // can't advise a batch you're not on
    } else return null;
    return b.save();
  }));
  await syncAssignedClassrooms(req.admin.institutionId, uid);
  res.json({ success: true });
}));

/* ---------------- Teacher roles (assignment) ---------------- */

router.patch("/admin/teachers/:userId/role", can("teachers.manage"), wrap(async (req, res) => {
  const { roleId } = req.body || {};
  if (roleId && !(isId(roleId) && (await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId, scope: "teacher" }))))
    return fail(res, 400, "Unknown teacher role");
  const r = await Institution.updateOne(
    { _id: req.admin.institutionId, "teachers.userId": req.params.userId },
    { $set: { "teachers.$.roleId": roleId || null } }
  );
  if (!r.matchedCount) return fail(res, 404, "Teacher not found");
  invalidateTeacherPolicy(req.params.userId);
  res.json({ success: true });
}));

/* ---------------- Invitations ---------------- */

// Re-send = refresh invitedAt (email delivery is wired with SES later)
router.post("/admin/students/resend", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const emails = (req.body?.emails || []).map((e) => String(e).toLowerCase());
  const r = await InstitutionStudent.updateMany(
    { institutionId: req.admin.institutionId, email: { $in: emails }, status: "invited" },
    { $set: { invitedAt: new Date() } }
  );
  res.json({ success: true, resent: r.modifiedCount });
}));

/* ---------------- Join requests ---------------- */

const newJoinCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

router.get("/admin/join-code", can("teachers.manage"), wrap(async (req, res) => {
  let s = await InstitutionSettings.findOne({ institutionId: req.admin.institutionId }).select("joinCode").lean();
  if (!s?.joinCode) {
    s = await InstitutionSettings.findOneAndUpdate({ institutionId: req.admin.institutionId }, { joinCode: newJoinCode() }, { returnDocument: "after", upsert: true }).lean();
  }
  res.json({ success: true, joinCode: s.joinCode });
}));

router.post("/admin/join-code/regenerate", can("teachers.manage"), wrap(async (req, res) => {
  const s = await InstitutionSettings.findOneAndUpdate({ institutionId: req.admin.institutionId }, { joinCode: newJoinCode() }, { returnDocument: "after", upsert: true }).lean();
  res.json({ success: true, joinCode: s.joinCode });
}));

router.get("/admin/join-requests", can("teachers.manage"), wrap(async (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const [requests, counts] = await Promise.all([
    JoinRequest.find({ kind: { $ne: "teacher" }, institutionId: req.admin.institutionId, status, ...(["student", "teacher"].includes(req.query.role) ? { role: req.query.role } : {}) }).sort({ createdAt: -1 }).limit(500).lean(),
    JoinRequest.aggregate([{ $match: { kind: { $ne: "teacher" }, institutionId: req.admin.institutionId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  res.json({ success: true, requests, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
}));

// body: { ids: string[], decision: "approve" | "reject", groupId? }
router.post("/admin/join-requests/decide", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const { ids = [], decision, groupId } = req.body || {};
  if (!["approve", "reject"].includes(decision)) return fail(res, 400, "Bad decision");
  const all = await JoinRequest.find({ _id: { $in: ids.filter(isId) }, kind: { $ne: "teacher" }, institutionId: req.admin.institutionId, status: "pending" });
  if (!all.length) return fail(res, 404, "No pending requests");
  const now = new Date();
  const teacherReqs = all.filter((r) => r.role === "teacher");
  const reqs = all.filter((r) => r.role !== "teacher");
  if (decision === "approve" && teacherReqs.length) {
    if (!req.admin.perms.has("teachers.manage")) return fail(res, 403, "Your role can't add teachers");
    for (const r of teacherReqs) {
      const u = await User.findOne({ _id: r.userId, role: "teacher" }).lean();
      if (!u) { r.status = "rejected"; r.decidedAt = now; r.decidedBy = String(req.dbUser._id); await r.save(); continue; }
      // first institution becomes the default; teachers can belong to several (workspaces)
      if (!u.institutionId) await User.updateOne({ _id: u._id }, { institutionId: req.admin.institutionId });
      await Institution.updateOne(
        { _id: req.admin.institutionId, "teachers.userId": { $ne: String(u._id) } },
        { $push: { teachers: { userId: String(u._id), name: u.name, email: u.email, joinedAt: now } } }
      );
      invalidateUserCache(String(u._id));
      invalidateTeacherPolicy(String(u._id));
      invalidateWorkspaceCache(String(u._id));
    }
  }
  if (decision === "approve" && reqs.length) {
    const iid = req.admin.institutionId;
    await InstitutionStudent.bulkWrite(reqs.map((r) => ({
      updateOne: {
        filter: { institutionId: iid, email: r.email },
        update: { $setOnInsert: { institutionId: iid, email: r.email, name: r.name, source: "join_request", addedBy: String(req.dbUser._id) }, $set: { status: "active", joinedAt: now } },
        upsert: true,
      },
    })));
    if (groupId && isId(groupId)) {
      const g = await StudentGroup.findOne({ _id: groupId, ownerId: instOwner(iid), kind: "group" });
      if (g) {
        const have = new Set(g.members.map((m) => m.email));
        reqs.forEach((r) => !have.has(r.email) && g.members.push({ name: r.name, email: r.email, joinedAt: now }));
        await g.save();
      }
    }
  }
  await JoinRequest.updateMany({ _id: { $in: all.map((r) => r._id) }, status: "pending" }, {
    status: decision === "approve" ? "approved" : "rejected", decidedBy: String(req.dbUser._id), decidedAt: now,
  });
  res.json({ success: true, count: all.length });
}));

/* ---------------- Batch performance (viva results) ---------------- */

async function batchEmails(req, id) {
  const batch = await Batch.findOne({ ...batchScope(req), _id: id }).select("name groupIds subjects").lean();
  if (!batch) return null;
  const groups = await StudentGroup.find({ _id: { $in: batch.groupIds } }).select("members").lean();
  const people = new Map();
  groups.forEach((g) => g.members.forEach((m) => !people.has(m.email) && people.set(m.email, m.name)));
  return { batch, people };
}

// Viva results for a batch's students (shared by admin and teacher views)
async function batchPerformance(info) {
  const emails = [...info.people.keys()];
  const sessions = await EvaluationSession.find({ userEmail: { $in: emails }, status: "completed", maxScore: { $gt: 0 } })
    .select("userEmail totalScore maxScore completedAt fileId report.weakTopics").sort({ completedAt: -1 }).limit(5000).lean();
  const files = await UserFile.find({ _id: { $in: [...new Set(sessions.map((s) => s.fileId))].filter(isId) } }).select("fileName").lean();
  const fileName = new Map(files.map((f) => [String(f._id), f.fileName]));

  const per = new Map(emails.map((e) => [e, { email: e, name: info.people.get(e) || "", vivas: 0, sum: 0, best: null, last: null, lastAt: null, weak: {} }]));
  for (const s of sessions) {
    const p = per.get(s.userEmail);
    if (!p) continue;
    const pct = Math.round((s.totalScore / s.maxScore) * 100);
    p.vivas++; p.sum += pct; p.best = Math.max(p.best ?? 0, pct);
    if (!p.lastAt) { p.last = pct; p.lastAt = s.completedAt; }
    (s.report?.weakTopics || []).forEach((t) => (p.weak[t] = (p.weak[t] || 0) + 1));
  }
  const students = [...per.values()].map((p) => ({
    email: p.email, name: p.name, vivas: p.vivas, avg: p.vivas ? Math.round(p.sum / p.vivas) : null, best: p.best, last: p.last, lastAt: p.lastAt,
    weakTopics: Object.entries(p.weak).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t),
  })).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));

  const scored = students.filter((s) => s.avg !== null);
  const bands = { "85â€“100": 0, "70â€“84": 0, "50â€“69": 0, "Below 50": 0 };
  scored.forEach((s) => (s.avg >= 85 ? bands["85â€“100"]++ : s.avg >= 70 ? bands["70â€“84"]++ : s.avg >= 50 ? bands["50â€“69"]++ : bands["Below 50"]++));
  return {
    summary: {
      students: emails.length,
      attempted: scored.length,
      vivas: sessions.length,
      avg: scored.length ? Math.round(scored.reduce((n, s) => n + s.avg, 0) / scored.length) : null,
      bands,
    },
    students,
    recent: sessions.slice(0, 15).map((s) => ({
      _id: s._id, email: s.userEmail, name: info.people.get(s.userEmail) || "", doc: fileName.get(String(s.fileId)) || "Viva",
      pct: Math.round((s.totalScore / s.maxScore) * 100), completedAt: s.completedAt,
    })),
  };
}

// Per-subject results for a class (viva sessions mapped to the subject whose doc they used)
async function subjectBreakdown(batch, people, withSessions = false) {
  const subjects = batch.subjects || [];
  const emails = [...people.keys()];
  const sessions = emails.length ? await EvaluationSession.find({ userEmail: { $in: emails }, status: "completed", maxScore: { $gt: 0 } })
    .select("userEmail totalScore maxScore completedAt fileId report.weakTopics").sort({ completedAt: -1 }).limit(5000).lean() : [];
  const fileIds = [...new Set(sessions.map((x) => String(x.fileId)))].filter(isId);
  const [subOf, files, tUsers] = await Promise.all([
    subjectOfFiles(batch, fileIds),
    withSessions ? UserFile.find({ _id: { $in: fileIds } }).select("fileName").lean() : [],
    User.find({ _id: { $in: subjects.map((x) => x.teacherId).filter(isId) } }).select("name email").lean(),
  ]);
  const tName = new Map(tUsers.map((u) => [String(u._id), u.name || u.email]));
  const fName = new Map(files.map((f) => [String(f._id), f.fileName]));
  const agg = new Map(subjects.map((x) => [String(x._id), { sum: 0, n: 0, students: new Set(), weak: {} }]));
  const perStudent = new Map();
  const cell = new Map(); // email|sid â†’ {sum,n}
  for (const x of sessions) {
    const sid = subOf.get(String(x.fileId));
    if (!sid || !agg.has(sid)) continue;
    const pct = Math.round((x.totalScore / x.maxScore) * 100);
    const a = agg.get(sid); a.sum += pct; a.n++; a.students.add(x.userEmail);
    (x.report?.weakTopics || []).forEach((t) => (a.weak[t] = (a.weak[t] || 0) + 1));
    const k = `${x.userEmail}|${sid}`; const c = cell.get(k) || { sum: 0, n: 0 }; c.sum += pct; c.n++; cell.set(k, c);
  }
  for (const [k, c] of cell) {
    const [e, sid] = k.split("|");
    perStudent.set(e, { ...(perStudent.get(e) || {}), [sid]: Math.round(c.sum / c.n) });
  }
  return {
    perStudent,
    subjects: subjects.map((x) => {
      const a = agg.get(String(x._id));
      return {
        _id: String(x._id), subject: x.subject, subjectCode: x.subjectCode || "", teacher: tName.get(x.teacherId) || "", teacherId: x.teacherId,
        credits: x.credits ?? null, hoursPerWeek: x.hoursPerWeek ?? null, startDate: x.startDate || null, endDate: x.endDate || null,
        vivas: a.n, attempted: a.students.size, avg: a.n ? Math.round(a.sum / a.n) : null,
        weakTopics: Object.entries(a.weak).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([t]) => t),
      };
    }),
    sessions: withSessions ? sessions.map((x) => ({
      _id: x._id, subjectId: subOf.get(String(x.fileId)) || null, doc: fName.get(String(x.fileId)) || "Viva",
      pct: Math.round((x.totalScore / x.maxScore) * 100), completedAt: x.completedAt, weakTopics: x.report?.weakTopics || [],
    })) : [],
  };
}

router.get("/admin/batches/:id/performance", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const info = await batchEmails(req, req.params.id);
  if (!info) return fail(res, 404, "Batch not found");
  const [perf, bySub] = await Promise.all([batchPerformance(info), subjectBreakdown(info.batch, info.people)]);
  res.json({ success: true, ...perf, subjects: bySub.subjects });
}));

/* ---------------- Batch stream (announcements only) ---------------- */

async function streamBatch(req, res) {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id"), null;
  const b = await Batch.findOne({ ...batchScope(req), _id: req.params.id }).select("_id advisorId").lean();
  if (!b) return fail(res, 404, "Batch not found"), null;
  return b;
}
// Admins with batches.manage, or the batch's advisor, can post
const canPost = (req, b) => req.admin.perms.has("batches.manage") || b.advisorId === String(req.dbUser._id);

router.get("/admin/batches/:id/announcements", can("batches.view"), wrap(async (req, res) => {
  const b = await streamBatch(req, res);
  if (!b) return;
  const items = await BatchAnnouncement.find({ batchId: b._id }).sort({ pinned: -1, createdAt: -1 }).limit(100).lean();
  res.json({ success: true, announcements: items, canPost: canPost(req, b) });
}));

router.post("/admin/batches/:id/announcements", can("batches.view"), wrap(async (req, res) => {
  const b = await streamBatch(req, res);
  if (!b) return;
  if (!canPost(req, b)) return fail(res, 403, "Only admins and the batch advisor can post");
  const text = String(req.body?.text || "").trim();
  if (!text) return fail(res, 400, "Write something first");
  const a = await BatchAnnouncement.create({
    institutionId: req.admin.institutionId, batchId: b._id, authorId: String(req.dbUser._id), authorName: req.dbUser.name,
    title: String(req.body?.title || "").trim().slice(0, 200), text: text.slice(0, 5000), pinned: !!req.body?.pinned,
  });
  res.status(201).json({ success: true, announcement: a });
}));

router.patch("/admin/batches/:id/announcements/:aid", can("batches.view"), wrap(async (req, res) => {
  const b = await streamBatch(req, res);
  if (!b) return;
  if (!canPost(req, b) || !isId(req.params.aid)) return fail(res, 403, "Not allowed");
  const set = {};
  if ("pinned" in (req.body || {})) set.pinned = !!req.body.pinned;
  if (req.body?.text) set.text = String(req.body.text).slice(0, 5000);
  if ("title" in (req.body || {})) set.title = String(req.body.title || "").slice(0, 200);
  const a = await BatchAnnouncement.findOneAndUpdate({ _id: req.params.aid, batchId: b._id }, { $set: set }, { returnDocument: "after" }).lean();
  res.json({ success: true, announcement: a });
}));

router.delete("/admin/batches/:id/announcements/:aid", can("batches.view"), wrap(async (req, res) => {
  const b = await streamBatch(req, res);
  if (!b) return;
  if (!canPost(req, b) || !isId(req.params.aid)) return fail(res, 403, "Not allowed");
  await BatchAnnouncement.deleteOne({ _id: req.params.aid, batchId: b._id });
  res.json({ success: true });
}));

/* ---------------- Roles & admin access (RBAC) ---------------- */

const scopeOf = (req) => (req.query.scope === "teacher" || req.body?.scope === "teacher" ? "teacher" : "admin");
const scopeQ = (scope) => (scope === "teacher" ? "teacher" : { $ne: "teacher" });

async function syncInstitutionalRoles(institutionId) {
  await ensureSeed(institutionId);
  const [inst, depts, batches, roles] = await Promise.all([
    Institution.findById(institutionId).select("teachers admins").lean(),
    Department.find({ institutionId }).select("hodId").lean(),
    Batch.find({ institutionId, archived: false, advisorId: { $ne: null } }).select("advisorId").lean(),
    AdminRole.find({ institutionId, scope: { $ne: "teacher" } }).select("_id key").lean(),
  ]);
  if (!inst) return;
  const hodSet = new Set(depts.map((d) => String(d.hodId || "")).filter(Boolean));
  const faSet = new Set(batches.map((b) => String(b.advisorId || "")).filter(Boolean));
  const rByKey = Object.fromEntries(roles.map((r) => [r.key, r]));
  const hodRole = rByKey.hod;
  const faRole = rByKey.faculty_advisor;

  const hodRoleId = hodRole ? String(hodRole._id) : null;
  const faRoleId = faRole ? String(faRole._id) : null;
  const autoRoleIds = new Set([hodRoleId, faRoleId].filter(Boolean));
  const adminOwners = new Set((inst.admins || []).map(String));
  const existingMembers = await AdminMember.find({ institutionId }).lean();
  const memberByEmail = new Map(existingMembers.map((m) => [m.email.toLowerCase(), m]));
  const teacherByEmail = new Map((inst.teachers || []).filter((t) => t.email).map((t) => [t.email.toLowerCase(), String(t.userId)]));
  const mOps = [];
  for (const t of inst.teachers || []) {
    const uid = String(t.userId);
    if (adminOwners.has(uid) || !t.email) continue;
    const email = t.email.toLowerCase();
    const cur = memberByEmail.get(email);
    const curRoleId = cur ? String(cur.roleId) : null;
    if (hodSet.has(uid) && hodRole) {
      if (!cur) {
        mOps.push(AdminMember.create({ institutionId, email, userId: uid, roleId: hodRole._id }).catch(() => {}));
      } else if (curRoleId === faRoleId) {
        mOps.push(AdminMember.updateOne({ _id: cur._id }, { $set: { roleId: hodRole._id, userId: uid } }));
      }
    } else if (faSet.has(uid) && faRole) {
      if (!cur) {
        mOps.push(AdminMember.create({ institutionId, email, userId: uid, roleId: faRole._id }).catch(() => {}));
      } else if (curRoleId === hodRoleId) {
        mOps.push(AdminMember.updateOne({ _id: cur._id }, { $set: { roleId: faRole._id, userId: uid } }));
      }
    } else if (cur && autoRoleIds.has(curRoleId)) {
      mOps.push(AdminMember.deleteOne({ _id: cur._id }));
    }
  }
  // Remove any auto-synced HOD / FA member whose teacher record was removed
  for (const m of existingMembers) {
    if (autoRoleIds.has(String(m.roleId)) && !teacherByEmail.has(m.email.toLowerCase())) {
      mOps.push(AdminMember.deleteOne({ _id: m._id }));
    }
  }
  if (mOps.length) await Promise.all(mOps);
}

router.get("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const scope = scopeOf(req);
  const iid = req.admin.institutionId;
  await syncInstitutionalRoles(iid);
  const roles = await AdminRole.find({ institutionId: iid, scope: scopeQ(scope) }).sort({ system: -1, name: 1 }).lean();
  let byRole = {};
  if (scope === "teacher") {
    const inst = await Institution.findById(iid).select("teachers").lean();
    const def = roles.find((r) => r.key === "teacher");
    (inst?.teachers || []).forEach((t) => { const k = t.roleId || (def ? String(def._id) : ""); byRole[k] = (byRole[k] || 0) + 1; });
  } else {
    const counts = await AdminMember.aggregate([{ $match: { institutionId: iid } }, { $group: { _id: "$roleId", n: { $sum: 1 } } }]);
    byRole = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  }
  res.json({
    success: true,
    roles: roles.map((r) => ({ ...r, members: byRole[String(r._id)] || 0 })),
    permissions: scope === "teacher" ? TEACHER_PERMISSIONS : PERMISSIONS,
  });
}));

const cleanPerms = (p = [], scope = "admin") => [...new Set(p)].filter((x) => (scope === "teacher" ? TEACHER_PERMISSIONS : PERMISSIONS).includes(x));

router.post("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const { name, description = "", permissions = [] } = req.body || {};
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const key = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
  const scope = scopeOf(req);
  const role = await AdminRole.create({ institutionId: req.admin.institutionId, key, name, description, scope, permissions: cleanPerms(permissions, scope) });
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
  if (permissions !== undefined) role.permissions = cleanPerms(permissions, role.scope);
  await role.save();
  if (role.scope === "teacher") invalidateTeacherPolicy();
  res.json({ success: true, role });
}));

router.delete("/admin/roles/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const role = await AdminRole.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!role) return fail(res, 404, "Role not found");
  if (role.system) return fail(res, 400, "Built-in roles can't be deleted");
  if (await AdminMember.exists({ roleId: role._id })) return fail(res, 400, "Move members off this role first");
  if (role.scope === "teacher") {
    await Institution.updateOne({ _id: req.admin.institutionId }, { $set: { "teachers.$[t].roleId": null } }, { arrayFilters: [{ "t.roleId": String(role._id) }] });
    invalidateTeacherPolicy();
  }
  await role.deleteOne();
  res.json({ success: true });
}));

router.get("/admin/members", can("roles.manage"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  await syncInstitutionalRoles(iid);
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
  if (!isId(roleId) || !(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId, scope: { $ne: "teacher" } })))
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
  if (!(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId, scope: { $ne: "teacher" } }))) return fail(res, 400, "Unknown role");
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
    const keys = new Set();
    update = {
      templates: body.templates.filter((t) => t?.key && !keys.has(String(t.key)) && keys.add(String(t.key))).map((t) => ({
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
    { institutionId: req.admin.institutionId }, { $set: update }, { returnDocument: "after", upsert: true }
  ).lean();
  res.json({ success: true, [section]: s[section] });
}));

/* ---------------- Usage (institution-wide, by batch and by teacher) ---------------- */

router.get("/admin/usage", can("dashboard.view"), wrap(async (req, res) => {
  const { days, from, to } = rangeFrom(req.query.days);
  const inst = req.admin.institution;
  const batches = await Batch.find({ ...batchFilter(req), archived: false }).select("name code advisorId teacherIds groupIds").lean();
  const teacherIds = req.admin.isAdvisorOnly ? [...new Set(batches.flatMap((b) => b.teacherIds))] : inst.teachers.map((t) => t.userId);
  const [groups, classrooms] = await Promise.all([
    StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("members").lean(),
    StudentGroup.find(instClassroomsQuery(req, teacherIds)).select("ownerId members").lean(),
  ]);
  const gm = new Map(groups.map((g) => [String(g._id), g.members.map((m) => m.email)]));
  const tName = new Map(inst.teachers.map((t) => [t.userId, t.name || t.email]));

  const units = [
    ...batches.map((b) => ({
      id: String(b._id), name: b.name, kind: "batch", meta: tName.get(b.advisorId) || null,
      emails: [...new Set(b.groupIds.flatMap((id) => gm.get(id) || []))],
    })),
    ...teacherIds.map((id) => ({
      id, name: tName.get(id) || "Teacher", kind: "teacher", teacherIds: [id],
      emails: [...new Set(classrooms.filter((c) => c.ownerId === id).flatMap((c) => c.members.map((m) => m.email)))],
    })),
  ];
  const usage = await computeUsage({ units, from, to, days, teacherIds, workspaceId: String(req.admin.institutionId) });
  const aiQuestions = await AdminAiChat.aggregate([
    { $match: { institutionId: req.admin.institutionId } },
    { $unwind: "$messages" },
    { $match: { "messages.role": "user", "messages.at": { $gte: from, $lte: to } } },
    { $count: "n" },
  ]);
  res.json({ success: true, ...usage, aiQuestions: aiQuestions[0]?.n || 0 });
}));

router.get("/admin/batches/:id/usage", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ _id: req.params.id, ...batchFilter(req) }).select("name advisorId teacherIds groupIds subjects").lean();
  if (!batch) return fail(res, 404, "Class not found");
  const { days, from, to } = rangeFrom(req.query.days);
  const inst = req.admin.institution;
  const teacherIds = [...new Set([...(batch.teacherIds || []), ...(batch.advisorId ? [batch.advisorId] : []), ...(batch.subjects || []).map((s) => s.teacherId).filter(Boolean)])];
  const [groups, classrooms] = await Promise.all([
    StudentGroup.find({ _id: { $in: batch.groupIds || [] } }).select("name members").lean(),
    teacherIds.length ? StudentGroup.find(instClassroomsQuery(req, teacherIds, { batchId: String(batch._id) })).select("ownerId members").lean() : [],
  ]);
  const tName = new Map(inst.teachers.map((t) => [t.userId, t.name || t.email]));
  const classEmails = [...new Set(groups.flatMap((g) => (g.members || []).map((m) => m.email)))];
  const units = [
    ...groups.map((g) => ({
      id: String(g._id), name: g.name, kind: "group",
      emails: (g.members || []).map((m) => m.email),
    })),
    ...teacherIds.map((id) => ({
      id, name: tName.get(id) || "Teacher", kind: "teacher", teacherIds: [id],
      emails: classrooms.some((c) => c.ownerId === id)
        ? [...new Set(classrooms.filter((c) => c.ownerId === id).flatMap((c) => (c.members || []).map((m) => m.email)))]
        : classEmails,
    })),
  ];
  const usage = await computeUsage({ units, from, to, days, teacherIds, workspaceId: String(req.admin.institutionId) });
  res.json({ success: true, ...usage });
}));

router.get("/admin/departments/:id/usage", can("departments.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const did = String(req.params.id);
  if (req.admin.isHodOnly && !(req.admin.hodDeptIds || []).includes(did)) {
    return fail(res, 403, "You can only view your own department");
  }
  const iid = req.admin.institutionId;
  const dept = await Department.findOne({ _id: did, institutionId: iid }).lean();
  if (!dept) return fail(res, 404, "Department not found");
  const { days, from, to } = rangeFrom(req.query.days);
  const inst = req.admin.institution;
  const tName = new Map(inst.teachers.map((t) => [t.userId, t.name || t.email]));

  const deptBatches = await StudentGroup.find({ ownerId: instOwner(iid), kind: "group", departmentId: did }).select("name members").lean();
  const deptBatchIds = deptBatches.map((g) => String(g._id));
  const linkedClasses = await Batch.find({
    institutionId: iid,
    archived: false,
    $or: [
      { departmentId: did },
      ...(deptBatchIds.length ? [{ $or: [{ departmentId: null }, { departmentId: "" }], groupIds: { $in: deptBatchIds } }] : []),
    ],
  }).select("name advisorId teacherIds groupIds subjects").lean();

  const extraGroupIds = [...new Set(linkedClasses.flatMap((c) => (c.groupIds || []).map(String)).filter((gid) => !deptBatchIds.includes(gid)))];
  const extraGroups = extraGroupIds.length ? await StudentGroup.find({ _id: { $in: extraGroupIds } }).select("name members").lean() : [];
  const gm = new Map([...deptBatches, ...extraGroups].map((g) => [String(g._id), (g.members || []).map((m) => m.email)]));

  const teacherIds = [...new Set([
    ...inst.teachers.filter((t) => String(t.departmentId || "") === did).map((t) => String(t.userId)),
    ...linkedClasses.flatMap((c) => [c.advisorId, ...(c.teacherIds || []), ...(c.subjects || []).map((s) => s.teacherId)].filter(Boolean).map(String)),
  ])];
  const classrooms = teacherIds.length
    ? await StudentGroup.find(instClassroomsQuery(req, teacherIds)).select("ownerId members batchId").lean()
    : [];

  const units = [
    ...linkedClasses.map((c) => ({
      id: String(c._id), name: c.name, kind: "batch", meta: tName.get(c.advisorId) || null,
      emails: [...new Set((c.groupIds || []).flatMap((gid) => gm.get(String(gid)) || []))],
    })),
    ...deptBatches.map((g) => ({
      id: String(g._id), name: g.name, kind: "group",
      emails: (g.members || []).map((m) => m.email),
    })),
    ...teacherIds.map((id) => ({
      id, name: tName.get(id) || "Teacher", kind: "teacher", teacherIds: [id],
      emails: [...new Set(classrooms.filter((c) => c.ownerId === id).flatMap((c) => (c.members || []).map((m) => m.email)))],
    })),
  ];
  const usage = await computeUsage({ units, from, to, days, teacherIds, workspaceId: String(iid) });
  res.json({ success: true, ...usage });
}));

/* ---------------- Ask Synexis (admin AI assistant) ---------------- */

const aiCache = new Map(); // userId â†’ { at, text }

// Institution-wide facts the assistant may use, limited by this admin's scope (advisors: their batches only)
async function buildAdminContext(req) {
  const key = String(req.dbUser._id);
  const hit = aiCache.get(key);
  if (hit && hit.at > Date.now() - 60_000) return hit.text;

  const inst = req.admin.institution;
  const iid = req.admin.institutionId;
  const tName = new Map(inst.teachers.map((t) => [t.userId, t.name || t.email]));
  const batches = await Batch.find({ ...batchFilter(req), archived: false }).select("name code year advisorId teacherIds groupIds").lean();
  const groups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) } }).select("name members").lean();
  const gById = new Map(groups.map((g) => [String(g._id), g]));

  const lines = [`# INSTITUTION: ${inst.name}`, `Today: ${new Date().toDateString()}. You are answering ${req.dbUser.name} (${req.admin.role.name}).`];

  // Batches with results
  lines.push(`\n## Batches (${batches.length})`);
  for (const b of batches.slice(0, 25)) {
    const people = new Map();
    b.groupIds.forEach((id) => (gById.get(id)?.members || []).forEach((m) => !people.has(m.email) && people.set(m.email, m.name)));
    const perf = await batchPerformance({ batch: b, people });
    const sorted = perf.students.filter((s) => s.avg != null).sort((a, c) => a.avg - c.avg);
    const weak = {};
    perf.students.forEach((s) => s.weakTopics.forEach((t) => (weak[t] = (weak[t] || 0) + 1)));
    const topWeak = Object.entries(weak).sort((a, c) => c[1] - a[1]).slice(0, 5).map(([t, n]) => `${t} (${n})`);
    const notTried = perf.students.filter((s) => !s.vivas).map((s) => s.name || s.email);
    lines.push(
      `### ${b.name}${b.code ? ` [${b.code}]` : ""}${b.year ? ` Â· ${b.year}` : ""}`,
      `- Advisor: ${tName.get(b.advisorId) || "none"} Â· Teachers: ${b.teacherIds.map((id) => tName.get(id)).filter(Boolean).join(", ") || "none"}`,
      `- Groups: ${b.groupIds.map((id) => gById.get(id)?.name).filter(Boolean).join(", ") || "none"} Â· Students: ${perf.summary.students}`,
      `- Viva average: ${perf.summary.avg ?? "n/a"}% Â· attempted ${perf.summary.attempted}/${perf.summary.students} Â· vivas completed ${perf.summary.vivas}`,
      `- Score bands: ${Object.entries(perf.summary.bands).map(([k, v]) => `${k}%: ${v}`).join(", ")}`,
      `- Lowest: ${sorted.slice(0, 5).map((s) => `${s.name || s.email} ${s.avg}%`).join(", ") || "n/a"}`,
      `- Highest: ${sorted.slice(-5).reverse().map((s) => `${s.name || s.email} ${s.avg}%`).join(", ") || "n/a"}`,
      `- Common weak topics: ${topWeak.join(", ") || "n/a"}`,
      `- Not attempted any viva (${notTried.length}): ${notTried.slice(0, 25).join(", ")}${notTried.length > 25 ? "â€¦" : ""}`
    );
  }

  // Teachers
  const teacherIds = req.admin.isAdvisorOnly ? [...new Set(batches.flatMap((b) => b.teacherIds))] : inst.teachers.map((t) => t.userId);
  const [classrooms, vivas, hws] = await Promise.all([
    StudentGroup.find(instClassroomsQuery(req, teacherIds)).select("ownerId members").lean(),
    VivaAssignment.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds } }).select("ownerId").lean(),
    Homework.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds } }).select("ownerId").lean(),
  ]);
  const sessions = await EvaluationSession.find({ assignmentId: { $in: vivas.map((v) => String(v._id)) }, status: "completed", maxScore: { $gt: 0 } })
    .select("assignmentId totalScore maxScore").lean();
  const vivaOwner = new Map(vivas.map((v) => [String(v._id), v.ownerId]));
  lines.push(`\n## Teachers (${teacherIds.length})`);
  for (const id of teacherIds) {
    const cls = classrooms.filter((c) => c.ownerId === id);
    const studs = new Set(cls.flatMap((c) => c.members.map((m) => m.email)));
    const done = sessions.filter((s) => vivaOwner.get(s.assignmentId) === id);
    const avg = done.length ? Math.round(done.reduce((n, s) => n + (s.totalScore / s.maxScore) * 100, 0) / done.length) : null;
    const inBatches = batches.filter((b) => b.teacherIds.includes(id)).map((b) => b.name + (b.advisorId === id ? " (advisor)" : ""));
    lines.push(`- ${tName.get(id) || id}: batches ${inBatches.join(", ") || "none"} Â· ${cls.length} classrooms Â· ${studs.size} students Â· ${vivas.filter((v) => v.ownerId === id).length} vivas raised (${done.length} completions, avg ${avg ?? "n/a"}%) Â· ${hws.filter((h) => h.ownerId === id).length} assignments`);
  }

  // Enrolment (not for advisors)
  if (!req.admin.isAdvisorOnly) {
    const [total, invited, pendingReq, instGroups] = await Promise.all([
      InstitutionStudent.countDocuments({ institutionId: iid }),
      InstitutionStudent.countDocuments({ institutionId: iid, status: "invited" }),
      JoinRequest.countDocuments({ institutionId: iid, kind: { $ne: "teacher" }, status: "pending" }),
      StudentGroup.find({ ownerId: instOwner(iid), kind: "group" }).select("name members").lean(),
    ]);
    const grouped = new Set(instGroups.flatMap((g) => g.members.map((m) => m.email)));
    const ungrouped = await InstitutionStudent.countDocuments({ institutionId: iid, email: { $nin: [...grouped] } });
    lines.push(
      `\n## Enrolment`,
      `- Students in list: ${total} Â· invited (not signed in): ${invited} Â· not in any group: ${ungrouped} Â· pending join requests: ${pendingReq}`,
      `- Groups: ${instGroups.map((g) => `${g.name} (${g.members.length})`).join(", ") || "none"}`
    );
  }

  const text = lines.join("\n").slice(0, 60_000);
  aiCache.set(key, { at: Date.now(), text });
  return text;
}

const AI_RULES = `
## YOUR RULES
1. You are **Synexis**, the institution's analytics assistant inside the admin panel.
2. Answer only from the INSTITUTION data above: batches, groups, students, teachers, viva results and enrolment. Never invent names, numbers or results; if something isn't in the data, say so.
3. Prefer short answers with clean Markdown tables for comparisons and rankings. Show percentages.
4. When useful, end with one concrete suggestion (e.g. which batch or teacher needs attention).
5. If the data needed isn't there yet (e.g. no batches or no completed vivas), don't just apologise: say so in one line, then share what does exist (counts of students, groups, teachers, batches) and the exact next step in the admin panel (e.g. "Batches â†’ New batch, then assign groups").
6. Politely decline questions unrelated to running the institution.`;

router.get("/admin/ai/chats", can("dashboard.view"), wrap(async (req, res) => {
  const chats = await AdminAiChat.find({ ...tenant(req), userId: String(req.dbUser._id) }).select("title updatedAt").sort({ updatedAt: -1 }).limit(50).lean();
  res.json({ success: true, chats });
}));

router.get("/admin/ai/chats/:id", can("dashboard.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const chat = await AdminAiChat.findOne({ _id: req.params.id, ...tenant(req), userId: String(req.dbUser._id) }).lean();
  if (!chat) return fail(res, 404, "Chat not found");
  res.json({ success: true, chat });
}));

router.patch("/admin/ai/chats/:id", can("dashboard.view"), wrap(async (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 120);
  if (!isId(req.params.id) || !title) return fail(res, 400, "Enter a name");
  const r = await AdminAiChat.updateOne({ _id: req.params.id, ...tenant(req), userId: String(req.dbUser._id) }, { title });
  if (!r.matchedCount) return fail(res, 404, "Chat not found");
  res.json({ success: true, title });
}));

router.delete("/admin/ai/chats/:id", can("dashboard.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await AdminAiChat.deleteOne({ _id: req.params.id, ...tenant(req), userId: String(req.dbUser._id) });
  res.json({ success: true });
}));

// POST /api/admin/ai/chat  body: { chatId?, message } â†’ Server-Sent Events:
//   {type:"chat", chatId, title} Â· {type:"status", text} Â· {type:"text", text} Â· {type:"done"} Â· {type:"error", message}
router.post("/admin/ai/chat", can("dashboard.view"), async (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 4000);
  if (!message) return fail(res, 400, "Ask something first");
  const uid = String(req.dbUser._id);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);

  try {
    let chat = isId(req.body?.chatId) ? await AdminAiChat.findOne({ _id: req.body.chatId, ...tenant(req), userId: uid }) : null;
    if (!chat) chat = await AdminAiChat.create({ institutionId: req.admin.institutionId, userId: uid, title: message.slice(0, 80) });
    send({ type: "chat", chatId: String(chat._id), title: chat.title });

    send({ type: "status", text: "Reading batches, groups and teachers" });
    const context = await buildAdminContext(req);
    send({ type: "status", text: "Looking at viva results" });

    const history = chat.messages.slice(-12).map((m) => (m.role === "user" ? new HumanMessage(m.content) : new AIMessage(String(m.content).slice(0, 2500))));
    const msgs = [new SystemMessage(`${context}\n${AI_RULES}`), ...history, new HumanMessage(message)];
    send({ type: "status", text: "Writing the answer" });

    let answer = "";
    const stream = await aiModel.stream(msgs, { ...lfConfig({ userId: req.dbUser.email, sessionId: String(chat._id) }), runName: "admin_ask_synexis" });
    for await (const chunk of stream) {
      const t = typeof chunk.content === "string" ? chunk.content : "";
      if (!t) continue;
      answer += t;
      send({ type: "text", text: t });
    }
    chat.messages.push({ role: "user", content: message }, { role: "assistant", content: answer || "_No answer._" });
    await chat.save();
    send({ type: "done" });
  } catch (err) {
    console.error("[admin ai]", err);
    send({ type: "error", message: "The assistant couldn't answer right now. Try again." });
  } finally {
    res.end();
  }
});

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
      { returnDocument: "after", upsert: true }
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

/* ---------------- Departments (year-wise students, batch-shared docs) ---------------- */

router.get("/admin/departments", can("departments.view"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't view departments");
  const iid = req.admin.institutionId;
  const deptQ = { institutionId: iid };
  if (req.admin.isHodOnly) deptQ._id = { $in: req.admin.hodDeptIds || [] };
  const [depts, batches, groups, dirStudents] = await Promise.all([
    Department.find(deptQ).sort({ name: 1 }).lean(),
    Batch.find({ institutionId: iid, archived: false }).select("departmentId groupIds").lean(),
    StudentGroup.find({ ownerId: instOwner(iid), kind: "group" }).select("departmentId year members").lean(),
    InstitutionStudent.find({ institutionId: iid }).select("email departmentId year").lean(),
  ]);
  const teachers = req.admin.institution.teachers || [];
  const tName = new Map(teachers.map((t) => [t.userId, t.name || t.email]));

  const groupById = new Map(groups.map((g) => [String(g._id), g]));
  const out = depts.map((d) => {
    const did = String(d._id);
    const dTeachers = teachers.filter((t) => String(t.departmentId || "") === did || String(d.hodId || "") === t.userId);
    const dGroups = groups.filter((g) => String(g.departmentId || "") === did);
    const dGroupIds = new Set(dGroups.map((g) => String(g._id)));
    const dBatches = batches.filter(
      (b) => String(b.departmentId || "") === did || (!(b.departmentId) && (b.groupIds || []).some((gid) => dGroupIds.has(String(gid))))
    );
    const dClassGroupIds = new Set(dBatches.flatMap((b) => (b.groupIds || []).map(String)));
    const studentEmails = new Set([
      ...dirStudents.filter((s) => String(s.departmentId || "") === did).map((s) => s.email),
      ...dGroups.flatMap((g) => g.members.map((m) => m.email)),
      ...[...dClassGroupIds].flatMap((gid) => (groupById.get(gid)?.members || []).map((m) => m.email)),
    ]);
    return {
      ...d,
      hodName: d.hodId ? tName.get(String(d.hodId)) || null : null,
      teacherCount: dTeachers.length,
      batchCount: dGroups.length,
      classCount: dBatches.length,
      studentCount: studentEmails.size,
    };
  });
  res.json({ success: true, departments: out });
}));

router.post("/admin/departments", can("departments.manage"), wrap(async (req, res) => {
  const { name, code = "", durationYears = 4, hodId = null, description = "" } = req.body || {};
  if (!String(name || "").trim()) return fail(res, 400, "Department name is required");
  const valid = teacherSet(req);
  if (hodId && !valid.has(hodId)) return fail(res, 400, "HOD must be a teacher in this institution");
  const dur = Math.min(6, Math.max(1, Number(durationYears) || 4));
  const dept = await Department.create({
    institutionId: req.admin.institutionId,
    name: String(name).trim(),
    code: String(code || "").trim(),
    durationYears: dur,
    hodId: hodId || null,
    description: String(description || "").trim(),
  });
  if (hodId) {
    await Institution.updateOne(
      { _id: req.admin.institutionId, "teachers.userId": hodId },
      { $set: { "teachers.$.departmentId": String(dept._id) } }
    );
  }
  await syncInstitutionalRoles(req.admin.institutionId);
  res.status(201).json({ success: true, department: dept });
}));

router.patch("/admin/departments/:id", can("departments.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const dept = await Department.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!dept) return fail(res, 404, "Department not found");
  const b = req.body || {};
  const valid = teacherSet(req);
  if ("name" in b && String(b.name || "").trim()) dept.name = String(b.name).trim();
  if ("code" in b) dept.code = String(b.code || "").trim();
  if ("description" in b) dept.description = String(b.description || "").trim();
  if ("durationYears" in b) dept.durationYears = Math.min(6, Math.max(1, Number(b.durationYears) || 4));
  if ("hodId" in b) {
    if (b.hodId && !valid.has(b.hodId)) return fail(res, 400, "HOD must be a teacher in this institution");
    dept.hodId = b.hodId || null;
    if (b.hodId) {
      await Institution.updateOne(
        { _id: req.admin.institutionId, "teachers.userId": b.hodId },
        { $set: { "teachers.$.departmentId": String(dept._id) } }
      );
    }
  }
  await dept.save();
  if ("hodId" in b) await syncInstitutionalRoles(req.admin.institutionId);
  res.json({ success: true, department: dept });
}));

router.delete("/admin/departments/:id", can("departments.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const did = String(req.params.id);
  const del = await Department.deleteOne({ _id: did, institutionId: req.admin.institutionId });
  if (!del.deletedCount) return fail(res, 404, "Department not found");
  await Promise.all([
    Institution.updateOne({ _id: req.admin.institutionId }, { $set: { "teachers.$[t].departmentId": null } }, { arrayFilters: [{ "t.departmentId": did }] }),
    InstitutionStudent.updateMany({ institutionId: req.admin.institutionId, departmentId: did }, { $set: { departmentId: null } }),
    StudentGroup.updateMany({ ownerId: instOwner(req.admin.institutionId), departmentId: did }, { $set: { departmentId: null } }),
    Batch.updateMany({ institutionId: req.admin.institutionId, departmentId: did }, { $set: { departmentId: null } }),
  ]);
  await syncInstitutionalRoles(req.admin.institutionId);
  res.json({ success: true });
}));

router.get("/admin/departments/:id/detail", can("departments.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const did = String(req.params.id);
  if (req.admin.isHodOnly && !(req.admin.hodDeptIds || []).includes(did)) {
    return fail(res, 403, "You can only view your own department");
  }
  const iid = req.admin.institutionId;
  const dept = await Department.findOne({ _id: did, institutionId: iid }).lean();
  if (!dept) return fail(res, 404, "Department not found");

  const teachersAll = req.admin.institution.teachers || [];
  const tName = new Map(teachersAll.map((t) => [t.userId, t.name || t.email]));

  const [deptBatches, deptClasses, dirStudents] = await Promise.all([
    StudentGroup.find({ ownerId: instOwner(iid), kind: "group", departmentId: did }).sort({ year: 1, name: 1 }).lean(),
    Batch.find({ institutionId: iid, archived: false, departmentId: did }).select("name code year advisorId teacherIds groupIds subjects").sort({ name: 1 }).lean(),
    InstitutionStudent.find({ institutionId: iid }).select("name email rollNo status departmentId year").lean(),
  ]);

  const deptBatchIds = new Set(deptBatches.map((g) => String(g._id)));
  const deptClassIds = deptClasses.map((c) => String(c._id));
  // Include classes directly in this department OR un-departmented classes linked to a batch of this department
  const linkedClasses = await Batch.find({
    institutionId: iid,
    archived: false,
    $or: [
      { departmentId: did },
      ...(deptBatchIds.size ? [{ $or: [{ departmentId: null }, { departmentId: "" }], groupIds: { $in: [...deptBatchIds] } }] : []),
    ],
  }).select("name code year advisorId teacherIds groupIds subjects").lean();

  const extraGroupIds = [...new Set(linkedClasses.flatMap((c) => (c.groupIds || []).map(String)).filter((gid) => !deptBatchIds.has(gid)))];
  const extraGroups = extraGroupIds.length
    ? await StudentGroup.find({ _id: { $in: extraGroupIds } }).select("name members year").lean()
    : [];

  const allClassIds = [...new Set([...deptClassIds, ...linkedClasses.map((c) => String(c._id))])];
  const deptClassrooms = allClassIds.length
    ? await StudentGroup.find({ workspaceId: String(iid), kind: { $ne: "group" }, archived: { $ne: true }, batchId: { $in: allClassIds } })
        .select("name ownerId batchId")
        .lean()
    : [];
  const classroomIds = deptClassrooms.map((c) => String(c._id));
  const classroomById = new Map(deptClassrooms.map((c) => [String(c._id), c]));

  const docAssigns = classroomIds.length
    ? await ClassDocAssignment.find({ groupId: { $in: classroomIds } }).lean()
    : [];
  const docFileIds = [...new Set(docAssigns.map((a) => a.fileId).filter(isId))];
  const docFiles = docFileIds.length
    ? await UserFile.find({ _id: { $in: docFileIds } }).select("fileName uploadedAt userId").lean()
    : [];
  const fileById = new Map(docFiles.map((f) => [String(f._id), f]));

  const docs = docAssigns
    .map((a) => {
      const f = fileById.get(String(a.fileId));
      const room = classroomById.get(String(a.groupId));
      if (!f || !room) return null;
      return {
        _id: `${a.fileId}:${a.groupId}`,
        fileId: String(a.fileId),
        fileName: f.fileName,
        uploadedAt: f.uploadedAt,
        classroomName: room.name,
        batchId: room.batchId || null,
        teacherId: room.ownerId,
        teacherName: tName.get(String(room.ownerId)) || "Teacher",
        sectionsCount: (a.sections || []).length,
      };
    })
    .filter(Boolean);

  // Build unified student list categorized by year (1..durationYears)
  const dirByEmail = new Map(dirStudents.map((s) => [s.email, s]));
  const studentMap = new Map();
  for (const s of dirStudents) {
    if (String(s.departmentId || "") === did) {
      studentMap.set(s.email, {
        email: s.email,
        name: s.name || "",
        rollNo: s.rollNo || "",
        status: s.status || "invited",
        year: s.year || null,
        batches: [],
      });
    }
  }
  for (const g of [...deptBatches, ...extraGroups]) {
    const isDeptBatch = deptBatchIds.has(String(g._id));
    for (const m of g.members || []) {
      const dir = dirByEmail.get(m.email);
      const cur = studentMap.get(m.email) || {
        email: m.email,
        name: dir?.name || m.name || "",
        rollNo: dir?.rollNo || "",
        status: dir?.status || "invited",
        year: dir?.year || g.year || null,
        batches: [],
      };
      if (!cur.year && g.year) cur.year = g.year;
      if (isDeptBatch) cur.batches.push({ _id: String(g._id), name: g.name, year: g.year || null });
      studentMap.set(m.email, cur);
    }
  }

  const students = [...studentMap.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  const teachers = teachersAll
    .filter((t) => String(t.departmentId || "") === did || String(dept.hodId || "") === t.userId)
    .map((t) => ({
      userId: t.userId,
      name: t.name || t.email,
      email: t.email,
      isHod: String(dept.hodId || "") === t.userId,
      joinedAt: t.joinedAt,
    }));

  res.json({
    success: true,
    department: { ...dept, hodName: dept.hodId ? tName.get(String(dept.hodId)) || null : null },
    students,
    batches: deptBatches.map((g) => ({ _id: g._id, name: g.name, year: g.year || null, memberCount: (g.members || []).length })),
    classes: linkedClasses.map((c) => {
      const subs = c.subjects || [];
      const hasCredits = subs.some((s) => s.credits != null);
      const totalCredits = hasCredits ? subs.reduce((acc, s) => acc + (Number(s.credits) || 0), 0) : null;
      return {
        _id: c._id,
        name: c.name,
        code: c.code,
        year: c.year,
        advisorName: c.advisorId ? tName.get(String(c.advisorId)) || null : null,
        teacherCount: (c.teacherIds || []).length,
        totalCredits,
        groupIds: (c.groupIds || []).map(String),
      };
    }),
    teachers,
    docs,
  });
}));

router.patch("/admin/teachers/:userId/department", can("teachers.manage"), wrap(async (req, res) => {
  const uid = String(req.params.userId);
  const departmentId = req.body?.departmentId || null;
  if (departmentId && !isId(departmentId)) return fail(res, 400, "Invalid departmentId");
  await Institution.updateOne(
    { _id: req.admin.institutionId, "teachers.userId": uid },
    { $set: { "teachers.$.departmentId": departmentId } }
  );
  res.json({ success: true });
}));

router.patch("/admin/students/:email", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const email = String(req.params.email || "").trim().toLowerCase();
  if (!email) return fail(res, 400, "Email is required");
  if (req.admin.isHodOnly && !(await canSeeStudent(req, email))) return fail(res, 404, "Student not found in your department");
  const update = {};
  if ("name" in (req.body || {})) update.name = String(req.body.name || "").trim();
  if ("departmentId" in (req.body || {}) && !req.admin.isHodOnly) update.departmentId = req.body.departmentId || null;
  if ("year" in (req.body || {})) update.year = req.body.year != null && req.body.year !== "" ? Number(req.body.year) : null;
  if ("rollNo" in (req.body || {})) update.rollNo = String(req.body.rollNo || "").trim();
  await InstitutionStudent.updateOne({ institutionId: req.admin.institutionId, email }, { $set: update });
  res.json({ success: true });
}));


export default router;
