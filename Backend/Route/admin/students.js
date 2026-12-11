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
  syncInstitutionalRoles, resyncGroupClassrooms,
} from "./shared.js";
import { addTeacherToInstitution } from "../../services/institutionMembership.js";

const router = express.Router();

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
  let emails = (req.body?.emails || []).map((e) => String(e).toLowerCase());
  const iid = req.admin.institutionId;
  // Suggested by Claude: groups these students sit in, so their classrooms' rosters get refreshed
  const touched = (await StudentGroup.find({ ownerId: instOwner(iid), kind: "group", "members.email": { $in: emails } }).select("_id").lean()).map((g) => String(g._id));
  if (req.admin.isHodOnly) {
    const allowed = await Promise.all(emails.map(async (em) => ((await canSeeStudent(req, em)) ? em : null)));
    emails = allowed.filter(Boolean);
    if (!emails.length) return fail(res, 404, "No matching students in your department");
    const { groupIds } = await hodScopeData(req);
    if (groupIds.length) await StudentGroup.updateMany({ ownerId: instOwner(iid), _id: { $in: groupIds } }, { $pull: { members: { email: { $in: emails } } } });
    const stillInOther = new Set(
      (await StudentGroup.find({ ownerId: instOwner(iid), kind: "group", "members.email": { $in: emails } }).select("members.email").lean())
        .flatMap((g) => (g.members || []).map((m) => m.email))
    );
    const toDelete = emails.filter((em) => !stillInOther.has(em));
    if (toDelete.length) await InstitutionStudent.deleteMany({ institutionId: iid, email: { $in: toDelete } });
    await resyncGroupClassrooms(iid, touched.filter((g) => groupIds.includes(g)));
    return res.json({ success: true });
  }
  await InstitutionStudent.deleteMany({ institutionId: iid, email: { $in: emails } });
  await StudentGroup.updateMany({ ownerId: instOwner(iid) }, { $pull: { members: { email: { $in: emails } } } });
  await resyncGroupClassrooms(iid, touched);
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
  if (next !== current) await resyncGroupClassrooms(req.admin.institutionId, [String(g._id)]); // Suggested by Claude: keep teacher classroom rosters in step
  res.json({ success: true, group: g });
}));

router.delete("/admin/groups/:id", can("students.manage"), wrap(async (req, res) => {
  if (req.admin.isAdvisorOnly) return fail(res, 403, "Your role can't do this");
  const g = await loadGroup(req, res);
  if (!g) return;
  // Suggested by Claude: teachers of classes that used this group get their rosters refreshed
  const usedBy = await Batch.find({ institutionId: req.admin.institutionId, groupIds: String(g._id) }).select("teacherIds subjects.teacherId").lean();
  await Batch.updateMany({ institutionId: req.admin.institutionId }, { $pull: { groupIds: String(g._id) } });
  await g.deleteOne();
  const tids = new Set(usedBy.flatMap((b) => [...(b.teacherIds || []), ...(b.subjects || []).map((x) => x.teacherId).filter(Boolean)]));
  await Promise.all([...tids].map((tid) => syncAssignedClassrooms(req.admin.institutionId, tid)));
  res.json({ success: true });
}));


