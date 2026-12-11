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

/**
 * Suggested by Claude: who may change a class's courses.
 * Owner/Admin/HOD need batches.manage (HOD includes every FA power); a Faculty Advisor may
 * add / edit / remove courses on the class they advise (batchScope already limits FA to it).
 */
const canEditCourses = (req, res, next) =>
  req.admin.perms.has("batches.manage") || req.admin.isAdvisorOnly ? next() : fail(res, 403, "Your role can't do this");

/**
 * Suggested by Claude: teachers this user may put on this class's courses.
 * null = any institution teacher (Owner/Admin). HOD: their department's teachers.
 * FA: teachers of the class's department (any teacher if the class has none) + teachers already on the class + self.
 */
async function assignableTeacherIds(req, batch) {
  if (req.admin.isHodOnly) return scopedTeacherSet(req);
  if (!req.admin.isAdvisorOnly) return null;
  const dep = batch.departmentId ? String(batch.departmentId) : null;
  const ids = new Set([String(req.dbUser._id), ...(batch.teacherIds || []), ...(batch.subjects || []).map((x) => x.teacherId).filter(Boolean)]);
  (req.admin.institution.teachers || []).forEach((t) => { if (!dep || String(t.departmentId || "") === dep) ids.add(String(t.userId)); });
  return ids;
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
  // Suggested by Claude: only accept a department of this institution
  if (departmentId && !(isId(departmentId) && (await Department.exists({ _id: departmentId, institutionId: req.admin.institutionId }))))
    return fail(res, 400, "Unknown department");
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
// Suggested by Claude: a class that changes department takes its data with it — its groups and their
// students move to the new department, so nothing is counted in both. A group (and its students) that is
// also in another active class of the OLD department is shared, so it stays.
async function moveClassData(iid, batch, fromDept) {
  const id = (v) => (v ? String(v) : null);
  const from = id(fromDept), to = id(batch.departmentId);
  if (from === to) return;
  const deptQ = (d) => (d ? d : { $in: [null, ""] });
  const others = await Batch.find({ institutionId: iid, archived: false, _id: { $ne: batch._id }, departmentId: deptQ(from) }).select("groupIds").lean();
  const shared = new Set(others.flatMap((b) => (b.groupIds || []).map(String)));
  const groups = await StudentGroup.find({ _id: { $in: batch.groupIds || [] }, ownerId: instOwner(iid), kind: "group" }).select("_id departmentId members.email").lean();
  const movable = groups.filter((g) => id(g.departmentId) === from && !shared.has(String(g._id)));
  if (!movable.length) return;
  await StudentGroup.updateMany({ _id: { $in: movable.map((g) => g._id) } }, { $set: { departmentId: to } });
  const sharedEmails = new Set((shared.size ? await StudentGroup.find({ _id: { $in: [...shared] } }).select("members.email").lean() : []).flatMap((g) => g.members.map((m) => m.email)));
  const emails = [...new Set(movable.flatMap((g) => g.members.map((m) => m.email)))].filter((e) => !sharedEmails.has(e));
  if (emails.length) await InstitutionStudent.updateMany({ institutionId: iid, email: { $in: emails }, departmentId: deptQ(from) }, { $set: { departmentId: to } });
}

router.patch("/admin/batches/:id", canEditCourses, wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id });
  if (!batch) return fail(res, 404, "Batch not found");
  const b = req.body || {};
  // Suggested by Claude: an FA without batches.manage may only change courses
  if (!req.admin.perms.has("batches.manage")) {
    const other = Object.keys(b).filter((k) => k !== "subjects");
    if (other.length) return fail(res, 403, "Faculty advisors can only change this class's courses");
  }
  // Suggested by Claude: read the teacher list BEFORE edits so removed teachers get their classroom synced/archived
  const prevTeachers = new Set([...(batch.teacherIds || []), ...(batch.subjects || []).map((s) => s.teacherId).filter(Boolean)]);
  const valid = teacherSet(req);
  const deptTeachers = await assignableTeacherIds(req, batch); // Suggested by Claude: HOD = department, FA = class's department
  for (const k of ["name", "code", "year", "description", "archived"]) if (k in b) batch[k] = b[k];
  const fromDept = batch.departmentId || null; // Suggested by Claude: for moveClassData
  if ("departmentId" in b && !req.admin.isHodOnly) {
    // Suggested by Claude: only accept a department of this institution
    if (b.departmentId && !(isId(b.departmentId) && (await Department.exists({ _id: b.departmentId, institutionId: req.admin.institutionId }))))
      return fail(res, 400, "Unknown department");
    batch.departmentId = b.departmentId || null;
  }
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
    // Suggested by Claude: keep each course's existing _id (classrooms are keyed by subjectId)
    const knownSubIds = new Set((batch.subjects || []).map((s) => String(s._id)));
    const usedSubIds = new Set();
    for (const r of Array.isArray(b.subjects) ? b.subjects.slice(0, 100) : []) {
      const tid = String(r?.teacherId || "").trim();
      if (tid && !valid.has(tid)) return fail(res, 400, "Teacher must be from this institution");
      if (deptTeachers && tid && !deptTeachers.has(tid)) return fail(res, 400, req.admin.isAdvisorOnly ? "Teacher must belong to this class's department" : "Teacher must belong to your department");
      const subject = String(r.subject || "").trim();
      if (!subject) return fail(res, 400, "Course name is required");
      const keepId = r?._id && knownSubIds.has(String(r._id)) && !usedSubIds.has(String(r._id)) ? String(r._id) : null;
      if (keepId) usedSubIds.add(keepId);
      const row = { ...(keepId ? { _id: keepId } : {}), teacherId: tid, subject, subjectCode: String(r.subjectCode || "").trim(), credits: num(r.credits), hoursPerWeek: num(r.hoursPerWeek), startDate: day(r.startDate), endDate: day(r.endDate) };
      if (row.startDate && row.endDate && row.endDate < row.startDate) return fail(res, 400, `"${subject}": end date is before start date`);
      rows.push(row);
    }
    batch.subjects = rows;
    // Assigned teachers = whoever teaches a course here
    batch.teacherIds = [...new Set(rows.map((r) => r.teacherId).filter(Boolean))];
  }
  if ("teacherIds" in b && !("subjects" in b)) batch.subjects = (batch.subjects || []).filter((r) => !r.teacherId || batch.teacherIds.includes(r.teacherId)); // Suggested by Claude: keep unassigned courses
  await batch.save();
  if ("departmentId" in b && !req.admin.isHodOnly) await moveClassData(req.admin.institutionId, batch, fromDept);
  const syncTeachers = [...new Set([...prevTeachers, ...(batch.teacherIds || [])])];
  await Promise.all(syncTeachers.map((tid) => syncAssignedClassrooms(req.admin.institutionId, tid)));
  if ("advisorId" in b || "archived" in b) await syncInstitutionalRoles(req.admin.institutionId);
  const [out] = await withGroups([batch.toObject()]);
  delete out.students;
  res.json({ success: true, batch: out });
}));

