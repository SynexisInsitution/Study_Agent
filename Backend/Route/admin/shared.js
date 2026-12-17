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

/**
 * Access: the institution's owner/admins (User.role = institution_admin) get every
 * permission. Anyone else listed as an AdminMember gets their AdminRole's permissions.
 * Faculty advisors only see the batches they advise.
 */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isId = (v) => mongoose.isValidObjectId(v);
export const fail = (res, code, message) => res.status(code).json({ success: false, message });
export const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    console.error(`[admin] ${req.method} ${req.path}:`, err);
    if (err?.code === 11000) return fail(res, 409, "Already exists");
    fail(res, 500, "Server error");
  });

export async function ensureSeed(institutionId) {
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
 * owned by the institution's teachers — never personal or archived classrooms.
 */
export function instClassroomsQuery(req, teacherIds, extra = {}) {
  return {
    workspaceId: String(req.admin.institutionId),
    ownerId: Array.isArray(teacherIds) ? { $in: teacherIds } : String(teacherIds),
    kind: { $ne: "group" },
    archived: { $ne: true },
    batchId: { $ne: null },
    ...extra,
  };
}
export async function adminContext(req, res, next) {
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
    // Suggested by Claude: system roles always carry their current default permissions
    // (new defaults reach HOD / FA right away, not only after the owner's next visit seeds them)
    const sysRole = role.system ? SYSTEM_ROLES.find((r) => r.key === role.key) : null;
    if (sysRole) role = { ...role, permissions: [...new Set([...(role.permissions || []), ...sysRole.permissions])] };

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

export const can = (perm) => (req, res, next) =>
  req.admin.perms.has(perm) ? next() : fail(res, 403, "Your role can't do this");

// Batches the current admin user may see
// Row-level rules live in services/adminScope.js
export const batchScope = (req) => batchFilter(req);


// Scoped helpers
export async function scopedTeacherSet(req) {
  const selfId = String(req.dbUser._id);
  if (req.admin.isAdvisorOnly) {
    // Suggested by Claude: only active (non-archived) advised classes count, same as the FA overview
    const batches = await Batch.find({ ...batchScope(req), archived: false }).select("advisorId teacherIds subjects.teacherId").lean();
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



export const cleanStudents = (list = []) => {
  const seen = new Set();
  return list
    .map((s) => (typeof s === "string" ? { email: s } : s))
    .map((s) => ({ name: String(s.name || "").trim(), email: String(s.email || "").trim().toLowerCase(), rollNo: String(s.rollNo || "").trim() }))
    .filter((s) => EMAIL_RE.test(s.email) && !seen.has(s.email) && seen.add(s.email));
};

// Upsert into the directory; existing names are filled, never blanked
export async function addToDirectory(req, list) {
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
export async function scopedGroupIds(req) {
  if (!req.admin.isAdvisorOnly) return null;
  const batches = await Batch.find(batchScope(req)).select("groupIds").lean();
  return [...new Set(batches.flatMap((b) => b.groupIds))];
}

export async function hodScopeData(req) {
  const iid = req.admin.institutionId;
  const dids = req.admin.hodDeptIds || [];
  const advised = { advisorId: String(req.dbUser._id) }; // Suggested by Claude: an HOD keeps the classes they advise, any department
  if (!dids.length) return { dids: [], batchFilter: { ...tenant(req), ...advised }, groupIds: [], emails: [] };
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
      advised,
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

export async function resolveBatchScope(req) {
  if (!req.admin.isHodOnly) return batchScope(req);
  const { batchFilter } = await hodScopeData(req);
  return batchFilter;
}


export const teacherSet = (req) => new Set(req.admin.institution.teachers.map((t) => t.userId));

export async function validGroupIds(req, ids = []) {
  const clean = [...new Set(ids.map(String))].filter(isId);
  const found = await StudentGroup.find({ _id: { $in: clean }, ownerId: instOwner(req.admin.institutionId), kind: "group" }).select("_id").lean();
  return found.map((g) => String(g._id));
}

// Adds groups (with member counts) and the de-duplicated student count
export async function withGroups(batches) {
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

export const pct = (s) => (s.maxScore > 0 ? Math.round((s.totalScore / s.maxScore) * 100) : null);
export const mean = (a) => (a.length ? Math.round(a.reduce((n, x) => n + x, 0) / a.length) : null);

export async function batchEmails(req, id) {
  const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: id }).select("name groupIds subjects").lean(); // Suggested by Claude: same scope as the class list (HOD)
  if (!batch) return null;
  const groups = await StudentGroup.find({ _id: { $in: batch.groupIds } }).select("members").lean();
  const people = new Map();
  groups.forEach((g) => g.members.forEach((m) => !people.has(m.email) && people.set(m.email, m.name)));
  return { batch, people };
}

// Suggested by Claude: the institution viva scope of ONE class — only docs and vivas of its subject
// classrooms (archived ones too, so results follow the subject when its teacher changes).
// A student's Personal vivas, another teacher's personal vivas or another institution's never count.
export async function classVivaScope(batch) {
  const iid = batch.institutionId
    ? String(batch.institutionId)
    : String((await Batch.findById(batch._id).select("institutionId").lean())?.institutionId || "");
  const none = { filter: null, subjectOfAssignment: new Map() };
  if (!iid) return none;
  const rooms = await StudentGroup.find({ batchId: String(batch._id), kind: { $ne: "group" }, workspaceId: iid }).select("_id subjectId").lean();
  if (!rooms.length) return none;
  const roomIds = rooms.map((r) => String(r._id));
  const subjectOfRoom = new Map(rooms.map((r) => [String(r._id), r.subjectId ? String(r.subjectId) : null]));
  const docIds = [...new Set((await ClassDocAssignment.find({ groupId: { $in: roomIds } }).select("fileId").lean()).map((a) => a.fileId).filter(isId))];
  const instDocs = docIds.length ? (await UserFile.find({ _id: { $in: docIds }, workspaceId: iid }).select("_id").lean()).map((f) => String(f._id)) : [];
  const vivas = await VivaAssignment.find({ workspaceId: iid, $or: [{ groupIds: { $in: roomIds } }, ...(instDocs.length ? [{ fileId: { $in: instDocs } }] : [])] }).select("_id groupIds").lean();
  const subjectOfAssignment = new Map(vivas.map((v) => [String(v._id), (v.groupIds || []).map((g) => subjectOfRoom.get(String(g))).find(Boolean) || null]));
  const or = [...(instDocs.length ? [{ fileId: { $in: instDocs } }] : []), ...(vivas.length ? [{ assignmentId: { $in: [...subjectOfAssignment.keys()] } }] : [])];
  return { filter: or.length ? { $or: or } : null, subjectOfAssignment };
}

// Viva results for a batch's students (shared by admin and teacher views)
export function buildTimeAnalytics(sessions = [], chats = []) {
  const DAY = 864e5;
  const now = Date.now();
  const dailyMap = new Map();
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY);
    const key = d.toISOString().slice(0, 10);
    const row = { date: key, vivas: 0, chats: 0 };
    dailyMap.set(key, row);
    return row;
  });

  const weakMap = new Map();
  for (const s of sessions) {
    const key = new Date(s.completedAt || s.createdAt).toISOString().slice(0, 10);
    if (dailyMap.has(key)) dailyMap.get(key).vivas++;
    (s.report?.weakTopics || []).forEach((t) => {
      if (t) weakMap.set(t, (weakMap.get(t) || 0) + 1);
    });
  }
  for (const c of chats) {
    const key = new Date(c.updatedAt || c.createdAt).toISOString().slice(0, 10);
    if (dailyMap.has(key)) dailyMap.get(key).chats++;
  }

  const weeklyTrend = Array.from({ length: 8 }, (_, i) => {
    const from = now - (8 - i) * 7 * DAY;
    const to = from + 7 * DAY;
    const vals = sessions
      .filter((s) => {
        const ms = +new Date(s.completedAt || s.createdAt);
        return ms >= from && ms < to;
      })
      .map(pct)
      .filter((v) => v != null);
    const label = i === 7 ? "This wk" : new Date(from).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return { label, avg: mean(vals) };
  });

  const weakTopics = [...weakMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([topic, count]) => ({ topic, count }));

  return { weeklyTrend, daily, weakTopics };
}

export async function batchPerformance(info) {
  const emails = [...info.people.keys()];
  const iid = info.batch.institutionId
    ? String(info.batch.institutionId)
    : String((await Batch.findById(info.batch._id).select("institutionId").lean())?.institutionId || "");
  const scope = await classVivaScope(info.batch); // Suggested by Claude: institution vivas of this class only
  const fourteenDaysAgo = new Date(Date.now() - 13 * 864e5);
  fourteenDaysAgo.setHours(0, 0, 0, 0);
  const [sessions, users] = await Promise.all([
    emails.length && scope.filter
      ? EvaluationSession.find({ ...scope.filter, userEmail: { $in: emails }, status: "completed", maxScore: { $gt: 0 } })
          .select("userEmail totalScore maxScore completedAt createdAt fileId report.weakTopics").sort({ completedAt: -1 }).limit(5000).lean()
      : Promise.resolve([]),
    emails.length ? User.find({ email: { $in: emails } }).select("_id").lean() : Promise.resolve([]),
  ]);
  const userIds = users.map((u) => String(u._id));
  const [files, chats] = await Promise.all([
    UserFile.find({ _id: { $in: [...new Set(sessions.map((s) => s.fileId))].filter(isId) } }).select("fileName").lean(),
    userIds.length && iid
      ? ChatSession.find({ userId: { $in: userIds }, workspaceId: iid, updatedAt: { $gte: fourteenDaysAgo } }).select("updatedAt").lean()
      : Promise.resolve([]),
  ]);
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
  const bands = { "85–100": 0, "70–84": 0, "50–69": 0, "Below 50": 0 };
  scored.forEach((s) => (s.avg >= 85 ? bands["85–100"]++ : s.avg >= 70 ? bands["70–84"]++ : s.avg >= 50 ? bands["50–69"]++ : bands["Below 50"]++));
  const { weeklyTrend, daily, weakTopics } = buildTimeAnalytics(sessions, chats);
  return {
    summary: {
      students: emails.length,
      attempted: scored.length,
      vivas: sessions.length,
      avg: scored.length ? Math.round(scored.reduce((n, s) => n + s.avg, 0) / scored.length) : null,
      bands,
    },
    weeklyTrend,
    daily,
    weakTopics,
    students,
    recent: sessions.slice(0, 15).map((s) => ({
      _id: s._id, email: s.userEmail, name: info.people.get(s.userEmail) || "", doc: fileName.get(String(s.fileId)) || "Viva",
      pct: Math.round((s.totalScore / s.maxScore) * 100), completedAt: s.completedAt,
    })),
  };
}

// Per-subject results for a class (viva sessions mapped to the subject whose doc they used)
export async function subjectBreakdown(batch, people, withSessions = false) {
  const subjects = batch.subjects || [];
  const emails = [...people.keys()];
  const scope = await classVivaScope(batch); // Suggested by Claude: institution vivas of this class only
  const sessions = emails.length && scope.filter ? await EvaluationSession.find({ ...scope.filter, userEmail: { $in: emails }, status: "completed", maxScore: { $gt: 0 } })
    .select("userEmail totalScore maxScore completedAt fileId assignmentId report.weakTopics").sort({ completedAt: -1 }).limit(5000).lean() : [];
  const fileIds = [...new Set(sessions.map((x) => String(x.fileId)))].filter(isId);
  const [subOf, files, tUsers, rooms] = await Promise.all([
    subjectOfFiles(batch, fileIds),
    withSessions ? UserFile.find({ _id: { $in: fileIds } }).select("fileName").lean() : [],
    User.find({ _id: { $in: subjects.map((x) => x.teacherId).filter(isId) } }).select("name email").lean(),
    StudentGroup.find({ batchId: String(batch._id), kind: { $ne: "group" }, archived: { $ne: true } }).select("_id subjectId ownerId").lean(),
  ]);
  const tName = new Map(tUsers.map((u) => [String(u._id), u.name || u.email]));
  const roomBySub = new Map(rooms.filter((r) => r.subjectId).map((r) => [String(r.subjectId), String(r._id)]));
  const fName = new Map(files.map((f) => [String(f._id), f.fileName]));
  const agg = new Map(subjects.map((x) => [String(x._id), { sum: 0, n: 0, students: new Set(), weak: {} }]));
  const perStudent = new Map();
  const cell = new Map(); // email|sid → {sum,n}
  for (const x of sessions) {
    // Suggested by Claude: a viva's subject is the subject classroom it was assigned to; else the doc's subject
    const sid = (x.assignmentId && scope.subjectOfAssignment.get(String(x.assignmentId))) || subOf.get(String(x.fileId));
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
        _id: String(x._id), classroomId: roomBySub.get(String(x._id)) || null, subject: x.subject, subjectCode: x.subjectCode || "", teacher: tName.get(x.teacherId) || "", teacherId: x.teacherId,
        credits: x.credits ?? null, hoursPerWeek: x.hoursPerWeek ?? null, startDate: x.startDate || null, endDate: x.endDate || null,
        vivas: a.n, attempted: a.students.size, avg: a.n ? Math.round(a.sum / a.n) : null,
        weakTopics: Object.entries(a.weak).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([t]) => t),
      };
    }),
    sessions: withSessions ? sessions.map((x) => ({
      _id: x._id, subjectId: (x.assignmentId && scope.subjectOfAssignment.get(String(x.assignmentId))) || subOf.get(String(x.fileId)) || null, doc: fName.get(String(x.fileId)) || "Viva",
      pct: Math.round((x.totalScore / x.maxScore) * 100), completedAt: x.completedAt, weakTopics: x.report?.weakTopics || [],
    })) : [],
  };
}