/* ---------------- Detail pages: student & teacher ---------------- */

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

  const allClassIds = [...new Set([...classIds, ...gIds])];
  const [vivas, homework] = await Promise.all([
    VivaAssignment.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds }, $or: [{ studentEmails: email }, ...(allClassIds.length ? [{ groupIds: { $in: allClassIds } }] : [])] })
      .select("title ownerId fileId sectionTitle difficulty dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
    Homework.find({ workspaceId: String(req.admin.institutionId), ownerId: { $in: teacherIds }, $or: [{ studentEmails: email }, ...(allClassIds.length ? [{ groupIds: { $in: allClassIds } }] : [])] })
      .select("title ownerId maxMarks dueAt createdAt").sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  const teacherFiles = await UserFile.find({ workspaceId: String(req.admin.institutionId), userId: { $in: teacherIds } }).select("_id fileName").lean();
  const fileName = new Map(teacherFiles.map((f) => [String(f._id), f.fileName]));
  const vivaIds = vivas.map((v) => String(v._id));
  const [sessions, subs] = await Promise.all([
    (fileName.size || vivaIds.length)
      ? EvaluationSession.find({
          $and: [
            {
              $or: [
                ...(fileName.size ? [{ fileId: { $in: [...fileName.keys()] } }] : []),
                ...(vivaIds.length ? [{ assignmentId: { $in: vivaIds } }] : []),
              ],
            },
            { $or: [{ userEmail: email }, ...(studentId ? [{ userId: studentId }] : [])] },
          ],
        }).select("assignmentId fileId status totalScore maxScore completedAt createdAt questions.topicTitle questions.score report.weakTopics").sort({ createdAt: -1 }).limit(500).lean()
      : [],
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

/* ---------------- Join codes & join requests ---------------- */

const newJoinCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// Suggested by Claude: a code that no institution, department, batch or teacher code already uses
async function freshCode() {
  for (let i = 0; i < 10; i++) {
    const c = newJoinCode();
    if (c.length < 6) continue;
    const taken = await Promise.all([
      InstitutionSettings.exists({ joinCode: c }), Department.exists({ joinCode: c }),
      StudentGroup.exists({ joinCode: c }), TeacherCode.exists({ code: c }),
    ]);
    if (!taken.some(Boolean)) return c;
  }
  throw new Error("Could not generate a join code");
}

async function ensureDeptCode(dept) {
  if (dept.joinCode) return dept.joinCode;
  const code = await freshCode();
  const d = await Department.findOneAndUpdate({ _id: dept._id, joinCode: null }, { joinCode: code }, { returnDocument: "after" }).lean();
  return d?.joinCode || (await Department.findById(dept._id).select("joinCode").lean())?.joinCode || null;
}

// Suggested by Claude: Admin → institution code + every department's code; HOD → their department code (spec §6B)
router.get("/admin/join-code", can("teachers.invite"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  const deptQ = { institutionId: iid, ...(req.admin.isHodOnly ? { _id: { $in: req.admin.hodDeptIds || [] } } : {}) };
  const depts = await Department.find(deptQ).select("name code joinCode").sort({ name: 1 }).lean();
  const departments = await Promise.all(depts.map(async (d) => ({ _id: d._id, name: d.name, code: d.code, joinCode: await ensureDeptCode(d) })));
  if (req.admin.isHodOnly) {
    if (!departments.length) return fail(res, 403, "No department assigned");
    return res.json({ success: true, scope: "department", joinCode: departments[0].joinCode, departmentId: departments[0]._id, departmentName: departments[0].name, departments });
  }
  let s = await InstitutionSettings.findOne({ institutionId: iid }).select("joinCode").lean();
  if (!s?.joinCode) {
    s = await InstitutionSettings.findOneAndUpdate({ institutionId: iid }, { joinCode: await freshCode() }, { returnDocument: "after", upsert: true }).lean();
  }
  res.json({ success: true, scope: "institution", joinCode: s.joinCode, departments });
}));

// body: { departmentId? } — without it the institution code is regenerated (Admin only)
router.post("/admin/join-code/regenerate", can("teachers.invite"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  let departmentId = req.body?.departmentId ? String(req.body.departmentId) : null;
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return fail(res, 403, "No department assigned");
    departmentId = dids.includes(departmentId) ? departmentId : dids[0];
  }
  if (departmentId) {
    if (!isId(departmentId)) return fail(res, 400, "Bad id");
    const d = await Department.findOneAndUpdate({ _id: departmentId, institutionId: iid }, { joinCode: await freshCode() }, { returnDocument: "after" }).lean();
    if (!d) return fail(res, 404, "Department not found");
    return res.json({ success: true, scope: "department", departmentId: d._id, joinCode: d.joinCode });
  }
  if (!req.admin.perms.has("teachers.manage")) return fail(res, 403, "Your role can't do this");
  const s = await InstitutionSettings.findOneAndUpdate({ institutionId: iid }, { joinCode: await freshCode() }, { returnDocument: "after", upsert: true }).lean();
  res.json({ success: true, scope: "institution", joinCode: s.joinCode });
}));

