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

/* ---------------- Usage (institution-wide, by batch and by teacher) ---------------- */

router.get("/admin/usage", can("dashboard.view"), wrap(async (req, res) => {
  const { days, from, to } = rangeFrom(req.query.days);
  const inst = req.admin.institution;
  const [batches, allowedTeachers] = await Promise.all([
    Batch.find({ ...(await resolveBatchScope(req)), archived: false }).select("name code advisorId teacherIds groupIds").lean(),
    req.admin.isAdvisorOnly || req.admin.isHodOnly ? scopedTeacherSet(req) : null,
  ]);
  const teacherIds = allowedTeachers ? [...allowedTeachers] : inst.teachers.map((t) => t.userId);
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
    // Suggested by Claude: HOD / FA only count their own AI questions, not the whole institution's
    { $match: { institutionId: req.admin.institutionId, ...(req.admin.isHodOnly || req.admin.isAdvisorOnly ? { userId: String(req.dbUser._id) } : {}) } },
    { $unwind: "$messages" },
    { $match: { "messages.role": "user", "messages.at": { $gte: from, $lte: to } } },
    { $count: "n" },
  ]);
  res.json({ success: true, ...usage, aiQuestions: aiQuestions[0]?.n || 0 });
}));

router.get("/admin/batches/:id/usage", can("batches.view"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const batch = await Batch.findOne({ _id: req.params.id, ...(await resolveBatchScope(req)) }).select("name advisorId teacherIds groupIds subjects").lean(); // Suggested by Claude: same scope as the class list (HOD)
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

const aiCache = new Map(); // userId → { at, text }

// Institution-wide facts the assistant may use, limited by this admin's scope (advisors: their batches only)
async function buildAdminContext(req) {
  const key = String(req.dbUser._id);
  const hit = aiCache.get(key);
  if (hit && hit.at > Date.now() - 60_000) return hit.text;

  const inst = req.admin.institution;
  const iid = req.admin.institutionId;
  const tName = new Map(inst.teachers.map((t) => [t.userId, t.name || t.email]));
  const batches = await Batch.find({ ...(await resolveBatchScope(req)), archived: false }).select("name code year advisorId teacherIds groupIds").lean(); // Suggested by Claude: HOD sees dept-linked classes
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
      `### ${b.name}${b.code ? ` [${b.code}]` : ""}${b.year ? ` · ${b.year}` : ""}`,
      `- Advisor: ${tName.get(b.advisorId) || "none"} · Teachers: ${b.teacherIds.map((id) => tName.get(id)).filter(Boolean).join(", ") || "none"}`,
      `- Groups: ${b.groupIds.map((id) => gById.get(id)?.name).filter(Boolean).join(", ") || "none"} · Students: ${perf.summary.students}`,
      `- Viva average: ${perf.summary.avg ?? "n/a"}% · attempted ${perf.summary.attempted}/${perf.summary.students} · vivas completed ${perf.summary.vivas}`,
      `- Score bands: ${Object.entries(perf.summary.bands).map(([k, v]) => `${k}%: ${v}`).join(", ")}`,
      `- Lowest: ${sorted.slice(0, 5).map((s) => `${s.name || s.email} ${s.avg}%`).join(", ") || "n/a"}`,
      `- Highest: ${sorted.slice(-5).reverse().map((s) => `${s.name || s.email} ${s.avg}%`).join(", ") || "n/a"}`,
      `- Common weak topics: ${topWeak.join(", ") || "n/a"}`,
      `- Not attempted any viva (${notTried.length}): ${notTried.slice(0, 25).join(", ")}${notTried.length > 25 ? "…" : ""}`
    );
  }

  // Teachers
  // Suggested by Claude: HOD gets only their department's teachers (was: whole institution)
  const teacherIds = req.admin.isAdvisorOnly
    ? [...new Set(batches.flatMap((b) => b.teacherIds))]
    : req.admin.isHodOnly ? [...(await scopedTeacherSet(req))] : inst.teachers.map((t) => t.userId);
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
    lines.push(`- ${tName.get(id) || id}: batches ${inBatches.join(", ") || "none"} · ${cls.length} classrooms · ${studs.size} students · ${vivas.filter((v) => v.ownerId === id).length} vivas raised (${done.length} completions, avg ${avg ?? "n/a"}%) · ${hws.filter((h) => h.ownerId === id).length} assignments`);
  }

  // Enrolment (not for advisors)
  if (!req.admin.isAdvisorOnly) {
    // Suggested by Claude: HOD enrolment is limited to their department (was: institution-wide)
    const hod = req.admin.isHodOnly ? await hodScopeData(req) : null;
    const dirQ = hod
      ? { institutionId: iid, $or: [{ departmentId: { $in: hod.dids } }, ...(hod.emails.length ? [{ email: { $in: hod.emails } }] : [])] }
      : { institutionId: iid };
    const [total, invited, pendingReq, instGroups] = await Promise.all([
      InstitutionStudent.countDocuments(dirQ),
      InstitutionStudent.countDocuments({ ...dirQ, status: "invited" }),
      hod ? Promise.resolve(null) : JoinRequest.countDocuments({ institutionId: iid, kind: { $ne: "teacher" }, status: "pending" }),
      StudentGroup.find({ ownerId: instOwner(iid), kind: "group", ...(hod ? { _id: { $in: hod.groupIds } } : {}) }).select("name members").lean(),
    ]);
    const grouped = new Set(instGroups.flatMap((g) => g.members.map((m) => m.email)));
    const ungrouped = await InstitutionStudent.countDocuments({ ...dirQ, email: { $nin: [...grouped] } });
    lines.push(
      `\n## Enrolment`,
      `- Students in list: ${total} · invited (not signed in): ${invited} · not in any group: ${ungrouped} ${pendingReq == null ? "" : ` · pending join requests: ${pendingReq}`}`,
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
5. If the data needed isn't there yet (e.g. no batches or no completed vivas), don't just apologise: say so in one line, then share what does exist (counts of students, groups, teachers, batches) and the exact next step in the admin panel (e.g. "Batches → New batch, then assign groups").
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

// POST /api/admin/ai/chat  body: { chatId?, message } → Server-Sent Events:
//   {type:"chat", chatId, title} · {type:"status", text} · {type:"text", text} · {type:"done"} · {type:"error", message}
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


export default router;
