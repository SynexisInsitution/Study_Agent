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
  syncInstitutionalRoles, buildTimeAnalytics,
} from "./shared.js";

const router = express.Router();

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
  if (req.admin.isHodOnly) return fail(res, 403, "Only admins can create departments"); // Suggested by Claude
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
  // Suggested by Claude: HOD can edit only their own department(s), and can't reassign the HOD
  if (req.admin.isHodOnly && !(req.admin.hodDeptIds || []).includes(String(req.params.id))) return fail(res, 403, "You can only manage your own department");
  const dept = await Department.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!dept) return fail(res, 404, "Department not found");
  const b = req.body || {};
  if (req.admin.isHodOnly && "hodId" in b && String(b.hodId || "") !== String(dept.hodId || "")) return fail(res, 403, "Only admins can change the HOD");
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
  if (req.admin.isHodOnly) return fail(res, 403, "Only admins can delete departments"); // Suggested by Claude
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
    ? await ClassDocAssignment.find({ detachedAt: null, groupId: { $in: classroomIds } }).lean()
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

  const deptEmails = students.map((s) => s.email);
  const fourteenDaysAgo = new Date(Date.now() - 13 * 864e5);
  fourteenDaysAgo.setHours(0, 0, 0, 0);
  const [deptSessions, deptUsers] = deptEmails.length
    ? await Promise.all([
        EvaluationSession.find({ workspaceId: String(iid), userEmail: { $in: deptEmails }, status: "completed", maxScore: { $gt: 0 } })
          .select("userEmail totalScore maxScore completedAt createdAt report.weakTopics")
          .sort({ completedAt: -1 })
          .limit(5000)
          .lean(),
        User.find({ email: { $in: deptEmails } }).select("_id").lean(),
      ])
    : [[], []];
  const deptUserIds = deptUsers.map((u) => String(u._id));
  const deptChats = deptUserIds.length
    ? await ChatSession.find({ userId: { $in: deptUserIds }, workspaceId: String(iid), updatedAt: { $gte: fourteenDaysAgo } }).select("updatedAt").lean()
    : [];
  const { weeklyTrend, daily, weakTopics } = buildTimeAnalytics(deptSessions, deptChats);
  const stuPerf = new Map();
  for (const s of deptSessions) {
    const p = pct(s);
    if (p == null) continue;
    if (!stuPerf.has(s.userEmail)) stuPerf.set(s.userEmail, []);
    stuPerf.get(s.userEmail).push(p);
  }
  const stuAvgs = [...stuPerf.values()].map((arr) => mean(arr)).filter((v) => v != null);
  const distribution = [
    ["0–39%", 0, 40],
    ["40–59%", 40, 60],
    ["60–74%", 60, 75],
    ["75–89%", 75, 90],
    ["90–100%", 90, 101],
  ].map(([band, lo, hi]) => ({ band, count: stuAvgs.filter((v) => v >= lo && v < hi).length }));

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
    analytics: {
      avgScore: mean(deptSessions.map(pct)),
      vivasTotal: deptSessions.length,
      weeklyTrend,
      daily,
      distribution,
      weakTopics,
    },
  });
}));

export default router;