// Suggested by Claude: FA / HOD can see student join requests too (spec §6C); teacher requests stay admin-only
router.get("/admin/join-requests", can("students.view"), wrap(async (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const studentOnly = !req.admin.perms.has("teachers.manage");
  const roleQ = studentOnly ? { role: "student" } : (["student", "teacher"].includes(req.query.role) ? { role: req.query.role } : {});
  const [requests, counts] = await Promise.all([
    JoinRequest.find({ kind: { $ne: "teacher" }, institutionId: req.admin.institutionId, status, ...roleQ }).sort({ createdAt: -1 }).limit(500).lean(),
    JoinRequest.aggregate([{ $match: { kind: { $ne: "teacher" }, institutionId: req.admin.institutionId, ...(studentOnly ? { role: "student" } : {}) } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  res.json({ success: true, requests, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])), needsGroup: req.admin.isAdvisorOnly || req.admin.isHodOnly });
}));

// body: { ids: string[], decision: "approve" | "reject", groupId? }
router.post("/admin/join-requests/decide", can("students.manage"), wrap(async (req, res) => {
  const { ids = [], decision, groupId } = req.body || {};
  if (!["approve", "reject"].includes(decision)) return fail(res, 400, "Bad decision");
  const scopedRole = req.admin.isAdvisorOnly || req.admin.isHodOnly;
  const all = await JoinRequest.find({
    _id: { $in: ids.filter(isId) }, kind: { $ne: "teacher" }, institutionId: req.admin.institutionId, status: "pending",
    ...(req.admin.perms.has("teachers.manage") ? {} : { role: "student" }),
  });
  if (!all.length) return fail(res, 404, "No pending requests");
  const now = new Date();
  const teacherReqs = all.filter((r) => r.role === "teacher");
  const reqs = all.filter((r) => r.role !== "teacher");
  // Suggested by Claude: FA / HOD must place approved students into one of their own batches
  if (decision === "approve" && reqs.length && scopedRole) {
    const allowed = req.admin.isAdvisorOnly ? await scopedGroupIds(req) : (await hodScopeData(req)).groupIds;
    if (!groupId || !allowed.includes(String(groupId))) return fail(res, 400, "Choose one of your batches to add these students to");
  }
  if (decision === "approve" && teacherReqs.length) {
    if (!req.admin.perms.has("teachers.manage")) return fail(res, 403, "Your role can't add teachers");
    for (const r of teacherReqs) {
      const u = await User.findOne({ _id: r.userId, role: "teacher" }).lean();
      if (!u) { r.status = "rejected"; r.decidedAt = now; r.decidedBy = String(req.dbUser._id); await r.save(); continue; }
      await addTeacherToInstitution(req.admin.institutionId, u, r.departmentId || null);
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
        if (g.departmentId) await InstitutionStudent.updateMany({ institutionId: iid, email: { $in: reqs.map((r) => r.email) }, departmentId: null }, { $set: { departmentId: g.departmentId } });
        await resyncGroupClassrooms(iid, [String(g._id)]);
      }
    }
  }
  await JoinRequest.updateMany({ _id: { $in: all.map((r) => r._id) }, status: "pending" }, {
    status: decision === "approve" ? "approved" : "rejected", decidedBy: String(req.dbUser._id), decidedAt: now,
  });
  res.json({ success: true, count: all.length });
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
  if ("name" in update) {
    await StudentGroup.updateMany(
      { $or: [{ ownerId: instOwner(req.admin.institutionId) }, { workspaceId: String(req.admin.institutionId) }], "members.email": email },
      { $set: { "members.$.name": update.name } }
    );
  }
  res.json({ success: true });
}));


export default router;