router.delete("/admin/batches/:id", can("batches.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  // Suggested by Claude: remember the class's teachers so their classrooms get archived after delete
  const gone = await Batch.findOne({ _id: req.params.id, ...(await resolveBatchScope(req)) }).select("teacherIds subjects.teacherId").lean();
  if (!gone) return fail(res, 404, "Batch not found");
  const del = await Batch.deleteOne({ _id: gone._id });
  if (!del.deletedCount) return fail(res, 404, "Batch not found");
  const goneTeachers = [...new Set([...(gone.teacherIds || []), ...(gone.subjects || []).map((s) => s.teacherId).filter(Boolean)])];
  await Promise.all(goneTeachers.map((tid) => syncAssignedClassrooms(req.admin.institutionId, tid)));
  await AdminChannel.deleteMany({ batchId: req.params.id });
  await syncInstitutionalRoles(req.admin.institutionId);
  res.json({ success: true });
}));

// Suggested by Claude: teachers the signed-in user may pick for this class's courses (course teacher dropdown)
router.get("/admin/batches/:id/assignable-teachers", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id }).select("departmentId teacherIds subjects.teacherId").lean();
  if (!batch) return fail(res, 404, "Batch not found");
  const ids = await assignableTeacherIds(req, batch);
  const teachers = (req.admin.institution.teachers || [])
    .filter((t) => !ids || ids.has(String(t.userId)))
    .map((t) => ({ userId: t.userId, name: t.name || "", email: t.email, departmentId: t.departmentId || null }));
  const canEdit = req.admin.perms.has("batches.manage") || req.admin.isAdvisorOnly;
  res.json({ success: true, teachers, canEdit });
}));

router.get("/admin/batches/:id/performance", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const info = await batchEmails(req, req.params.id);
  if (!info) return fail(res, 404, "Batch not found");
  const [perf, bySub] = await Promise.all([batchPerformance(info), subjectBreakdown(info.batch, info.people)]);
  res.json({ success: true, ...perf, subjects: bySub.subjects });
}));

