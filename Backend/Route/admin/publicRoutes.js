import express from "express";
import mongoose from "mongoose";
import User from "../../models/user.js";
import StudentGroup from "../../models/studentGroup.js";
import { Institution, TeacherInvite } from "../../models/institution.js";
import {
  PERMISSIONS, SYSTEM_ROLES, DEFAULT_TEMPLATES,
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, AdminMessage, InstitutionStudent, instOwner,
  JoinRequest, BatchAnnouncement, TEACHER_PERMISSIONS, TeacherCode, AdminAiChat,
} from "../../models/adminConfig.js";
import ClassDocAssignment from "../../models/classDocAssignment.js";
import { invalidateUserCache, requireRole } from "../../middleware/requireRole.js";
import { hashToken, newToken, INVITE_TTL_DAYS } from "../../services/inviteService.js";
import { sendTeacherInviteEmail } from "../../services/emailService.js";
import { getTeacherPolicy, invalidateTeacherPolicy, seedTeacherRoles } from "../../services/teacherPolicy.js";
import { computeUsage, rangeFrom } from "../../services/usageService.js";
import { currentWorkspace, invalidateWorkspaceCache } from "../../services/workspaceContext.js";
import { syncAssignedClassrooms, subjectOfFiles } from "../../services/assignedClasses.js";
import EvaluationSession from "../../evaluation/evaluationSession.js";
import ChatSession from "../../models/chatSession.js";
import UserFile from "../../models/userFile.js";
import { model as aiModel } from "../chat/chatbotGraph.js";
import { lfConfig } from "../../services/langfuse.js";
import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";
import VivaAssignment from "../../evaluation/vivaAssignment.js";
import { Homework, HomeworkSubmission } from "../../models/homework.js";
import { tenant, batchFilter, institutionTeacherIds, canSeeStudent, canSeeTeacher } from "../../services/adminScope.js";
import {
  fail, wrap, isId, EMAIL_RE, ensureSeed, adminContext, can, batchScope, instClassroomsQuery,
  scopedTeacherSet, cleanStudents, addToDirectory, scopedGroupIds, hodScopeData, resolveBatchScope,
  teacherSet, validGroupIds, withGroups, pct, mean, batchEmails, batchPerformance, subjectBreakdown,
  syncInstitutionalRoles,
} from "./shared.js";

const router = express.Router();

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


export default router;
