/**
 * assignmentRoutes.js — viva assignments (mounted under /api, behind verifyToken)
 *
 *   GET    /evaluation/assignments?fileId=        owner: all for file (+ stats) · student: mine
 *   POST   /evaluation/assignments                owner: { fileId, sectionId, title?, emails?, groupIds?, count?, difficulty? }
 *   PATCH  /evaluation/assignments/:id            owner: edit settings / students (applies to new attempts)
 *   DELETE /evaluation/assignments/:id            owner
 *   GET    /evaluation/assignments/:id/results    owner: every attempt with transcripts + scores
 *   POST   /evaluation/assignments/:id/start      student: start an attempt → viva session
 */
import express from "express";
import { notify, actorName } from "../services/notify.js";
import mongoose from "mongoose";
import UserFile from "../models/userFile.js";
import PermissionSection from "../models/permissionSection.js";
import StudentGroup from "../models/studentGroup.js";
import VivaAssignment from "./vivaAssignment.js";
import EvaluationSession from "./evaluationSession.js";
import { paginate } from "../middleware/paginate.js";
import { generateVivaQuestions, startViva, publicView, finishViva } from "./evaluation.js";
import { getLiveState } from "./liveViva.js";

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isId = (id) => mongoose.isValidObjectId(id);
const me = (req) => ({ userId: String(req.user.userId), email: String(req.user?.email || "").toLowerCase() });

const fail = (res, err, fallback) => {
  console.error("[assignments]", err.message);
  res.status(err.status || 500).json({ success: false, message: err.status ? err.message : fallback });
};

const clampCount = (c) => Math.min(Math.max(Number(c) || 5, 1), 10);
const clampTime = (t) => Math.min(Math.max(Number(t) || 90, 20), 300);
const cleanDifficulty = (d) => (["easy", "medium", "hard"].includes(d) ? d : "medium");

/** emails (array or "a, b; c") + owner's groups → unique lowercase email list */
async function collectStudents(emails, groupIds, ownerId) {
  const set = new Set(
    (Array.isArray(emails) ? emails : String(emails || "").split(/[\s,;]+/))
      .map((e) => String(e).trim().toLowerCase())
      .filter((e) => EMAIL_RE.test(e))
  );
  const validGroupIds = (Array.isArray(groupIds) ? groupIds : []).filter(isId);
  if (validGroupIds.length) {
    const groups = await StudentGroup.find({ _id: { $in: validGroupIds }, ownerId }).select("members").lean();
    groups.forEach((g) => g.members.forEach((m) => m.email && set.add(m.email.toLowerCase())));
  }
  return { emails: [...set], groupIds: validGroupIds };
}

async function sectionTitleOf(fileId, sectionId) {
  if (!sectionId) return "";
  if (!isId(sectionId)) throw Object.assign(new Error("Invalid sectionId"), { status: 400 });
  const sec = await PermissionSection.findOne({ _id: sectionId, fileId: String(fileId) }).select("title").lean();
  if (!sec) throw Object.assign(new Error("Section not found"), { status: 404 });
  return sec.title || "";
}

async function ownsFile(fileId, userId) {
  if (!isId(fileId)) return false;
  const f = await UserFile.findById(fileId).select("userId").lean();
  return !!f && String(f.userId) === String(userId);
}