router.get("/admin/batches/:id/courses/:subjectId", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id }).select("-students").lean();
  if (!batch) return fail(res, 404, "Batch not found");
  const subj = (batch.subjects || []).find((s) => String(s._id) === String(req.params.subjectId));
  if (!subj) return fail(res, 404, "Course not found");

  const tMeta = (req.admin.institution.teachers || []).find((t) => String(t.userId) === String(subj.teacherId || ""));
  const [groups, room] = await Promise.all([
    StudentGroup.find({ _id: { $in: batch.groupIds || [] } }).select("name members").lean(),
    StudentGroup.findOne({ batchId: String(batch._id), subjectId: String(subj._id), kind: { $ne: "group" }, archived: { $ne: true } }).select("_id name").lean(),
  ]);
  const stuMap = new Map();
  groups.forEach((g) => (g.members || []).forEach((m) => !stuMap.has(m.email) && stuMap.set(m.email, { name: m.name || "", email: m.email })));
  const emails = [...stuMap.keys()];
  const roomId = room ? String(room._id) : null;

  const docAssigns = roomId ? await ClassDocAssignment.find({ detachedAt: null, groupId: roomId }).lean() : [];
  const docFileIds = [...new Set(docAssigns.map((a) => String(a.fileId)).filter(isId))];
  const [docs, vivas] = await Promise.all([
    docFileIds.length ? UserFile.find({ _id: { $in: docFileIds } }).select("fileName uploadedAt").lean() : [],
    roomId
      ? VivaAssignment.find({ workspaceId: String(req.admin.institutionId), groupIds: roomId }).select("title fileId dueAt createdAt").sort({ createdAt: -1 }).lean()
      : [],
  ]);
  const vivaIds = vivas.map((v) => String(v._id));
  const sessScope = [
    ...(docFileIds.length ? [{ fileId: { $in: docFileIds } }] : []),
    ...(vivaIds.length ? [{ assignmentId: { $in: vivaIds } }] : []),
  ];
  const fourteenDaysAgo = new Date(Date.now() - 13 * 864e5);
  fourteenDaysAgo.setHours(0, 0, 0, 0);
  const [sessions, chats] = await Promise.all([
    sessScope.length && emails.length
      ? EvaluationSession.find({ $or: sessScope, userEmail: { $in: emails }, status: "completed", maxScore: { $gt: 0 } })
          .select("userEmail fileId totalScore maxScore completedAt createdAt report.weakTopics").sort({ completedAt: -1 }).lean()
      : Promise.resolve([]),
    docFileIds.length
      ? ChatSession.find({ fileId: { $in: docFileIds }, updatedAt: { $gte: fourteenDaysAgo } }).select("updatedAt").lean()
      : Promise.resolve([]),
  ]);

  const byEmail = new Map(emails.map((e) => [e, { email: e, name: stuMap.get(e)?.name || "", vivas: 0, sum: 0, lastAt: null }]));
  for (const s of sessions) {
    const r = byEmail.get(s.userEmail);
    if (!r) continue;
    r.vivas++;
    r.sum += Math.round((s.totalScore / s.maxScore) * 100);
    if (!r.lastAt) r.lastAt = s.completedAt;
  }
  const students = [...byEmail.values()].map((r) => ({
    email: r.email, name: r.name, vivas: r.vivas, avg: r.vivas ? Math.round(r.sum / r.vivas) : null, lastAt: r.lastAt,
  }));
  const scored = students.filter((s) => s.avg !== null);
  const { weeklyTrend, daily, weakTopics } = buildTimeAnalytics(sessions, chats);

  res.json({
    success: true,
    batch: { _id: batch._id, name: batch.name, code: batch.code, year: batch.year },
    course: {
      _id: subj._id, subject: subj.subject, subjectCode: subj.subjectCode || "",
      credits: subj.credits ?? null, hoursPerWeek: subj.hoursPerWeek ?? null,
      startDate: subj.startDate || null, endDate: subj.endDate || null,
      teacherId: subj.teacherId || null, teacherName: tMeta ? (tMeta.name || tMeta.email) : null,
      classroomId: roomId,
    },
    summary: {
      students: emails.length,
      tested: scored.length,
      participationPct: emails.length ? Math.round((scored.length / emails.length) * 100) : 0,
      docs: docs.length,
      vivas: sessions.length,
      avg: scored.length ? Math.round(scored.reduce((a, b) => a + b.avg, 0) / scored.length) : null,
    },
    weeklyTrend,
    daily,
    weakTopics,
    docs: docs.map((d) => ({ _id: d._id, fileName: d.fileName, uploadedAt: d.uploadedAt })),
    vivas,
    students,
  });
}));

/* ---------------- Batch stream (announcements only) ---------------- */

async function streamBatch(req, res) {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id"), null;
  const b = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: req.params.id }).select("_id advisorId").lean(); // Suggested by Claude: same scope as the class list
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


export default router;
