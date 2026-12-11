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
  syncInstitutionalRoles, detachTeacher,
} from "./shared.js";

const router = express.Router();

router.get("/admin/teachers", can("teachers.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const allowedIds = await scopedTeacherSet(req);
  const memberEmails = [...new Set((institution.teachers || []).map((t) => String(t.email || "").trim().toLowerCase()).filter(Boolean))];
  const bScope = await resolveBatchScope(req);
  const [batches, invites, depts] = await Promise.all([
    Batch.find({ ...bScope, archived: false }).select("name teacherIds advisorId subjects.teacherId").lean(),
    // Suggested by Claude: anyone who can invite sees pending invites (HOD: only their department's)
    req.admin.perms.has("teachers.manage") || req.admin.perms.has("teachers.invite")
      ? TeacherInvite.find({
          institutionId: institution._id,
          status: "pending",
          expiresAt: { $gt: new Date() },
          ...(memberEmails.length ? { email: { $nin: memberEmails } } : {}),
          ...(req.admin.isHodOnly ? { departmentId: { $in: req.admin.hodDeptIds || [] } } : {}),
        }).select("email expiresAt createdAt departmentId").lean()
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

// Suggested by Claude: HOD can invite (teachers.invite); the invite carries a departmentId
router.post("/admin/teachers/invite", can("teachers.invite"), wrap(async (req, res) => {
  const institution = await Institution.findById(req.admin.institutionId);
  let departmentId = req.body?.departmentId ? String(req.body.departmentId) : null;
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return fail(res, 403, "No department assigned");
    departmentId = dids.includes(departmentId) ? departmentId : dids[0];
  } else if (departmentId && !(isId(departmentId) && (await Department.exists({ _id: departmentId, institutionId: req.admin.institutionId })))) {
    return fail(res, 400, "Unknown department");
  }
  const emails = [...new Set((req.body?.emails || []).map((e) => String(e).trim().toLowerCase()))].filter((e) => EMAIL_RE.test(e));
  if (!emails.length) return fail(res, 400, "No valid emails");
  if (emails.length > 100) return fail(res, 400, "Max 100 invites at once");
  const members = new Set(institution.teachers.map((t) => String(t.email || "").trim().toLowerCase()).filter(Boolean));
  const results = await Promise.all(emails.map(async (email) => {
    if (members.has(email)) return { email, status: "already_member" };
    const raw = newToken();
    await TeacherInvite.updateMany({ institutionId: institution._id, email, status: "pending" }, { status: "revoked" });
    await TeacherInvite.create({
      institutionId: institution._id, email, tokenHash: hashToken(raw), invitedBy: String(req.dbUser._id), departmentId,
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

router.delete("/admin/teachers/invites/:id", can("teachers.invite"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  // Suggested by Claude: HOD can only revoke their department's invites
  await TeacherInvite.updateOne({
    _id: req.params.id, institutionId: req.admin.institutionId,
    ...(req.admin.isHodOnly ? { departmentId: { $in: req.admin.hodDeptIds || [] } } : {}),
  }, { status: "revoked" });
  res.json({ success: true });
}));

// Removing a teacher makes them independent again (their own data stays theirs)
router.delete("/admin/teachers/:userId", can("teachers.manage"), wrap(async (req, res) => {
  const userId = String(req.params.userId);
  if (!institutionTeacherIds(req).includes(userId)) return fail(res, 404, "Teacher not found");
  // Suggested by Claude: also clears HOD post, course assignments, classrooms and admin role
  await detachTeacher(req.admin.institutionId, userId);
  res.json({ success: true });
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

// body: { batchIds: string[], advisorOf?: string[] } — set exactly which batches this teacher is on
router.put("/admin/teachers/:userId/batches", can("batches.manage"), wrap(async (req, res) => {
  const uid = String(req.params.userId);
  if (!(await canSeeTeacher(req, uid))) return fail(res, 404, "Teacher not found in your institution");
  const want = new Set((req.body?.batchIds || []).filter(isId).map(String));
  const all = await Batch.find(await resolveBatchScope(req)).select("teacherIds advisorId subjects");
  let advisorChanged = false;
  await Promise.all(all.map((b) => {
    const on = b.teacherIds.includes(uid);
    const onSub = (b.subjects || []).some((s) => String(s.teacherId || "") === uid);
    const id = String(b._id);
    if (want.has(id) && !on) b.teacherIds.push(uid);
    else if (!want.has(id) && (on || onSub)) {
      b.teacherIds = b.teacherIds.filter((t) => t !== uid);
      if (b.advisorId === uid) { b.advisorId = null; advisorChanged = true; } // can't advise a batch you're not on
      (b.subjects || []).forEach((s) => { if (String(s.teacherId || "") === uid) s.teacherId = ""; });
    } else return null;
    return b.save();
  }));
  await syncAssignedClassrooms(req.admin.institutionId, uid);
  if (advisorChanged) await syncInstitutionalRoles(req.admin.institutionId);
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



router.patch("/admin/teachers/:userId/department", can("teachers.manage"), wrap(async (req, res) => {
  const uid = String(req.params.userId);
  const departmentId = req.body?.departmentId || null;
  if (departmentId && !isId(departmentId)) return fail(res, 400, "Invalid departmentId");
  // Suggested by Claude: department must belong to this institution
  if (departmentId && !(await Department.exists({ _id: departmentId, institutionId: req.admin.institutionId }))) return fail(res, 400, "Unknown department");
  const r = await Institution.updateOne(
    { _id: req.admin.institutionId, "teachers.userId": uid },
    { $set: { "teachers.$.departmentId": departmentId } }
  );
  if (!r.matchedCount) return fail(res, 404, "Teacher not found");
  const clearedHod = await Department.updateMany(
    { institutionId: req.admin.institutionId, hodId: uid, ...(departmentId ? { _id: { $ne: departmentId } } : {}) },
    { $set: { hodId: null } }
  );
  if (clearedHod.modifiedCount > 0) await syncInstitutionalRoles(req.admin.institutionId);
  res.json({ success: true });
}));


export default router;