// ── List ─────────────────────────────────────────────────────────────────────
router.get("/evaluation/assignments", paginate("assignments"), async (req, res) => {
  try {
    const { userId, email } = me(req);
    const { fileId } = req.query;
    if (!fileId) return res.status(400).json({ success: false, message: "fileId required" });

    const isOwner = await ownsFile(fileId, userId);
    const filter = isOwner ? { fileId: String(fileId) } : { fileId: String(fileId), studentEmails: email };
    const list = await VivaAssignment.find(filter).sort({ createdAt: -1 }).lean();
    const ids = list.map((a) => String(a._id));

    // attempt stats: owner → across all students, student → own attempts
    const match = { assignmentId: { $in: ids }, ...(isOwner ? {} : { userId }) };
    const stats = await EvaluationSession.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$assignmentId",
          attempts: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          students: { $addToSet: "$userId" },
          bestScore: { $max: { $cond: [{ $eq: ["$status", "completed"] }, "$totalScore", null] } },
          maxScore: { $max: "$maxScore" },
          lastSessionId: { $last: "$_id" },
          lastStatus: { $last: "$status" },
        },
      },
    ]);
    const byId = new Map(stats.map((s) => [s._id, s]));

    const assignments = list.map((a) => {
      const s = byId.get(String(a._id));
      return {
        _id: String(a._id),
        title: a.title,
        sectionId: a.sectionId,
        sectionTitle: a.sectionTitle,
        count: a.count,
        difficulty: a.difficulty,
        answerTimeSec: a.answerTimeSec || 90,
        createdAt: a.createdAt,
        studentCount: isOwner ? a.studentEmails.length : undefined,
        studentEmails: isOwner ? a.studentEmails : undefined,
        stats: {
          attempts: s?.attempts || 0,
          completed: s?.completed || 0,
          studentsAttempted: s?.students?.length || 0,
          bestScore: s?.bestScore ?? null,
          maxScore: s?.maxScore ?? a.count * 10,
          inProgressSessionId: s?.lastStatus === "in_progress" ? String(s.lastSessionId) : null,
        },
      };
    });

    res.json({ success: true, isOwner, assignments });
  } catch (err) {
    fail(res, err, "Could not load assignments");
  }
});

// ── Preview questions (fixed mode): teacher generates, edits, then saves them on the viva ──
// Body: { fileId, sectionIds[], count, difficulty } → { questions: [{ topicTitle, parentTopic, question, referenceAnswer, keyPoints[], sourceExcerpt }] }
router.post("/evaluation/assignments/generate-questions", async (req, res) => {
  try {
    const { userId } = me(req);
    const { fileId, sectionIds = [], count, difficulty } = req.body || {};
    if (!(await ownsFile(fileId, userId))) return res.status(403).json({ success: false, message: "Only the owner can do this" });
    if (!Array.isArray(sectionIds) || !sectionIds.length) return res.status(400).json({ success: false, message: "Pick at least one section" });
    const questions = await generateVivaQuestions({ userId, fileId, sectionIds: sectionIds.map(String), count: clampCount(count), difficulty: cleanDifficulty(difficulty), accessUserId: userId });
    res.json({ success: true, questions });
  } catch (err) {
    console.error("POST /evaluation/assignments/generate-questions:", err.message);
    res.status(err.status || 500).json({ success: false, message: err.status ? err.message : "Couldn't generate questions" });
  }
});