export async function syncInstitutionalRoles(institutionId) {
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
  for (const m of existingMembers) {
    if (autoRoleIds.has(String(m.roleId)) && !teacherByEmail.has(m.email.toLowerCase())) {
      mOps.push(AdminMember.deleteOne({ _id: m._id }));
    }
  }
  if (mOps.length) await Promise.all(mOps);
}


/**
 * Suggested by Claude: fully detach a teacher from an institution.
 * Clears membership, class/course assignments, advisor + HOD posts, archives their assigned
 * classrooms and re-syncs admin roles, so a removed HOD/FA loses Admin Panel access at once.
 */
export async function detachTeacher(institutionId, userId) {
  const iid = institutionId;
  const uid = String(userId);
  await Institution.updateOne({ _id: iid }, { $pull: { teachers: { userId: uid } } });
  await Promise.all([
    Batch.updateMany({ institutionId: iid }, { $pull: { teacherIds: uid } }),
    Batch.updateMany({ institutionId: iid, advisorId: uid }, { $set: { advisorId: null } }),
    Batch.updateMany(
      { institutionId: iid, "subjects.teacherId": uid },
      { $set: { "subjects.$[s].teacherId": "" } },
      { arrayFilters: [{ "s.teacherId": uid }] }
    ),
    Department.updateMany({ institutionId: iid, hodId: uid }, { $set: { hodId: null } }),
  ]);
  await syncAssignedClassrooms(iid, uid); // no batches left → archives their assigned classrooms
  await syncInstitutionalRoles(iid);
  const user = isId(uid) ? await User.findById(uid).select("email").lean() : null;
  if (user?.email) {
    const autoRoles = await AdminRole.find({ institutionId: iid, key: { $in: ["hod", "faculty_advisor"] } }).select("_id").lean();
    await AdminMember.deleteMany({ institutionId: iid, email: user.email.toLowerCase(), roleId: { $in: autoRoles.map((r) => r._id) } });
  }
  const other = await Institution.findOne({ _id: { $ne: iid }, "teachers.userId": uid }).select("_id").lean();
  await User.updateOne({ _id: uid, institutionId: iid, role: "teacher" }, { institutionId: other?._id || null });
  invalidateUserCache(uid);
  invalidateTeacherPolicy(uid);
  invalidateWorkspaceCache(uid);
}

/**
 * Suggested by Claude: after a group's members change (or it is deleted), refresh the rosters of
 * every teacher classroom built from the classes that use those groups.
 */
export async function resyncGroupClassrooms(institutionId, groupIds = []) {
  const ids = [...new Set(groupIds.map(String))];
  if (!ids.length) return;
  const batches = await Batch.find({ institutionId, archived: false, groupIds: { $in: ids } }).select("teacherIds subjects.teacherId").lean();
  const teachers = new Set(batches.flatMap((b) => [...(b.teacherIds || []), ...(b.subjects || []).map((x) => x.teacherId).filter(Boolean)]));
  await Promise.all([...teachers].map((tid) => syncAssignedClassrooms(institutionId, tid)));
}