// ── Create ───────────────────────────────────────────────────────────────────
router.post("/evaluation/assignments", async (req, res) => {
  try {
    const { userId } = me(req);
    const { fileId, sectionId, title, emails = [], groupIds = [], count, difficulty, answerTimeSec, dueAt } = req.body || {};
    if (!(await ownsFile(fileId, userId))) return res.status(403).json({ success: false, message: "Only the owner can assign" });

    // A viva must cover at least one section (no "whole doc")
    const sectionIds = [...new Set([...(Array.isArray(req.body?.sectionIds) ? req.body.sectionIds : []), ...(sectionId ? [sectionId] : [])].map(String))];
    if (!sectionIds.length) return res.status(400).json({ success: false, message: "Pick at least one section" });
    const titles = [];
    for (const sid of sectionIds) titles.push(await sectionTitleOf(fileId, sid));
    const sectionTitle = titles.length > 2 ? `${titles[0]} + ${titles.length - 1} more` : titles.join(" + ");

    // fixed mode: the teacher's reviewed questions (same for every student)
    const questionMode = req.body?.questionMode === "fixed" ? "fixed" : "random";
    const fixedQs = questionMode === "fixed"
      ? (Array.isArray(req.body?.questions) ? req.body.questions : [])
          .map((q) => ({
            topicTitle: String(q?.topicTitle || "").slice(0, 80), parentTopic: String(q?.parentTopic || "").slice(0, 200),
            question: String(q?.question || "").trim().slice(0, 1000), referenceAnswer: String(q?.referenceAnswer || "").slice(0, 3000),
            keyPoints: (Array.isArray(q?.keyPoints) ? q.keyPoints : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 12),
            sourceExcerpt: String(q?.sourceExcerpt || "").slice(0, 4000),
          }))
          .filter((q) => q.question).slice(0, 10)
      : [];
    if (questionMode === "fixed" && !fixedQs.length) return res.status(400).json({ success: false, message: "Generate or write at least one question" });
    const students = await collectStudents(emails, groupIds, userId);
    if (!students.emails.length) return res.status(400).json({ success: false, message: "Add at least one student or group" });

    const a = await VivaAssignment.create({
      ownerId: userId,
      fileId: String(fileId),
      sectionId: sectionIds[0],
      sectionIds,
      sectionTitle,
      questionMode,
      questions: fixedQs,
      title: String(title || "").trim() || `Viva: ${sectionTitle || "Whole book"}`,
      count: questionMode === "fixed" ? fixedQs.length : clampCount(count),
      difficulty: cleanDifficulty(difficulty),
      answerTimeSec: clampTime(answerTimeSec),
      groupIds: students.groupIds,
      studentEmails: students.emails,
      dueAt: dueAt && !isNaN(new Date(dueAt)) ? new Date(dueAt) : null,
    });

    const by = await actorName(userId);
    await notify(students.emails, {
      type: "viva_assigned", actorName: by,
      title: `New viva: ${a.title}`,
      body: `${a.count} questions · ${a.difficulty}${sectionTitle ? ` · ${sectionTitle}` : ""}${a.dueAt ? ` · due ${a.dueAt.toDateString()}` : ""}`,
      link: "/student", data: { assignmentId: String(a._id), fileId: String(fileId) },
    });
    res.json({ success: true, assignment: { _id: String(a._id), title: a.title, studentCount: students.emails.length } });
  } catch (err) {
    fail(res, err, "Could not create assignment");
  }
});

// ── Edit ─────────────────────────────────────────────────────────────────────
router.patch("/evaluation/assignments/:id", async (req, res) => {
  try {
    const { userId } = me(req);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
    const a = await VivaAssignment.findOne({ _id: req.params.id, ownerId: userId });
    if (!a) return res.status(404).json({ success: false, message: "Assignment not found" });

    const b = req.body || {};
    if (b.title !== undefined) a.title = String(b.title).trim() || a.title;
    if (b.count !== undefined) a.count = clampCount(b.count);
    if (b.difficulty !== undefined) a.difficulty = cleanDifficulty(b.difficulty);
    if (b.answerTimeSec !== undefined) a.answerTimeSec = clampTime(b.answerTimeSec);
    if (b.dueAt !== undefined) a.dueAt = b.dueAt && !isNaN(new Date(b.dueAt)) ? new Date(b.dueAt) : null;
    if (b.reviewed !== undefined) a.reviewedAt = b.reviewed ? new Date() : null;
    // edit the fixed question set (same-for-everyone vivas). Attempts already started keep their copy.
    if (b.questions !== undefined) {
      if (a.questionMode !== "fixed") return res.status(400).json({ success: false, message: "This viva generates random questions per student" });
      const qs = (Array.isArray(b.questions) ? b.questions : []).map((q) => ({
        topicTitle: String(q?.topicTitle || "").slice(0, 80), parentTopic: String(q?.parentTopic || "").slice(0, 200),
        question: String(q?.question || "").trim().slice(0, 1000), referenceAnswer: String(q?.referenceAnswer || "").slice(0, 3000),
        keyPoints: (Array.isArray(q?.keyPoints) ? q.keyPoints : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 12),
        sourceExcerpt: String(q?.sourceExcerpt || "").slice(0, 4000),
      })).filter((q) => q.question).slice(0, 10);
      if (!qs.length) return res.status(400).json({ success: false, message: "Keep at least one question" });
      a.questions = qs;
      a.count = qs.length;
    }
    if (b.sectionId !== undefined) {
      a.sectionTitle = await sectionTitleOf(a.fileId, b.sectionId);
      a.sectionId = b.sectionId || null;
    }
    if (b.emails !== undefined || b.groupIds !== undefined) {
      const students = await collectStudents(b.emails ?? [], b.groupIds ?? [], userId);
      if (!students.emails.length) return res.status(400).json({ success: false, message: "Add at least one student or group" });
      a.studentEmails = students.emails;
      a.groupIds = students.groupIds;
    }
    await a.save();
    res.json({ success: true });
  } catch (err) {
    fail(res, err, "Could not update assignment");
  }
});

// ── Delete ───────────────────────────────────────────────────────────────────
router.delete("/evaluation/assignments/:id", async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
    const r = await VivaAssignment.deleteOne({ _id: req.params.id, ownerId: me(req).userId });
    if (!r.deletedCount) return res.status(404).json({ success: false, message: "Assignment not found" });
    res.json({ success: true });
  } catch (err) {
    fail(res, err, "Could not delete assignment");
  }
});

// ── Owner review ─────────────────────────────────────────────────────────────
// Teacher live monitor: what the student is seeing/saying right now (poll every ~2s).
router.get("/evaluation/assignments/:id/live/:sessionId", async (req, res) => {
  try {
    if (!isId(req.params.id) || !isId(req.params.sessionId)) return res.status(400).json({ success: false, message: "Invalid id" });
    const a = await VivaAssignment.findOne({ _id: req.params.id, ownerId: me(req).userId }).select("_id").lean();
    if (!a) return res.status(404).json({ success: false, message: "Assignment not found" });
    const s = await EvaluationSession.findOne({ _id: req.params.sessionId, assignmentId: String(a._id) });
    if (!s) return res.status(404).json({ success: false, message: "Attempt not found" });
    const l = getLiveState(s._id);
    const stale = !l || Date.now() - l.updatedAt > 5 * 60 * 1000;
    res.json({
      success: true,
      session: { ...publicView(s), userEmail: s.userEmail || "", tabSwitches: s.tabSwitches || 0, fullscreenExits: s.fullscreenExits || 0, startedAt: s.createdAt },
      live: l ? { ...l, connected: l.connected && !stale } : { connected: false, phase: s.status === "completed" ? "completed" : "ready", caption: "", examiner: "", lastEvaluated: null, events: [] },
    });
  } catch (err) {
    fail(res, err, "Could not load live view");
  }
});

router.get("/evaluation/assignments/:id/results", async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
    const a = await VivaAssignment.findOne({ _id: req.params.id, ownerId: me(req).userId }).lean();
    if (!a) return res.status(404).json({ success: false, message: "Assignment not found" });

    const sessions = await EvaluationSession.find({ assignmentId: String(a._id) }).sort({ createdAt: -1 }).lean();
    const attempts = sessions.map((s) => {
      const l = s.status === "in_progress" ? getLiveState(s._id) : null;
      const connected = !!(l && l.connected && Date.now() - l.updatedAt <= 5 * 60 * 1000);
      return {
        sessionId: String(s._id),
        userEmail: String(s.userEmail || "").toLowerCase(),
        status: s.status,
        connected,
        totalScore: s.totalScore ?? 0,
      maxScore: s.maxScore || (s.questions?.length || a.count || 5) * 10,
      fullscreenExits: s.fullscreenExits || 0,
      tabSwitches: s.tabSwitches || 0,
      startedAt: s.createdAt,
      completedAt: s.completedAt,
      report: s.report || null,
      questions: s.questions.map((q) => ({
        topic: q.topicTitle,
        question: q.question,
        referenceAnswer: q.referenceAnswer,
        transcript: q.transcript,
        score: q.score,
        verdict: q.verdict,
        feedback: q.feedback,
        missingPoints: q.missingPoints,
      })),
    };
    });

    const attempted = new Set(attempts.map((s) => s.userEmail).filter(Boolean));
    // configuration shown on the viva's detail page
    const ids = a.sectionIds?.length ? a.sectionIds : (a.sectionId ? [a.sectionId] : []);
    const [file, secs, groups] = await Promise.all([
      UserFile.findById(a.fileId).select("fileName").lean(),
      ids.length ? PermissionSection.find({ _id: { $in: ids } }).select("title pageStart pageEnd").lean() : [],
      (a.groupIds || []).length ? StudentGroup.find({ _id: { $in: a.groupIds } }).select("name kind members").lean() : [],
    ]);
    const allEmails = [...new Set([
      ...(a.studentEmails || []).map((e) => String(e).toLowerCase()),
      ...groups.flatMap((g) => (g.members || []).map((m) => String(m.email || "").toLowerCase())),
      ...attempts.map((s) => s.userEmail),
    ].filter(Boolean))];
    res.json({
      success: true,
      assignment: {
        _id: String(a._id), title: a.title, sectionTitle: a.sectionTitle, count: a.count,
        difficulty: a.difficulty, answerTimeSec: a.answerTimeSec || 90, fileId: a.fileId, studentEmails: allEmails,
        fileName: file?.fileName || "", dueAt: a.dueAt, createdAt: a.createdAt, questionMode: a.questionMode || "random",
        sections: secs.map((x) => ({ _id: String(x._id), title: x.title, pageStart: x.pageStart, pageEnd: x.pageEnd })),
        groups: groups.map((g) => ({ _id: String(g._id), name: g.name, kind: g.kind || "classroom" })),
        questions: (a.questions || []).map((q) => ({ question: q.question, topicTitle: q.topicTitle, parentTopic: q.parentTopic, referenceAnswer: q.referenceAnswer, sourceExcerpt: q.sourceExcerpt, keyPoints: q.keyPoints || [] })),
      },
      notStarted: allEmails.filter((e) => !attempted.has(e)),
      attempts,
    });
  } catch (err) {
    fail(res, err, "Could not load results");
  }
});

// ── Student starts an attempt ────────────────────────────────────────────────
router.post("/evaluation/assignments/:id/start", async (req, res) => {
  try {
    const { userId, email } = me(req);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
    const a = await VivaAssignment.findById(req.params.id).lean();
    if (!a) return res.status(404).json({ success: false, message: "Assignment not found" });

    const isOwner = a.ownerId === userId; // owner may test-run their own assignment
    const inClass = a.studentEmails.includes(email) || await StudentGroup.exists({
      "members.email": email,
      $or: [{ _id: { $in: (a.groupIds || []).filter(isId) } }, { linkedGroups: { $in: a.groupIds || [] } }],
    });
    if (!isOwner && !inClass) {
      return res.status(403).json({ success: false, message: "This viva is not assigned to you" });
    }

    // resume an unfinished attempt instead of creating a new one (unless disconnected > 2 mins)
    const open = await EvaluationSession.findOne({ assignmentId: String(a._id), userId, status: "in_progress" });
    if (open) {
      if (open.lastDisconnectedAt && Date.now() - new Date(open.lastDisconnectedAt).getTime() > 2 * 60 * 1000) {
        await finishViva(open);
        return res.json({ success: true, resumed: false, expired: true, session: publicView(open) });
      }
      return res.json({ success: true, resumed: true, session: publicView(open) });
    }

    const session = await startViva({
      userId,
      userEmail: email,
      fileId: a.fileId,
      sectionId: a.sectionId,
      sectionIds: a.sectionIds?.length ? a.sectionIds : (a.sectionId ? [a.sectionId] : []),
      presetQuestions: a.questionMode === "fixed" ? a.questions : null,
      count: a.count,
      difficulty: a.difficulty,
      answerTimeSec: a.answerTimeSec || 90,
      assignmentId: String(a._id),
      accessUserId: a.ownerId,
    });
    res.json({ success: true, resumed: false, session: publicView(session) });
  } catch (err) {
    fail(res, err, "Could not start viva");
  }
});

// POST /api/evaluation/sessions/:sessionId/end — student manually ends an in-progress viva
router.post("/evaluation/sessions/:sessionId/end", async (req, res) => {
  try {
    const { userId } = me(req);
    if (!isId(req.params.sessionId)) return res.status(400).json({ success: false, message: "Invalid id" });
    const session = await EvaluationSession.findOne({ _id: req.params.sessionId, userId });
    if (!session) return res.status(404).json({ success: false, message: "Session not found" });
    if (session.status === "in_progress") {
      session.activityLog = [...(session.activityLog || []), { text: "Session ended by student", at: new Date() }].slice(-100);
      await finishViva(session);
    }
    res.json({ success: true, session: publicView(session) });
  } catch (err) {
    fail(res, err, "Could not end viva");
  }
});

export default router;
