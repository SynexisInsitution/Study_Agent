import mongoose from "mongoose";
import express from "express";
import User from "../models/user.js";
import UserFile from "../models/userFile.js";
import StudentGroup from "../models/studentGroup.js";
import SectionGrant from "../models/sectionGrant.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import PermissionSection from "../models/permissionSection.js";
import Topic from "../models/topic.js";
import ChatSession from "../models/chatSession.js";
import ChatMessage from "../models/chatMessage.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import { requireRole } from "../middleware/requireRole.js";
import { Batch, Department, InstitutionStudent, instOwner } from "../models/adminConfig.js";
import { syncAssignedClassrooms } from "../services/assignedClasses.js";
import { Institution } from "../models/institution.js";
import Notification from "../models/notification.js";
import { notify, actorName } from "../services/notify.js";
import { askJSON } from "../evaluation/evaluation.js";
import { getLiveState } from "../evaluation/liveViva.js";
import { matchQ, paginate, pageParams, pageMeta } from "../middleware/paginate.js";
import { conceptLabelsPrompt } from "../evaluation/prompts.js";

/**
 * Old vivas tagged each question with its broad outline heading (often the PDF
 * title). Relabel up to `limit` of them with the specific concept tested, once,
 * and keep the heading as parentTopic. Safe to call on every request.
 */
// Runs in the background so dashboard GETs never wait on LLM calls.
// The in-flight flag stops overlapping runs from relabelling the same sessions twice.
let relabelRunning = false;
function ensureConceptLabels(fileIds, limit = 15) {
  if (!fileIds.length || relabelRunning) return;
  relabelRunning = true;
  relabelConcepts(fileIds, limit)
    .catch((e) => console.error("concept relabel failed:", e.message))
    .finally(() => { relabelRunning = false; });
}

async function relabelConcepts(fileIds, limit) {
  const stale = await EvaluationSession.find({ fileId: { $in: fileIds }, "questions.0": { $exists: true }, questions: { $elemMatch: { parentTopic: null } } }).limit(limit);
  for (const sess of stale) {
    const todo = sess.questions.filter((q) => !q.parentTopic);
    try {
      const out = await askJSON(conceptLabelsPrompt({ questions: todo.map((q) => ({ topic: q.topicTitle, question: q.question })) }), 0.2);
      const names = Array.isArray(out?.concepts) ? out.concepts : [];
      todo.forEach((q, i) => {
        q.parentTopic = q.topicTitle || "General";
        const c = String(names[i] || "").trim().slice(0, 80);
        if (c) q.topicTitle = c;
      });
      sess.markModified("questions");
      await sess.save();
    } catch (e) {
      console.error("concept relabel failed:", e.message);
      return; // try again on a later request
    }
  }
}

const router = express.Router();
const pct = (score, max) => (max > 0 ? Math.round((score / max) * 100) : null);
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * GET /api/teacher/invites — every class invitation this teacher sent, one row
 * per (student, classroom) with the latest status. A student in 3 classes has 3 rows.
 */
router.get("/teacher/invites", paginate("invites"), requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const classes = await StudentGroup.find({ ownerId: String(req.user.userId), kind: { $ne: "group" } }).select("name members archived").lean();
    const byId = new Map(classes.map((c) => [String(c._id), c]));
    const notes = await Notification.find({ type: "class_invite", "data.groupId": { $in: [...byId.keys()] } }).sort({ createdAt: -1 }).lean();
    const seen = new Set();
    const rows = [];
    for (const n of notes) {
      const gid = String(n.data?.groupId);
      const key = `${n.email}|${gid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = byId.get(gid);
      const m = c.members.find((x) => x.email === n.email);
      if (!m) continue; // removed from class since
      rows.push({ email: n.email, name: m.name || "", classId: gid, className: c.name, archived: !!c.archived, status: n.status || "pending", sentAt: n.createdAt, respondedAt: n.status && n.status !== "pending" ? n.updatedAt : null });
    }
    const emails = [...new Set(rows.map((r) => r.email))];
    const users = await User.find({ email: { $in: emails } }).select("email name").lean();
    const hasAccount = new Map(users.map((u) => [String(u.email || "").toLowerCase(), u.name]));
    rows.forEach((r) => {
      const em = String(r.email || "").toLowerCase();
      r.hasAccount = hasAccount.has(em) || r.status === "accepted";
      if (!r.name) r.name = hasAccount.get(em) || "";
    });
    res.json({ success: true, invites: rows });
  } catch (err) {
    console.error("invites:", err);
    res.status(500).json({ success: false, message: "Failed to load invitations" });
  }
});

/** POST /api/teacher/invites/resend { email, classId } — re-send a pending/declined invite. */
router.post("/teacher/invites/resend", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    const c = await StudentGroup.findOne({ _id: req.body?.classId, ownerId: String(req.user.userId), kind: { $ne: "group" } }).lean();
    if (!c || !c.members.some((m) => m.email === email)) return res.status(404).json({ success: false, message: "Student isn't in that classroom" });
    await Notification.deleteMany({ email, type: "class_invite", "data.groupId": String(c._id), status: "pending" });
    const by = await actorName(req.user.userId);
    await notify([email], { type: "class_invite", status: "pending", actorName: by, title: `${by} invited you to join ${c.name}`, body: c.description || "", link: "/student", data: { groupId: String(c._id), groupName: c.name } });
    res.json({ success: true });
  } catch (err) {
    console.error("resend invite:", err);
    res.status(500).json({ success: false, message: "Failed to resend" });
  }
});

/**
 * GET /api/teacher/students/:email
 * Everything a teacher can see about one of THEIR students: classrooms, docs
 * (with granted sections), viva results, per-doc and per-topic performance,
 * assignments and chat activity. Only data tied to this teacher is returned.
 */
router.get("/teacher/students/:email", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const email = String(req.params.email || "").trim().toLowerCase();

    const groups = await StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId, "members.email": email }).select("name members archived").lean();
    const groupIds = groups.map((g) => String(g._id));
    const classAssigns = groupIds.length
      ? await ClassDocAssignment.find({ detachedAt: null, groupId: { $in: groupIds } }).select("fileId groupId").lean()
      : [];
    const classFileIds = [...new Set(classAssigns.map((a) => a.fileId).filter((id) => mongoose.isValidObjectId(id)))];
    const files = await UserFile.find({
      userId: teacherId,
      $or: [{ assignedTo: email }, ...(classFileIds.length ? [{ _id: { $in: classFileIds } }] : [])],
    }).select("fileName uploadedAt").lean();

    // Institution classes (batches) this teacher teaches or advises that contain this student
    let assignedClasses = [];
    if (req.workspace) {
      const batches = await Batch.find({ institutionId: req.workspace, archived: false, $or: [{ teacherIds: teacherId }, { "subjects.teacherId": teacherId }] })
        .select("name code year groupIds").lean();
      if (batches.length) {
        const inGroups = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds) }, "members.email": email }).select("_id name").lean();
        const gName = new Map(inGroups.map((g) => [String(g._id), g.name]));
        const inst = await Institution.findById(req.workspace).select("name").lean();
        assignedClasses = batches
          .filter((b) => b.groupIds.some((id) => gName.has(id)))
          .map((b) => ({
            _id: String(b._id), name: b.name, code: b.code || "", year: b.year || "",
            institution: inst?.name || "",
            sections: b.groupIds.filter((id) => gName.has(id)).map((id) => gName.get(id)),
          }));
      }
    }

    // Only students linked to this teacher (by class, assigned institution class or shared doc) are visible
    if (!groups.length && !files.length && !assignedClasses.length) {
      return res.status(404).json({ success: false, message: "Student not found in your classes" });
    }

    const student = await User.findOne({ email }).select("name email profilePicture role createdAt updatedAt").lean();
    const studentId = student ? String(student._id) : null;
    const fileIds = files.map((f) => String(f._id));
    const groupNameById = Object.fromEntries(groups.map((g) => [String(g._id), g.name]));
    const fileName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const memberName = groups.flatMap((g) => g.members).find((m) => m.email === email)?.name || "";

    const assignments = await VivaAssignment.find({
      ownerId: teacherId,
      $or: [{ studentEmails: email }, ...(groupIds.length ? [{ groupIds: { $in: groupIds } }] : [])],
    }).select("title fileId sectionTitle difficulty count createdAt dueAt").sort({ createdAt: -1 }).lean();
    const assignmentIds = assignments.map((a) => String(a._id));

    const [grants, sessions, chats] = await Promise.all([
      SectionGrant.find({ fileId: { $in: fileIds }, grantedToEmail: email, status: "active" }).lean(),
      (fileIds.length || assignmentIds.length)
        ? EvaluationSession.find({
            $and: [
              {
                $or: [
                  ...(fileIds.length ? [{ fileId: { $in: fileIds } }] : []),
                  ...(assignmentIds.length ? [{ assignmentId: { $in: assignmentIds } }] : []),
                ],
              },
              { $or: [{ userEmail: email }, ...(studentId ? [{ userId: studentId }] : [])] },
            ],
          })
            .select("fileId assignmentId status totalScore maxScore questions.topicTitle questions.score questions.coveredPoints questions.missingPoints questions.answeredAt report createdAt completedAt difficulty tabSwitches fullscreenExits")
            .sort({ createdAt: -1 })
            .lean()
        : [],
      studentId
        ? ChatSession.find({ userId: studentId, fileId: { $in: fileIds } }).select("chatId fileId title updatedAt createdAt").sort({ updatedAt: -1 }).lean()
        : [],
    ]);

    // Section titles for granted sections
    const sectionIds = grants.flatMap((g) => g.sections.map((s) => s.sectionId));
    const sections = await PermissionSection.find({ _id: { $in: sectionIds } }).select("title order").lean();
    const sectionTitle = Object.fromEntries(sections.map((s) => [String(s._id), s.title]));

    const completed = sessions.filter((s) => s.status === "completed");

    // Per-topic performance from answered viva questions (question.score is out of 10)
    const topicMap = {};
    for (const s of completed) {
      for (const q of s.questions || []) {
        if (q.score == null || !q.topicTitle) continue;
        (topicMap[q.topicTitle] ||= { topic: q.topicTitle, fileId: s.fileId, scores: [] }).scores.push(q.score * 10);
      }
    }
    const topics = Object.values(topicMap)
      .map((t) => ({ topic: t.topic, doc: fileName[t.fileId] || "", score: avg(t.scores), attempts: t.scores.length }))
      .sort((a, b) => a.score - b.score);

    // ── Full doc breakdown: every section → every topic, with this student's status
    const [allSections, allTopics] = await Promise.all([
      PermissionSection.find({ fileId: { $in: fileIds } }).select("fileId title pageStart pageEnd order parseStatus").sort({ order: 1, pageStart: 1 }).lean(),
      Topic.find({ fileId: { $in: fileIds }, level: { $lte: 1 } }).select("fileId sectionId level parentTopicId title").lean(),
    ]);
    // student's per-topic answers keyed by file + title
    const answersBy = {};
    for (const s of completed) for (const q of s.questions || []) {
      if (q.score == null || !q.topicTitle) continue;
      const k = `${s.fileId}::${q.topicTitle.trim().toLowerCase()}`;
      (answersBy[k] ||= []).push({ v: q.score * 10, at: s.completedAt || s.createdAt, missing: (q.missingPoints || []).length, covered: (q.coveredPoints || []).length });
    }

    const docs = files.map((f) => {
      const id = String(f._id);
      const grant = grants.find((g) => g.fileId === id);
      const grantMode = Object.fromEntries((grant?.sections || []).map((x) => [String(x.sectionId), x.mode]));
      const docClassNames = [...new Set(classAssigns.filter((a) => a.fileId === id).map((a) => groupNameById[a.groupId]).filter(Boolean))];
      const isClassAssigned = docClassNames.length > 0;
      const wholeDoc = !isClassAssigned && (!grant || !grant.sections?.length); // legacy direct share without section grants = whole doc shared
      const docVivas = completed.filter((s) => s.fileId === id);
      const fileTopics = allTopics.filter((t) => t.fileId === id);

      const topicRow = (t) => {
        const a = answersBy[`${id}::${t.title.trim().toLowerCase()}`] || [];
        const subs = fileTopics.filter((x) => String(x.parentTopicId) === String(t._id));
        const subAns = subs.flatMap((x) => answersBy[`${id}::${x.title.trim().toLowerCase()}`] || []);
        const all = [...a, ...subAns];
        return {
          title: t.title,
          subtopics: subs.length,
          score: avg(all.map((x) => x.v)),
          answers: all.length,
          lastTested: all.map((x) => x.at).sort().pop() || null,
          missedPoints: all.reduce((n, x) => n + x.missing, 0),
        };
      };

      const groups = [
        ...allSections.filter((x) => x.fileId === id).map((sec) => ({
          sectionId: String(sec._id),
          title: sec.title,
          pages: `${sec.pageStart}–${sec.pageEnd}`,
          parseStatus: sec.parseStatus,
          access: wholeDoc ? "assign" : grantMode[String(sec._id)] || null,
          topics: fileTopics.filter((t) => t.level === 0 && String(t.sectionId) === String(sec._id)).map(topicRow),
        })),
      ];
      const legacy = fileTopics.filter((t) => t.level === 0 && !t.sectionId);
      if (legacy.length) groups.push({ sectionId: "whole", title: "Whole document", pages: "", parseStatus: "parsed", access: wholeDoc || Object.keys(grantMode).length ? "assign" : null, topics: legacy.map(topicRow) });

      const open = groups.filter((g) => g.access);
      const openTopics = open.flatMap((g) => g.topics);
      const examined = openTopics.filter((t) => t.score != null);
      const totalTopics = groups.reduce((n, g) => n + g.topics.length, 0);
      return {
        _id: id,
        fileName: f.fileName,
        classes: docClassNames,
        sections: open.map((g) => ({ title: g.title, mode: g.access })),
        groups: groups.map((g) => ({
          ...g,
          examined: g.topics.filter((t) => t.score != null).length,
          avgScore: avg(g.topics.filter((t) => t.score != null).map((t) => t.score)),
        })),
        summary: {
          totalTopics,
          openTopics: openTopics.length,
          examinedTopics: examined.length,
          coverage: openTopics.length ? Math.round((examined.length / openTopics.length) * 100) : 0,
          scoreOnExamined: avg(examined.map((t) => t.score)),
          // unexamined open topics count as 0 → honest "how much of the doc is mastered"
          overall: openTopics.length ? Math.round(examined.reduce((n, t) => n + t.score, 0) / openTopics.length) : null,
          sectionsOpen: open.length,
          sectionsTotal: groups.length,
        },
        vivas: docVivas.length,
        avgScore: avg(docVivas.map((s) => pct(s.totalScore, s.maxScore)).filter((x) => x != null)),
        chats: chats.filter((c) => c.fileId === id).length,
        lastActive: [...docVivas.map((s) => s.completedAt), ...chats.filter((c) => c.fileId === id).map((c) => c.updatedAt)]
          .filter(Boolean).sort().pop() || null,
      };
    });

    const assignmentRows = assignments.map((a) => {
        const s = sessions.find((x) => x.assignmentId === String(a._id));
        return {
          _id: String(a._id),
          title: a.title,
          doc: fileName[a.fileId] || "",
          section: a.sectionTitle || "",
          difficulty: a.difficulty,
          assignedAt: a.createdAt,
          dueAt: a.dueAt || null,
          status: !s ? "not_started" : s.status === "completed" ? "completed" : "in_progress",
          score: s?.status === "completed" ? pct(s.totalScore, s.maxScore) : null,
        };
      });

    const vivas = completed.map((s) => ({
      _id: String(s._id),
      doc: fileName[s.fileId] || "",
      assignment: assignments.find((a) => String(a._id) === s.assignmentId)?.title || "Self practice",
      score: pct(s.totalScore, s.maxScore),
      difficulty: s.difficulty,
      date: s.completedAt || s.createdAt,
      summary: s.report?.summary || "",
      strengths: s.report?.strengths || [],
      weakTopics: s.report?.weakTopics || [],
      integrity: { tabSwitches: s.tabSwitches || 0, fullscreenExits: s.fullscreenExits || 0 },
    }));

    const scores = vivas.map((v) => v.score).filter((x) => x != null);
    const DAY = 864e5;

    // ── Comparison: rank / percentile / vs class (only this teacher's classes + docs)
    const peerEmails = [...new Set(groups.flatMap((g) => g.members.map((m) => m.email)))];
    const peerScope = [
      ...(fileIds.length ? [{ fileId: { $in: fileIds } }] : []),
      ...(assignmentIds.length ? [{ assignmentId: { $in: assignmentIds } }] : []),
    ];
    const peerSessions = (peerEmails.length && peerScope.length)
      ? await EvaluationSession.find({ $or: peerScope, status: "completed", userEmail: { $in: peerEmails } })
          .select("userEmail totalScore maxScore questions.topicTitle questions.score").lean()
      : [];
    const peerAvg = {}, peerTopic = {};
    for (const s of peerSessions) {
      const e = s.userEmail.toLowerCase();
      const p = pct(s.totalScore, s.maxScore);
      if (p != null) (peerAvg[e] ||= []).push(p);
      for (const q of s.questions || []) if (q.score != null && q.topicTitle) (peerTopic[q.topicTitle] ||= []).push(q.score * 10);
    }
    const myAvg = avg(scores);
    const classStats = groups.map((g) => {
      const avgs = g.members.map((m) => ({ e: m.email, a: avg(peerAvg[m.email] || []) })).filter((x) => x.a != null).sort((a, b) => b.a - a.a);
      const rank = avgs.findIndex((x) => x.e === email);
      return {
        classroom: g.name,
        classAvg: avg(avgs.map((x) => x.a)),
        rank: rank >= 0 ? rank + 1 : null,
        ranked: avgs.length,
        size: g.members.length,
        percentile: rank >= 0 && avgs.length > 1 ? Math.round(((avgs.length - 1 - rank) / (avgs.length - 1)) * 100) : null,
      };
    });
    const topicsVsClass = topics.map((t) => ({ ...t, classAvg: avg(peerTopic[t.topic] || []) }));

    // ── Mastery bands per topic
    const band = (v) => (v >= 80 ? "Mastered" : v >= 50 ? "Proficient" : "Learning");
    const mastery = { Mastered: 0, Proficient: 0, Learning: 0 };
    topics.forEach((t) => (mastery[band(t.score)] += 1));

    // ── Answer quality: key points covered vs missed
    let covered = 0, missed = 0, answered = 0;
    for (const s of completed) for (const q of s.questions || []) {
      if (q.score == null) continue;
      answered += 1;
      covered += (q.coveredPoints || []).length;
      missed += (q.missingPoints || []).length;
    }

    // ── Retention: same topic re-tested 7+ days later
    const topicTimeline = {};
    for (const s of completed) for (const q of s.questions || []) {
      if (q.score == null || !q.topicTitle) continue;
      (topicTimeline[q.topicTitle] ||= []).push({ at: new Date(q.answeredAt || s.completedAt || s.createdAt).getTime(), v: q.score * 10 });
    }
    const retention = Object.entries(topicTimeline).map(([topic, xs]) => {
      xs.sort((a, b) => a.at - b.at);
      const first = xs[0], last = xs[xs.length - 1];
      return last.at - first.at >= 7 * DAY ? { topic, first: first.v, latest: last.v, days: Math.round((last.at - first.at) / DAY) } : null;
    }).filter(Boolean);

    // ── Engagement: questions asked, active days, streak
    const chatIds = chats.map((c) => c.chatId);
    const userMsgs = studentId && chatIds.length
      ? await ChatMessage.find({ chatId: { $in: chatIds }, userId: studentId, role: "user" }).select("createdAt").lean()
      : [];
    const stamps = [
      ...userMsgs.map((m) => m.createdAt),
      ...vivas.map((v) => v.date),
      ...chats.map((c) => c.updatedAt),
    ].filter(Boolean).map((d) => new Date(d));
    const dayKey = (d) => d.toISOString().slice(0, 10);
    const perDay = {};
    stamps.forEach((d) => (perDay[dayKey(d)] = (perDay[dayKey(d)] || 0) + 1));
    const calendar = Array.from({ length: 84 }, (_, i) => {
      const k = dayKey(new Date(Date.now() - (83 - i) * DAY));
      return { date: k, count: perDay[k] || 0 };
    });
    let streak = 0;
    for (let i = calendar.length - 1; i >= 0 && calendar[i].count > 0; i--) streak++;
    const activeDays30 = calendar.slice(-30).filter((d) => d.count > 0).length;

    const engagement = {
      questionsAsked: userMsgs.length,
      activeDays30,
      streak,
      calendar,
      lastWeekActions: calendar.slice(-7).reduce((n, d) => n + d.count, 0),
    };

    const advanced = {
      classStats, topicsVsClass, mastery, retention, engagement,
      answerQuality: { answered, covered, missed, coverage: covered + missed ? Math.round((covered / (covered + missed)) * 100) : null },
      vsClass: classStats[0]?.classAvg != null && myAvg != null ? myAvg - classStats[0].classAvg : null,
    };

    const activity = [...vivas.map((v) => v.date), ...chats.map((c) => c.updatedAt)].filter(Boolean).sort();

    res.json({
      success: true,
      student: {
        email,
        name: student?.name || memberName || "",
        profilePicture: student?.profilePicture || null,
        joined: !!student,
        joinedAt: student?.createdAt || null,
      },
      classrooms: groups.map((g) => ({ _id: String(g._id), name: g.name, archived: !!g.archived })),
      assignedClasses,
      stats: {
        avgScore: avg(scores),
        vivasCompleted: vivas.length,
        vivasInProgress: sessions.length - completed.length,
        chats: chats.length,
        docs: docs.length,
        lastActive: activity.pop() || null,
        assignmentsDone: assignmentRows.filter((a) => a.status === "completed").length,
        assignmentsTotal: assignmentRows.length,
      },
      trend: [...vivas].reverse().map((v) => ({ date: v.date, score: v.score, doc: v.doc })),
      ...advanced,
      topics,
      weakTopics: [...new Set(vivas.flatMap((v) => v.weakTopics))].slice(0, 8),
      strengths: [...new Set(vivas.flatMap((v) => v.strengths))].slice(0, 8),
      docs,
      vivas,
      assignments: assignmentRows,
      homework: await (async () => {
        const hw = await Homework.find({ ownerId: teacherId, studentEmails: email }).sort({ createdAt: -1 }).lean();
        const subs = await HomeworkSubmission.find({ email, homeworkId: { $in: hw.map((h) => String(h._id)) } }).lean();
        return hw.map((h) => {
          const s = subs.find((x) => x.homeworkId === String(h._id));
          const pastDue = h.dueAt && new Date(h.dueAt) < new Date();
          return {
            _id: String(h._id), title: h.title, maxMarks: h.maxMarks, dueAt: h.dueAt, assignedAt: h.createdAt,
            status: s ? (s.marks != null ? "graded" : "submitted") : pastDue ? "missing" : "pending",
            marks: s ? s.marks : pastDue ? 0 : null, submittedAt: s?.submittedAt || null, late: !!(s && h.dueAt && s.submittedAt > h.dueAt), fileName: s?.fileName || "",
          };
        });
      })(),
      chats: chats.slice(0, 15).map((c) => ({ chatId: c.chatId, title: c.title || "Untitled chat", doc: fileName[c.fileId] || "", updatedAt: c.updatedAt })),
    });
  } catch (err) {
    console.error("GET /teacher/students/:email error:", err);
    res.status(500).json({ success: false, message: "Failed to load student" });
  }
});

/**
 * GET /api/teacher/overview
 * Home dashboard for a teacher. Scope = ONLY this teacher's classrooms, docs,
 * vivas and assignments (never other teachers', even inside an institution).
 */
router.get("/teacher/overview", requireRole("teacher", "institution_admin"), (req, res) => overviewHandler(req, res));

// Institution classes (Batch) this teacher is assigned to teach, shaped like classrooms: members = union of its batches' students
async function assignedRosters(ws, teacherId) {
  if (!ws) return [];
  const batches = await Batch.find({
    institutionId: ws,
    archived: false,
    $or: [
      { teacherIds: teacherId },
      { "subjects.teacherId": teacherId },
    ],
  }).select("name groupIds updatedAt").lean();
  if (!batches.length) return [];
  const grps = await StudentGroup.find({ _id: { $in: batches.flatMap((b) => b.groupIds || []) } }).select("members").lean();
  const byId = new Map(grps.map((g) => [String(g._id), g.members || []]));
  return batches.map((b) => {
    const seen = new Map();
    (b.groupIds || []).forEach((id) => (byId.get(String(id)) || []).forEach((m) => !seen.has(m.email) && seen.set(m.email, m)));
    return { _id: b._id, name: b.name, description: "", members: [...seen.values()], updatedAt: b.updatedAt, archived: false, assigned: true };
  });
}

async function overviewHandler(req, res) {
  try {
    const full = req.query.full === "1";
    const teacherId = String(req.dbUser._id);
    const DAY = 864e5;
    const now = Date.now();

    // Institution-assigned classes are real classrooms (kept in sync) — see services/assignedClasses.js
    if (req.workspace) await syncAssignedClassrooms(req.workspace, teacherId);
    const [groups, files, assignments, advisedRosters] = await Promise.all([
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name description members updatedAt archived batchId").lean(),
      UserFile.find({ userId: teacherId }).select("fileName assignedTo uploadedAt").lean(),
      VivaAssignment.find({ ownerId: teacherId }).select("title fileId studentEmails createdAt").lean(),
      req.workspace ? assignedRosters(req.workspace, teacherId) : Promise.resolve([]),
    ]);
    // Merge Faculty Advisor / assigned class rosters so FA sees all students in overview & /teacher/students
    const haveBatchIds = new Set(groups.map((g) => String(g.batchId || "")).filter(Boolean));
    for (const r of advisedRosters) {
      if (!haveBatchIds.has(String(r._id))) groups.push(r);
    }
    // Archived classrooms (and students only in them) are excluded from the dashboard
    const archivedOnly = new Set(groups.filter((g) => g.archived).flatMap((g) => g.members.map((m) => m.email)));
    groups.filter((g) => !g.archived).forEach((g) => g.members.forEach((m) => archivedOnly.delete(m.email)));
    groups.splice(0, groups.length, ...groups.filter((g) => !g.archived));
    files.forEach((f) => { f.assignedTo = (f.assignedTo || []).filter((e) => !archivedOnly.has(String(e).toLowerCase())); });

    const fileIds = files.map((f) => String(f._id));
    const assignmentIds = assignments.map((a) => String(a._id));
    const fileName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));

    ensureConceptLabels(fileIds);
    const sessionOr = [
      ...(fileIds.length ? [{ fileId: { $in: fileIds } }] : []),
      ...(assignmentIds.length ? [{ assignmentId: { $in: assignmentIds } }] : []),
    ];
    const sessions = sessionOr.length
      ? await EvaluationSession.find({ $or: sessionOr, status: "completed" })
          .select("userId userEmail fileId assignmentId totalScore maxScore questions.topicTitle questions.parentTopic questions.score completedAt createdAt")
          .lean()
      : [];
    const chats = await ChatSession.find({ fileId: { $in: fileIds }, userId: { $ne: teacherId } })
      .select("userId fileId title updatedAt").lean();

    // Resolve userIds → emails so chats and sessions join on email
    const ids = [...new Set([...sessions.map((s) => s.userId), ...chats.map((c) => c.userId)].filter(Boolean))];
    const users = await User.find({ _id: { $in: ids.filter((i) => /^[a-f0-9]{24}$/i.test(i)) } }).select("email name").lean();
    const emailOf = Object.fromEntries(users.map((u) => [String(u._id), u.email]));
    const nameOf = {};
    users.forEach((u) => (nameOf[u.email] = u.name));
    groups.forEach((g) => g.members.forEach((m) => { if (m.name && !nameOf[m.email]) nameOf[m.email] = m.name; }));

    // Per-student facts
    const st = {};
    const S = (e) => (st[e] ||= { email: e, scores: [], topicScores: {}, chats: 0, last: 0, vivaDates: [] });
    const excluded = (e) => archivedOnly.has(e);
    const topicMeta = {};
    for (const s of sessions) {
      const e = (s.userEmail || emailOf[s.userId] || "").toLowerCase();
      if (!e || excluded(e)) continue;
      const p = pct(s.totalScore, s.maxScore);
      const when = new Date(s.completedAt || s.createdAt).getTime();
      const x = S(e);
      if (p != null) x.scores.push({ p, when });
      x.last = Math.max(x.last, when);
      for (const q of s.questions || []) {
        if (q.score == null || !q.topicTitle) continue;
        (x.topicScores[q.topicTitle] ||= []).push(q.score * 10);
        const m = (topicMeta[q.topicTitle] ||= { docs: new Set(), parents: new Set(), students: new Set(), vivas: new Set() });
        m.docs.add(fileName[s.fileId] || ""); if (q.parentTopic) m.parents.add(q.parentTopic); m.students.add(e); m.vivas.add(String(s._id));
      }
    }
    for (const c of chats) {
      const e = (emailOf[c.userId] || "").toLowerCase();
      if (!e || excluded(e)) continue;
      const x = S(e);
      x.chats += 1;
      x.last = Math.max(x.last, new Date(c.updatedAt).getTime());
    }
    const studentAvg = (e) => avg((st[e]?.scores || []).map((s) => s.p));

    // Classrooms
    // Window covers the oldest viva in scope: at least 8 weeks, at most 26
    const earliest = Math.min(now, ...sessions.map((x) => new Date(x.completedAt || x.createdAt).getTime()));
    const weeks = Math.min(26, Math.max(8, Math.ceil((now - earliest) / (7 * DAY)) + 1));
    const classrooms = groups.map((g) => {
      const emails = g.members.map((m) => m.email);
      const avgs = emails.map(studentAvg).filter((v) => v != null);
      const active7 = emails.filter((e) => st[e]?.last && now - st[e].last < 7 * DAY).length;
      const attempted = emails.filter((e) => (st[e]?.scores || []).length).length;
      const trend = Array.from({ length: weeks }, (_, i) => {
        const from = now - (weeks - i) * 7 * DAY, to = from + 7 * DAY;
        return avg(emails.flatMap((e) => (st[e]?.scores || []).filter((s) => s.when >= from && s.when < to).map((s) => s.p)));
      });
      const docs = files.filter((f) => (f.assignedTo || []).some((e) => emails.includes(e.toLowerCase()))).length;
      return {
        _id: String(g._id), name: g.name, description: g.description || "",
        students: emails.length, avgScore: avg(avgs), active7, completion: emails.length ? Math.round((attempted / emails.length) * 100) : 0,
        docs, trend,
      };
    });

    // Students in my world = class members ∪ anyone I shared a doc with
    const studentGroups = await StudentGroup.find({ kind: "group", ownerId: teacherId }).select("name members").lean();
    const myEmails = new Set([...groups.flatMap((g) => g.members.map((m) => m.email)), ...studentGroups.flatMap((g) => g.members.map((m) => m.email)), ...files.flatMap((f) => f.assignedTo || []).map((e) => e.toLowerCase())]);
    const classOf = {};
    const groupOf = {};
    groups.forEach((g) => g.members.forEach((m) => (classOf[m.email] ||= []).push(g.name)));
    studentGroups.forEach((g) => g.members.forEach((m) => { (groupOf[m.email] ||= []).push({ _id: String(g._id), name: g.name }); if (m.name && !nameOf[m.email]) nameOf[m.email] = m.name; }));
    const studentRows = [...myEmails].map((e) => {
      const x = st[e] || { scores: [], chats: 0, last: 0 };
      const sorted = [...x.scores].sort((a, b) => a.when - b.when);
      const half = Math.floor(sorted.length / 2);
      const delta = sorted.length >= 2 ? (avg(sorted.slice(half).map((s) => s.p)) - avg(sorted.slice(0, half).map((s) => s.p))) : null;
      return { email: e, name: nameOf[e] || "", classes: classOf[e] || [], groups: groupOf[e] || [], avgScore: studentAvg(e), vivas: x.scores.length, chats: x.chats, lastActive: x.last ? new Date(x.last) : null, delta };
    });

    const withScore = studentRows.filter((r) => r.avgScore != null);
    const topStudents = [...withScore].sort((a, b) => b.avgScore - a.avgScore).slice(0, 5);
    const improved = withScore.filter((r) => r.delta != null && r.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5);
    const needsHelp = studentRows
      .map((r) => {
        const reasons = [];
        if (r.avgScore != null && r.avgScore < 50) reasons.push(`Avg ${r.avgScore}%`);
        if (r.delta != null && r.delta <= -10) reasons.push(`Down ${Math.abs(r.delta)} pts`);
        if (!r.lastActive) reasons.push("Never active");
        else if (now - new Date(r.lastActive).getTime() > 14 * DAY) reasons.push("Inactive 14+ days");
        return { ...r, reasons };
      })
      .filter((r) => r.reasons.length)
      .sort((a, b) => (a.avgScore ?? 101) - (b.avgScore ?? 101))
      .slice(0, full ? 500 : 8);

    // Topic × classroom matrix
    const topicAll = {};
    Object.values(st).forEach((x) => Object.entries(x.topicScores).forEach(([t, arr]) => (topicAll[t] ||= []).push(...arr)));
    const topTopics = Object.entries(topicAll).sort((a, b) => b[1].length - a[1].length).slice(0, full ? 60 : 8).map(([t]) => t);
    const matrix = {
      topics: topTopics,
      rows: groups.map((g) => ({
        classroom: g.name,
        cells: topTopics.map((t) => avg(g.members.flatMap((m) => st[m.email]?.topicScores[t] || []))),
      })),
    };
    const hardestTopics = Object.entries(topicAll)
      .map(([t, arr]) => ({ topic: t, score: avg(arr), answers: arr.length }))
      .filter((t) => t.answers >= 1)
      .sort((a, b) => a.score - b.score)
      .slice(0, 6);

    // Score distribution (all students with a score)
    const bands = [[0, 40], [40, 60], [60, 75], [75, 90], [90, 101]];
    const distribution = bands.map(([lo, hi]) => {
      const inBand = withScore.filter((r) => r.avgScore >= lo && r.avgScore < hi).sort((a, b) => a.avgScore - b.avgScore);
      return { band: hi > 100 ? "90+" : `${lo}-${hi - 1}`, lo, hi: Math.min(hi, 100), count: inBand.length, students: inBand.map((r) => ({ email: r.email, name: r.name || r.email, avgScore: r.avgScore })) };
    });

    // KPIs
    const inRange = (from, to) => sessions.filter((s) => { const w = new Date(s.completedAt || s.createdAt).getTime(); return w >= from && w < to; });
    const thisWeek = inRange(now - 7 * DAY, now + 1), lastWeek = inRange(now - 14 * DAY, now - 7 * DAY);
    const kpis = {
      classrooms: groups.length,
      students: myEmails.size,
      active7: studentRows.filter((r) => r.lastActive && now - new Date(r.lastActive).getTime() < 7 * DAY).length,
      docs: files.length,
      vivas: sessions.length,
      vivasThisWeek: thisWeek.length,
      vivasLastWeek: lastWeek.length,
      avgScore: avg(withScore.map((r) => r.avgScore)),
      assignments: assignments.length,
      chats: chats.length,
    };

    // Daily engagement, last 14 days
    const daily = Array.from({ length: 14 }, (_, i) => {
      const from = new Date(now - (13 - i) * DAY); from.setHours(0, 0, 0, 0);
      const to = from.getTime() + DAY;
      const inDay = (d) => { const t = new Date(d).getTime(); return t >= from.getTime() && t < to; };
      const vs = sessions.filter((x) => inDay(x.completedAt || x.createdAt));
      const cs = chats.filter((x) => inDay(x.updatedAt));
      const who = new Set([...vs.map((x) => x.userEmail || emailOf[x.userId]), ...cs.map((x) => emailOf[x.userId])].filter(Boolean));
      const ymd = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
      return { date: ymd, vivas: vs.length, chats: cs.length, active: who.size };
    });

    // Recent activity
    const activity = [
      ...sessions.map((s) => {
        const e = (s.userEmail || emailOf[s.userId] || "").toLowerCase();
        return { kind: "viva", email: e, name: nameOf[e] || e, doc: fileName[s.fileId] || "", score: pct(s.totalScore, s.maxScore), at: s.completedAt || s.createdAt };
      }),
      ...chats.map((c) => {
        const e = (emailOf[c.userId] || "").toLowerCase();
        return { kind: "chat", email: e, name: nameOf[e] || e, doc: fileName[c.fileId] || "", title: c.title || "", at: c.updatedAt };
      }),
    ].filter((a) => a.email && !excluded(a.email)).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, full ? 200 : 12);

    // ── Full activity log (full mode): every event tied to this teacher, archived classes included
    let log = [];
    let logClasses = [];
    if (full) {
      const [allGroups, allFiles] = await Promise.all([
        StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members createdAt archived archivedAt").lean(),
        UserFile.find({ userId: teacherId }).select("fileName uploadedAt createdAt").lean(),
      ]);
      const allIds = allFiles.map((f) => String(f._id));
      const fname = Object.fromEntries(allFiles.map((f) => [String(f._id), f.fileName]));
      const assignsAll = await VivaAssignment.find({ ownerId: teacherId }).select("title fileId studentEmails createdAt").lean();
      const allAssignIds = assignsAll.map((a) => String(a._id));
      const fullSessOr = [
        ...(allIds.length ? [{ fileId: { $in: allIds } }] : []),
        ...(allAssignIds.length ? [{ assignmentId: { $in: allAssignIds } }] : []),
      ];
      const [allSessions, allChats, grantsAll] = await Promise.all([
        fullSessOr.length
          ? EvaluationSession.find({ $or: fullSessOr }).select("userId userEmail fileId assignmentId status totalScore maxScore createdAt completedAt").lean()
          : Promise.resolve([]),
        ChatSession.find({ fileId: { $in: allIds }, userId: { $ne: teacherId } }).select("userId fileId title createdAt updatedAt").lean(),
        SectionGrant.find({ fileId: { $in: allIds } }).select("fileId grantedToEmail sections status createdAt updatedAt").lean(),
      ]);
      const uids = [...new Set([...allSessions.map((x) => x.userId), ...allChats.map((x) => x.userId)].filter((i) => /^[a-f0-9]{24}$/i.test(i || "")))];
      const us = await User.find({ _id: { $in: uids } }).select("email name").lean();
      const em = Object.fromEntries(us.map((u) => [String(u._id), u.email]));
      const nm = { ...nameOf };
      us.forEach((u) => { if (!nm[u.email]) nm[u.email] = u.name; });
      allGroups.forEach((g) => g.members.forEach((m) => { if (m.name && !nm[m.email]) nm[m.email] = m.name; }));
      const archivedSet = new Set(allGroups.filter((g) => g.archived).flatMap((g) => g.members.map((m) => m.email)));
      allGroups.filter((g) => !g.archived).forEach((g) => g.members.forEach((m) => archivedSet.delete(m.email)));
      const person = (e) => ({ email: e, name: nm[e] || e, archived: archivedSet.has(e) });

      for (const x of allSessions) {
        const e = (x.userEmail || em[x.userId] || "").toLowerCase();
        if (!e) continue;
        const a = assignsAll.find((q) => String(q._id) === x.assignmentId);
        log.push({ kind: "viva_started", ...person(e), doc: fname[x.fileId] || "", detail: a?.title || "Self practice", at: x.createdAt });
        if (x.status === "completed") log.push({ kind: "viva", ...person(e), doc: fname[x.fileId] || "", detail: a?.title || "Self practice", score: pct(x.totalScore, x.maxScore), at: x.completedAt || x.createdAt });
      }
      for (const c of allChats) {
        const e = (em[c.userId] || "").toLowerCase();
        if (!e) continue;
        log.push({ kind: "chat", ...person(e), doc: fname[c.fileId] || "", detail: c.title || "", at: c.updatedAt || c.createdAt });
      }
      for (const g of grantsAll) {
        const e = g.grantedToEmail;
        log.push({ kind: g.status === "revoked" ? "access_revoked" : "access", ...person(e), doc: fname[g.fileId] || "", detail: `${(g.sections || []).length || "all"} section${(g.sections || []).length === 1 ? "" : "s"}`, at: g.updatedAt || g.createdAt });
      }
      for (const a of assignsAll) log.push({ kind: "assignment", email: "", name: "You", doc: fname[a.fileId] || "", detail: `${a.title} · ${(a.studentEmails || []).length} students`, at: a.createdAt });
      for (const f of allFiles) log.push({ kind: "doc", email: "", name: "You", doc: f.fileName, detail: "", at: f.uploadedAt || f.createdAt });
      for (const g of allGroups) {
        log.push({ kind: "class", email: "", name: "You", doc: g.name, detail: `${g.members.length} students`, classId: String(g._id), at: g.createdAt });
        if (g.archived && g.archivedAt) log.push({ kind: "class_archived", email: "", name: "You", doc: g.name, detail: "", classId: String(g._id), at: g.archivedAt });
      }
      // Tag every event with the classroom(s) it belongs to (for the classroom filter)
      const classesOf = {};
      allGroups.forEach((g) => g.members.forEach((m) => (classesOf[m.email] ||= []).push(g.name)));
      const assignClasses = Object.fromEntries(assignsAll.map((a) => [a.title, [...new Set((a.studentEmails || []).flatMap((e) => classesOf[e] || []))]]));
      for (const x of log) {
        if (x.kind === "class" || x.kind === "class_archived") x.classes = [x.doc];
        else if (x.email) x.classes = classesOf[x.email] || [];
        else if (x.kind === "assignment") x.classes = assignClasses[(x.detail || "").split(" · ")[0]] || [];
        else x.classes = [];
      }
      log = log.filter((x) => x.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 500);
      logClasses = allGroups.map((g) => ({ name: g.name, archived: !!g.archived }));
    }

    res.json({ success: true, kpis, classrooms, matrix, hardestTopics, distribution, topStudents, improved, needsHelp, activity, weeks, daily, ...(full ? { log, logClasses, students: studentRows, topics: Object.entries(topicAll).map(([t, arr]) => ({
      topic: t, score: avg(arr), answers: arr.length,
      docs: [...(topicMeta[t]?.docs || [])].filter(Boolean), parents: [...(topicMeta[t]?.parents || [])],
      students: topicMeta[t]?.students.size || 0, vivas: topicMeta[t]?.vivas.size || 0,
      low: arr.filter((v) => v < 50).length,
    })) } : {}) });
  } catch (err) {
    console.error("GET /teacher/overview error:", err);
    res.status(500).json({ success: false, message: "Failed to load overview" });
  }
}

/**
 * GET /api/teacher/students — server-side filtered, sorted, paginated student list.
 * Query: page (1-based, default 1), limit (default 20, max 100), q, cls (classroom name),
 *        status (all|needs|on_track|struggling|inactive|never_active|not_tested),
 *        band ("lo-hi" avg score), sort (name|avgScore|vivas|chats|lastActive|delta), dir (1|-1),
 *        all=1 (no paging — CSV export)
 * Returns: students (page, with status + rank), pagination, counts per status tile, classAvg, classrooms.
 */
router.get("/teacher/students", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    // reuse the overview computation (full=1) without sending it
    const data = await new Promise((resolve, reject) => {
      const fakeRes = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.statusCode >= 400 ? reject(new Error(b?.message || "overview failed")) : resolve(b); } };
      overviewHandler({ ...req, query: { full: "1" } }, fakeRes).catch(reject);
    });
    const DAY = 864e5, now = Date.now();
    const statusOf = (r) => !r.lastActive ? "never_active"
      : r.avgScore != null && r.avgScore < 50 ? "struggling"
      : now - new Date(r.lastActive).getTime() > 14 * DAY ? "inactive"
      : r.avgScore == null ? "not_tested" : "on_track";
    const NEEDS = ["struggling", "inactive", "never_active"];
    const all = (data.students || []).map((r) => ({ ...r, status: statusOf(r) }));
    const ranked = all.filter((r) => r.avgScore != null).sort((a, b) => b.avgScore - a.avgScore).map((r) => r.email);

    const cls = String(req.query.cls || "all");
    const band = String(req.query.band || "").match(/^(\d+)-(\d+)$/);
    const inBand = (r) => !band || (r.avgScore != null && r.avgScore >= +band[1] && (+band[2] >= 100 ? r.avgScore <= 100 : r.avgScore < +band[2]));
    const inClass = all.filter((r) => (cls === "all" || (r.classes || []).includes(cls)) && inBand(r));

    const counts = { all: inClass.length, needs: inClass.filter((r) => NEEDS.includes(r.status)).length };
    for (const st of ["on_track", "struggling", "inactive", "never_active", "not_tested"]) counts[st] = inClass.filter((r) => r.status === st).length;
    const scored = inClass.filter((r) => r.avgScore != null);
    const classAvg = scored.length ? Math.round(scored.reduce((n, r) => n + r.avgScore, 0) / scored.length) : null;

    const status = String(req.query.status || "all");
    const q = String(req.query.q || "").trim().toLowerCase();
    const key = ["name", "avgScore", "vivas", "chats", "lastActive", "delta"].includes(req.query.sort) ? req.query.sort : "avgScore";
    const dir = req.query.dir === "1" ? 1 : -1;
    const val = (r) => key === "lastActive" ? (r.lastActive ? new Date(r.lastActive).getTime() : null) : key === "name" ? (r.name || r.email).toLowerCase() : r[key];
    const filtered = inClass
      .filter((r) => status === "all" || (status === "needs" ? NEEDS.includes(r.status) : r.status === status))
      .filter((r) => !q || `${r.name} ${r.email}`.toLowerCase().includes(q))
      .sort((a, b) => { const av = val(a), bv = val(b); if (av == null && bv == null) return 0; if (av == null) return 1; if (bv == null) return -1; return (av > bv ? 1 : av < bv ? -1 : 0) * dir; })
      .map((r) => ({ ...r, rank: ranked.indexOf(r.email) + 1 || null }));

    const p = req.query.all === "1" ? null : (pageParams({ query: { page: req.query.page || "1", limit: req.query.limit } }));
    res.json({
      success: true,
      students: p ? filtered.slice(p.skip, p.skip + p.limit) : filtered,
      pagination: p ? pageMeta(p, filtered.length) : null,
      counts, classAvg, classrooms: data.classrooms || [],
    });
  } catch (err) {
    console.error("GET /teacher/students error:", err);
    res.status(500).json({ success: false, message: "Failed to load students" });
  }
});

/**
 * GET /api/teacher/classrooms/:id/overview
 * Full analytics for ONE of this teacher's classrooms. Scope: the classroom's
 * members × this teacher's docs only.
 */
router.get("/teacher/classrooms/:id/overview", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(400).json({ success: false, message: "Invalid classroom id" });
    const group = await StudentGroup.findOne({ _id: req.params.id, ownerId: teacherId }).lean();
    if (!group) return res.status(404).json({ success: false, message: "Classroom not found" });

    const DAY = 864e5, now = Date.now();
    const emails = group.members.map((m) => m.email);
    const nameOf = Object.fromEntries(group.members.map((m) => [m.email, m.name]));

    // Suggested by Claude: an institution subject classroom shows only ITS docs — two subjects of the same
    // class have the same students, so matching by student email mixed their data
    const roomFileIds = group.batchId
      ? (await ClassDocAssignment.find({ detachedAt: null, groupId: String(group._id) }).select("fileId").lean()).map((a) => a.fileId).filter((id) => mongoose.isValidObjectId(id))
      : null;
    const files = await UserFile.find({ userId: teacherId, ...(roomFileIds ? { _id: { $in: roomFileIds } } : { assignedTo: { $in: emails } }) }).select("fileName assignedTo").lean();
    const fileIds = files.map((f) => String(f._id));
    const fileName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));

    const emailRx = emails.map((e) => new RegExp(`^${e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"));
    const users = await User.find({ email: { $in: emailRx } }).select("email name profilePicture").lean();
    const idOf = Object.fromEntries(users.map((u) => [String(u.email || "").toLowerCase(), String(u._id)]));
    const emailOfId = Object.fromEntries(users.map((u) => [String(u._id), String(u.email || "").toLowerCase()]));
    users.forEach((u) => {
      const em = String(u.email || "").toLowerCase();
      if (!nameOf[em] && u.name) nameOf[em] = u.name;
    });

    const assignments = await VivaAssignment.find({ ownerId: teacherId, $or: [{ groupIds: String(group._id) }, roomFileIds ? { fileId: { $in: files.map((f) => String(f._id)) } } : { studentEmails: { $in: emails } }] }) // Suggested by Claude: subject room → its own vivas
      .select("title fileId sectionTitle difficulty studentEmails groupIds createdAt dueAt count").sort({ createdAt: -1 }).lean();
    const classAssignIds = assignments.map((a) => String(a._id));
    const classSessScope = [
      ...(fileIds.length ? [{ fileId: { $in: fileIds } }] : []),
      ...(classAssignIds.length ? [{ assignmentId: { $in: classAssignIds } }] : []),
    ];
    const [sessions, chats, allTopics, grants, hwList] = await Promise.all([
      classSessScope.length
        ? EvaluationSession.find({
            status: "completed",
            $and: [
              { $or: classSessScope },
              { $or: [{ userEmail: { $in: emails } }, { userId: { $in: Object.values(idOf) } }] },
            ],
          }).select("userId userEmail fileId assignmentId totalScore maxScore questions.topicTitle questions.score questions.coveredPoints questions.missingPoints completedAt createdAt tabSwitches fullscreenExits activityLog").lean()
        : Promise.resolve([]),
      ChatSession.find({ fileId: { $in: fileIds }, userId: { $in: Object.values(idOf) } }).select("chatId userId fileId updatedAt").lean(),
      Topic.find({ fileId: { $in: fileIds }, level: 0 }).select("fileId sectionId title").lean(),
      SectionGrant.find({ fileId: { $in: fileIds }, grantedToEmail: { $in: emails }, status: "active" }).select("fileId grantedToEmail sections").lean(),
      Homework.find({ ownerId: teacherId, groupIds: { $in: [String(group._id), ...(group.linkedGroups || [])] } }).select("title maxMarks createdAt").sort({ createdAt: -1 }).lean(),
    ]);
    const hwSubs = hwList.length
      ? await HomeworkSubmission.find({ homeworkId: { $in: hwList.map((h) => String(h._id)) }, email: { $in: emails } }).select("homeworkId email marks").lean()
      : [];
    const msgCount = chats.length
      ? await ChatMessage.countDocuments({ chatId: { $in: chats.map((c) => c.chatId) }, role: "user" })
      : 0;

    const who = (s) => (s.userEmail || emailOfId[s.userId] || "").toLowerCase();
    const per = Object.fromEntries(emails.map((e) => [e, { scores: [], topic: {}, chats: 0, last: 0, covered: 0, missed: 0, flags: 0 }]));
    for (const s of sessions) {
      const x = per[who(s)]; if (!x) continue;
      const p = pct(s.totalScore, s.maxScore);
      const at = new Date(s.completedAt || s.createdAt).getTime();
      if (p != null) x.scores.push({ p, at });
      x.last = Math.max(x.last, at);
      x.flags += (s.tabSwitches || 0) + (s.fullscreenExits || 0);
      for (const q of s.questions || []) {
        if (q.score == null || !q.topicTitle) continue;
        (x.topic[q.topicTitle] ||= []).push(q.score * 10);
        x.covered += (q.coveredPoints || []).length;
        x.missed += (q.missingPoints || []).length;
      }
    }
    for (const c of chats) { const x = per[emailOfId[c.userId]]; if (x) { x.chats++; x.last = Math.max(x.last, new Date(c.updatedAt).getTime()); } }

    // Topics open per student (section grants; whole-doc if no sections granted)
    const openTopicsFor = (e) => {
      const myFiles = files.filter((f) => (f.assignedTo || []).includes(e)).map((f) => String(f._id));
      return allTopics.filter((t) => {
        if (!myFiles.includes(t.fileId)) return false;
        const g = grants.find((x) => x.fileId === t.fileId && x.grantedToEmail === e);
        if (!g || !g.sections?.length || !t.sectionId) return true;
        return g.sections.some((s) => String(s.sectionId) === String(t.sectionId));
      });
    };

    const students = emails.map((e) => {
      const x = per[e];
      const sorted = [...x.scores].sort((a, b) => a.at - b.at);
      const half = Math.floor(sorted.length / 2);
      const open = openTopicsFor(e);
      const tested = open.filter((t) => x.topic[t.title]).length;
      const a = avg(x.scores.map((s) => s.p));
      const delta = sorted.length >= 2 ? avg(sorted.slice(half).map((s) => s.p)) - avg(sorted.slice(0, half).map((s) => s.p)) : null;
      const lastActive = x.last ? new Date(x.last) : null;
      const status = !lastActive ? "never_active" : a != null && a < 50 ? "struggling" : now - x.last > 14 * DAY ? "inactive" : a == null ? "not_tested" : "on_track";
      return {
        email: e, name: nameOf[e] || "", picture: users.find((u) => String(u.email || "").toLowerCase() === e)?.profilePicture || null, joined: !!idOf[e] || !!x.last,
        avgScore: a, vivas: x.scores.length, chats: x.chats, lastActive, delta, status,
        coverage: open.length ? Math.round((tested / open.length) * 100) : 0, openTopics: open.length, testedTopics: tested,
        keyPoints: x.covered + x.missed ? Math.round((x.covered / (x.covered + x.missed)) * 100) : null,
        integrityFlags: x.flags,
      };
    });
    const ranked = students.filter((s) => s.avgScore != null).sort((a, b) => b.avgScore - a.avgScore);
    ranked.forEach((s, i) => (s.rank = i + 1));

    // Topic averages for the class + students × topics heatmap
    const topicAgg = {};
    Object.values(per).forEach((x) => Object.entries(x.topic).forEach(([t, v]) => (topicAgg[t] ||= []).push(...v)));
    const topicList = Object.entries(topicAgg).map(([t, v]) => ({ topic: t, score: avg(v), answers: v.length, students: emails.filter((e) => per[e].topic[t]).length }))
      .sort((a, b) => a.score - b.score);
    const heatTopics = [...topicList].sort((a, b) => b.answers - a.answers).slice(0, 10).map((t) => t.topic);
    const heatmap = { topics: heatTopics, rows: emails.map((e) => ({ email: e, name: nameOf[e] || e, cells: heatTopics.map((t) => avg(per[e].topic[t] || [])) })) };

    // Docs: class-wide coverage
    const docs = files.map((f) => {
      const id = String(f._id);
      const members = (f.assignedTo || []).filter((e) => emails.includes(e));
      const topics = allTopics.filter((t) => t.fileId === id);
      const testedByAnyone = topics.filter((t) => topicAgg[t.title]).length;
      const ds = sessions.filter((s) => s.fileId === id);
      return { _id: id, fileName: f.fileName, students: members.length, topics: topics.length, testedTopics: testedByAnyone,
        coverage: topics.length ? Math.round((testedByAnyone / topics.length) * 100) : 0,
        avgScore: avg(ds.map((s) => pct(s.totalScore, s.maxScore)).filter((x) => x != null)), vivas: ds.length,
        chats: chats.filter((c) => c.fileId === id).length };
    });

    // Assignments with class completion
    // Who each assignment targets inside this class: the whole class, or specific linked groups
    const gIds = [...new Set(assignments.flatMap((a) => a.groupIds || []))].filter((x) => x !== String(group._id) && mongoose.isValidObjectId(x));
    const gName = Object.fromEntries((await StudentGroup.find({ _id: { $in: gIds } }).select("name").lean()).map((g) => [String(g._id), g.name]));
    const assignmentRows = assignments.filter((a) => fileIds.includes(a.fileId) || true).map((a) => {
      const target = (a.studentEmails || []).filter((e) => emails.includes(e));
      const done = sessions.filter((s) => s.assignmentId === String(a._id) && target.includes(who(s)));
      const doneEmails = [...new Set(done.map(who))];
      return { _id: String(a._id), title: a.title, doc: fileName[a.fileId] || "", section: a.sectionTitle || "", difficulty: a.difficulty,
        assignedAt: a.createdAt, dueAt: a.dueAt || null, target: target.length, completed: doneEmails.length,
        wholeClass: (a.groupIds || []).includes(String(group._id)),
        groups: (a.groupIds || []).filter((x) => gName[x]).map((x) => ({ _id: x, name: gName[x] })),
        avgScore: avg(done.map((s) => pct(s.totalScore, s.maxScore)).filter((x) => x != null)),
        pending: target.filter((e) => !doneEmails.includes(e)).map((e) => ({ email: e, name: nameOf[e] || e })) };
    });

    // Window covers the oldest viva in scope: at least 8 weeks, at most 26
    const earliest = Math.min(now, ...sessions.map((x) => new Date(x.completedAt || x.createdAt).getTime()));
    const weeks = Math.min(26, Math.max(8, Math.ceil((now - earliest) / (7 * DAY)) + 1));
    const trend = Array.from({ length: weeks }, (_, i) => {
      const from = now - (weeks - i) * 7 * DAY, to = from + 7 * DAY;
      return avg(Object.values(per).flatMap((x) => x.scores.filter((s) => s.at >= from && s.at < to).map((s) => s.p)));
    });
    const daily = Array.from({ length: 14 }, (_, i) => {
      const from = new Date(now - (13 - i) * DAY); from.setHours(0, 0, 0, 0);
      const f0 = from.getTime(), t0 = f0 + DAY;
      const vs = sessions.filter((s) => { const t = new Date(s.completedAt || s.createdAt).getTime(); return t >= f0 && t < t0; });
      const cs = chats.filter((c) => { const t = new Date(c.updatedAt).getTime(); return t >= f0 && t < t0; });
      return { date: from.toISOString().slice(0, 10), vivas: vs.length, chats: cs.length };
    });
    const bands = [[0, 40], [40, 60], [60, 75], [75, 90], [90, 101]];
    const distribution = bands.map(([lo, hi]) => ({ band: hi > 100 ? "90+" : `${lo}-${hi - 1}`, count: ranked.filter((r) => r.avgScore >= lo && r.avgScore < hi).length }));
    const statusCount = students.reduce((m, s) => ((m[s.status] = (m[s.status] || 0) + 1), m), {});

    const buildHeatmap = (sessList) => {
      const pMap = Object.fromEntries(emails.map((e) => [e, {}]));
      const tAgg = {};
      for (const s of sessList) {
        const em = who(s);
        if (!pMap[em]) continue;
        for (const q of s.questions || []) {
          if (q.score == null || !q.topicTitle) continue;
          const v = q.score * 10;
          (pMap[em][q.topicTitle] ||= []).push(v);
          (tAgg[q.topicTitle] ||= []).push(v);
        }
      }
      const cols = Object.entries(tAgg).map(([t, v]) => ({ t, n: v.length })).sort((a, b) => b.n - a.n).slice(0, 12).map((x) => x.t);
      return { topics: cols, rows: emails.map((e) => ({ email: e, name: nameOf[e] || e, cells: cols.map((t) => avg(pMap[e][t] || [])) })) };
    };
    const heatmapByViva = Object.fromEntries(
      assignmentRows.map((a) => [a._id, buildHeatmap(sessions.filter((s) => s.assignmentId === a._id))])
    );

    // Classroom Results tab: single-viva topic breakdown + overall across all vivas & homework
    const resultsVivas = assignmentRows.map((a) => {
      const aSess = sessions.filter((s) => s.assignmentId === a._id);
      const hm = heatmapByViva[a._id] || { topics: [], rows: [] };
      const rows = emails.map((e) => {
        const best = aSess
          .filter((s) => who(s) === e)
          .sort((x, y) => (y.totalScore || 0) - (x.totalScore || 0))[0];
        const hmRow = hm.rows.find((r) => r.email === e);
        const topicScores = Object.fromEntries(hm.topics.map((t, i) => [t, hmRow ? hmRow.cells[i] : null]));
        return {
          email: e,
          name: nameOf[e] || e,
          sessionId: best ? String(best._id) : null,
          score: best?.totalScore ?? null,
          maxScore: best?.maxScore ?? ((assignments.find((x) => String(x._id) === a._id)?.count || 5) * 10),
          pct: best ? pct(best.totalScore, best.maxScore) : null,
          topicScores,
        };
      });
      return { _id: a._id, title: a.title, topics: hm.topics, rows };
    });

    const resultsHomework = hwList.map((h) => ({ _id: String(h._id), title: h.title, maxMarks: h.maxMarks }));
    const resultsOverall = emails.map((e) => {
      const vivaScores = {};
      const allPcts = [];
      for (const rv of resultsVivas) {
        const r = rv.rows.find((x) => x.email === e);
        vivaScores[rv._id] = r ? { pct: r.pct, score: r.score, maxScore: r.maxScore, sessionId: r.sessionId } : null;
        if (r?.pct != null) allPcts.push(r.pct);
      }
      const hwScores = {};
      for (const hw of resultsHomework) {
        const sub = hwSubs.find((s) => s.homeworkId === hw._id && s.email === e);
        const p = sub?.marks != null ? pct(sub.marks, hw.maxMarks) : null;
        hwScores[hw._id] = sub?.marks != null ? { pct: p, marks: sub.marks, maxMarks: hw.maxMarks } : null;
        if (p != null) allPcts.push(p);
      }
      return { email: e, name: nameOf[e] || e, vivaScores, hwScores, overallPct: avg(allPcts) };
    });

    res.json({
      success: true,
      classroom: { _id: String(group._id), name: group.name, description: group.description || "", createdAt: group.createdAt },
      kpis: {
        students: emails.length, joined: students.filter((s) => s.joined).length,
        avgScore: avg(ranked.map((r) => r.avgScore)),
        active7: students.filter((s) => s.lastActive && now - new Date(s.lastActive).getTime() < 7 * DAY).length,
        triedViva: students.filter((s) => s.vivas > 0).length,
        vivas: sessions.length, chats: chats.length, questionsAsked: msgCount,
        coverage: avg(students.map((s) => s.coverage)),
        docs: files.length, assignments: assignmentRows.length,
        keyPoints: avg(students.map((s) => s.keyPoints).filter((x) => x != null)),
      },
      students, topics: topicList, heatmap, heatmapByViva, docs, assignments: assignmentRows, trend, weeks, daily, distribution, statusCount,
      results: { vivas: resultsVivas, homework: resultsHomework, overall: resultsOverall },
    });
  } catch (err) {
    console.error("GET /teacher/classrooms/:id/overview error:", err);
    res.status(500).json({ success: false, message: "Failed to load classroom overview" });
  }
});

/**
 * POST /api/teacher/students/verify  body: { emails: string[] }
 * Checks each email against registered users so a teacher can't add a
 * teacher / institution account to a class as a student.
 */
router.post("/teacher/students/verify", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const emails = [...new Set((req.body?.emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 1000);
    const users = await User.find({ email: { $in: emails } }).select("email name role").lean();
    const byEmail = Object.fromEntries(users.map((u) => [u.email, u]));
    const results = emails.map((email) => {
      const u = byEmail[email];
      if (!u) return { email, status: "not_registered" };
      if (String(u._id) === String(req.dbUser._id)) return { email, status: "self", name: u.name };
      if (u.role === "teacher" || u.role === "institution_admin") return { email, status: u.role, name: u.name };
      return { email, status: u.role === "student" ? "student" : "no_role", name: u.name };
    });
    res.json({ success: true, results });
  } catch (err) {
    console.error("POST /teacher/students/verify error:", err);
    res.status(500).json({ success: false, message: "Verification failed" });
  }
});

/**
 * GET /api/teacher/vivas/:sessionId — full viva report for the teacher who owns the doc.
 * Includes every question with transcript, score, verdict, covered / missed key points,
 * feedback, reference answer and source excerpt, plus timing, integrity and context.
 */
router.get("/teacher/vivas/:sessionId", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    if (!/^[a-f0-9]{24}$/i.test(req.params.sessionId)) return res.status(400).json({ success: false, message: "Invalid id" });
    const s = await EvaluationSession.findById(req.params.sessionId).lean();
    if (!s) return res.status(404).json({ success: false, message: "Viva not found" });
    const file = await UserFile.findOne({ _id: s.fileId, userId: teacherId }).select("fileName").lean();
    if (!file) return res.status(404).json({ success: false, message: "Viva not found" });

    const student = await User.findById(s.userId).select("name email profilePicture").lean().catch(() => null);
    const email = (s.userEmail || student?.email || "").toLowerCase();
    const [assignment, section, classes] = await Promise.all([
      s.assignmentId ? VivaAssignment.findById(s.assignmentId).select("title difficulty count answerTimeSec sectionTitle createdAt").lean() : null,
      s.sectionId && /^[a-f0-9]{24}$/i.test(s.sectionId) ? PermissionSection.findById(s.sectionId).select("title pageStart pageEnd").lean() : null,
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId, "members.email": email }).select("name").lean(),
    ]);

    // Per-question timing: time between consecutive answers (first one from session start)
    let prev = new Date(s.createdAt).getTime();
    const questions = (s.questions || []).map((q, i) => {
      const at = q.answeredAt ? new Date(q.answeredAt).getTime() : null;
      const took = at ? Math.max(0, Math.round((at - prev) / 1000)) : null;
      if (at) prev = at;
      const words = q.transcript ? q.transcript.trim().split(/\s+/).filter(Boolean).length : 0;
      return {
        index: i + 1, topic: q.topicTitle || "", question: q.question, transcript: q.transcript, words,
        score: q.score, verdict: q.verdict, feedback: q.feedback,
        coveredPoints: q.coveredPoints || [], missingPoints: q.missingPoints || [], keyPoints: q.keyPoints || [],
        referenceAnswer: q.referenceAnswer || "", sourceExcerpt: q.sourceExcerpt || "",
        answeredAt: q.answeredAt, secondsTaken: took,
      };
    });
    const answered = questions.filter((q) => q.score != null);
    const covered = answered.reduce((n, q) => n + q.coveredPoints.length, 0);
    const missed = answered.reduce((n, q) => n + q.missingPoints.length, 0);
    const times = answered.map((q) => q.secondsTaken).filter((x) => x != null);

    // Topic breakdown within this viva
    const byTopic = {};
    answered.forEach((q) => (byTopic[q.topic || "General"] ||= []).push(q.score * 10));

    // Context: student's other attempts on this doc, and peers on the same assignment
    const [history, peers] = await Promise.all([
      EvaluationSession.find({ fileId: s.fileId, status: "completed", $or: [{ userId: s.userId }, ...(email ? [{ userEmail: email }] : [])] })
        .select("totalScore maxScore completedAt createdAt assignmentId").sort({ createdAt: 1 }).lean(),
      s.assignmentId ? EvaluationSession.find({ assignmentId: s.assignmentId, status: "completed" }).select("totalScore maxScore userId").lean() : [],
    ]);
    const peerScores = peers.map((x) => pct(x.totalScore, x.maxScore)).filter((x) => x != null).sort((a, b) => b - a);
    const myPct = pct(s.totalScore, s.maxScore);

    res.json({
      success: true,
      viva: {
        _id: String(s._id), status: s.status, difficulty: s.difficulty, answerTimeSec: s.answerTimeSec,
        startedAt: s.createdAt, completedAt: s.completedAt,
        durationSec: s.completedAt ? Math.round((new Date(s.completedAt) - new Date(s.createdAt)) / 1000) : null,
        score: myPct, totalScore: s.totalScore, maxScore: s.maxScore,
        integrity: { tabSwitches: s.tabSwitches || 0, fullscreenExits: s.fullscreenExits || 0 },
        activityLog: s.activityLog || [],
        report: s.report || {},
      },
      student: { email, name: student?.name || email, picture: student?.profilePicture || null, classes: classes.map((c) => ({ _id: String(c._id), name: c.name })) },
      doc: { _id: String(s.fileId), fileName: file.fileName, section: section ? { title: section.title, pages: `${section.pageStart}–${section.pageEnd}` } : null },
      assignment: assignment ? { _id: String(assignment._id), title: assignment.title, difficulty: assignment.difficulty, count: assignment.count, answerTimeSec: assignment.answerTimeSec, section: assignment.sectionTitle } : null,
      stats: {
        questions: questions.length, answered: answered.length,
        keyPoints: { covered, missed, coverage: covered + missed ? Math.round((covered / (covered + missed)) * 100) : null },
        avgAnswerSec: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
        avgWords: answered.length ? Math.round(answered.reduce((n, q) => n + q.words, 0) / answered.length) : null,
        verdicts: answered.reduce((m, q) => ((m[q.verdict || "unrated"] = (m[q.verdict || "unrated"] || 0) + 1), m), {}),
      },
      topics: Object.entries(byTopic).map(([topic, v]) => ({ topic, score: avg(v), questions: v.length })),
      questions,
      history: history.map((h) => ({ _id: String(h._id), score: pct(h.totalScore, h.maxScore), date: h.completedAt || h.createdAt, current: String(h._id) === String(s._id) })),
      peers: s.assignmentId ? { count: peerScores.length, avg: avg(peerScores), rank: myPct != null ? peerScores.indexOf(myPct) + 1 : null } : null,
    });
  } catch (err) {
    console.error("GET /teacher/vivas/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to load viva" });
  }
});

/**
 * GET /api/teacher/assignments — every viva assignment with progress and a status
 * used by the Assignments table: overdue · due_week · review · completed · active.
 */
router.get("/teacher/assignments", paginate("assignments", {
  // ?cls=<classroom name> ?status= ?q=
  filter: (req, r) => {
    const cls = String(req.query.cls || "all"), st = String(req.query.status || "all");
    return (cls === "all" || r.classes.includes(cls)) && (st === "all" || r.status === st) && matchQ(req, r, ["title", "doc", "section"]);
  },
  extra: (req, rows) => {
    const cls = String(req.query.cls || "all");
    const inClass = rows.filter((r) => cls === "all" || r.classes.includes(cls));
    const counts = { all: inClass.length };
    for (const r of inClass) counts[r.status] = (counts[r.status] || 0) + 1;
    return { counts };
  },
}), requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const DAY = 864e5, now = Date.now();
    const [list, groups] = await Promise.all([
      VivaAssignment.find({ ownerId: teacherId }).sort({ createdAt: -1 }).lean(),
      StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members archived").lean(),
    ]);
    const ids = list.map((a) => String(a._id));
    const fileIds = [...new Set(list.map((a) => a.fileId))];
    const [files, sessions] = await Promise.all([
      UserFile.find({ _id: { $in: fileIds } }).select("fileName").lean(),
      EvaluationSession.find({ assignmentId: { $in: ids } }).select("assignmentId userId userEmail status totalScore maxScore completedAt createdAt").lean(),
    ]);
    const fname = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const gById = Object.fromEntries(groups.map((g) => [String(g._id), g]));
    const classesOf = {};
    groups.forEach((g) => g.members.forEach((m) => (classesOf[m.email] ||= new Set()).add(g.name)));

    const rows = list.map((a) => {
      const id = String(a._id);
      const target = a.studentEmails || [];
      const mine = sessions.filter((x) => x.assignmentId === id);
      const done = mine.filter((x) => x.status === "completed");
      const doneEmails = new Set(done.map((x) => (x.userEmail || "").toLowerCase()));
      const startedEmails = new Set(mine.map((x) => (x.userEmail || "").toLowerCase()));
      const completed = target.filter((e) => doneEmails.has(e)).length;
      const started = target.filter((e) => startedEmails.has(e) && !doneEmails.has(e)).length;
      const lastSub = done.map((x) => new Date(x.completedAt || x.createdAt).getTime()).sort().pop() || null;
      const due = a.dueAt ? new Date(a.dueAt).getTime() : null;
      const allDone = target.length > 0 && completed >= target.length;
      const needsReview = lastSub && (!a.reviewedAt || lastSub > new Date(a.reviewedAt).getTime());
      const status = allDone ? (needsReview ? "review" : "completed")
        : due && due < now ? "overdue"
        : due && due - now <= 7 * DAY ? "due_week"
        : needsReview ? "review" : "active";
      const classNames = [...new Set([...(a.groupIds || []).map((g) => gById[g]?.name).filter(Boolean), ...target.flatMap((e) => [...(classesOf[e] || [])])])];
      return {
        _id: id, title: a.title, fileId: a.fileId, doc: fname[a.fileId] || "", section: a.sectionTitle || "Whole doc",
        difficulty: a.difficulty, count: a.count, answerTimeSec: a.answerTimeSec,
        createdAt: a.createdAt, dueAt: a.dueAt, reviewedAt: a.reviewedAt, lastSubmissionAt: lastSub ? new Date(lastSub) : null,
        classes: classNames, target: target.length, completed, started, notStarted: target.length - completed - started,
        avgScore: avg(done.map((x) => pct(x.totalScore, x.maxScore)).filter((x) => x != null)),
        newSubmissions: needsReview ? done.filter((x) => !a.reviewedAt || new Date(x.completedAt || x.createdAt) > new Date(a.reviewedAt)).length : 0,
        status,
      };
    });
    res.json({ success: true, assignments: rows, classrooms: groups.filter((g) => !g.archived).map((g) => g.name) });
  } catch (err) {
    console.error("GET /teacher/assignments error:", err);
    res.status(500).json({ success: false, message: "Failed to load assignments" });
  }
});

/**
 * GET /api/teacher/topics/detail?name=… — one concept across this teacher's docs:
 * where it comes from, every question asked on it, and each student's result.
 */
router.get("/teacher/topics/detail", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const name = String(req.query.name || "").trim();
    if (!name) return res.status(400).json({ success: false, message: "Topic name required" });
    const [files, teacherAssigns] = await Promise.all([
      UserFile.find({ userId: teacherId }).select("fileName").lean(),
      VivaAssignment.find({ ownerId: teacherId }).select("_id").lean(),
    ]);
    const fileIds = files.map((f) => String(f._id));
    const assignIds = teacherAssigns.map((a) => String(a._id));
    const fname = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    ensureConceptLabels(fileIds);
    const topicSessScope = [
      ...(fileIds.length ? [{ fileId: { $in: fileIds } }] : []),
      ...(assignIds.length ? [{ assignmentId: { $in: assignIds } }] : []),
    ];
    const sessions = topicSessScope.length
      ? await EvaluationSession.find({ $or: topicSessScope, status: "completed", "questions.topicTitle": name })
          .select("userId userEmail fileId sectionId assignmentId questions completedAt createdAt").lean()
      : [];
    const users = await User.find({ _id: { $in: sessions.map((x) => x.userId).filter((i) => /^[a-f0-9]{24}$/i.test(i || "")) } }).select("name email").lean();
    const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));
    const groups = await StudentGroup.find({ kind: { $ne: "group" }, ownerId: teacherId }).select("name members").lean();

    const answers = [];
    for (const s of sessions) {
      const u = byId[s.userId];
      const email = (s.userEmail || u?.email || "").toLowerCase();
      for (const q of s.questions || []) {
        if (q.topicTitle !== name) continue;
        answers.push({
          vivaId: String(s._id), email, name: u?.name || email, doc: fname[s.fileId] || "", docId: s.fileId, parentTopic: q.parentTopic || "",
          question: q.question, score: q.score, verdict: q.verdict, transcript: q.transcript, feedback: q.feedback,
          covered: q.coveredPoints || [], missed: q.missingPoints || [], keyPoints: q.keyPoints || [], sourceExcerpt: q.sourceExcerpt || "",
          at: q.answeredAt || s.completedAt || s.createdAt,
          classes: groups.filter((g) => g.members.some((m) => m.email === email)).map((g) => g.name),
        });
      }
    }
    answers.sort((a, b) => new Date(b.at) - new Date(a.at));
    const scored = answers.filter((a) => a.score != null);
    const perStudent = {};
    scored.forEach((a) => (perStudent[a.email] ||= { email: a.email, name: a.name, classes: a.classes, scores: [] }).scores.push(a.score * 10));
    const missedCount = {};
    answers.forEach((a) => a.missed.forEach((m) => (missedCount[m] = (missedCount[m] || 0) + 1)));

    res.json({
      success: true,
      topic: name,
      parents: [...new Set(answers.map((a) => a.parentTopic).filter(Boolean))],
      docs: [...new Map(answers.map((a) => [a.docId, { _id: a.docId, fileName: a.doc }])).values()],
      score: avg(scored.map((a) => a.score * 10)),
      answers: answers.length,
      students: Object.values(perStudent).map((p) => ({ ...p, avg: avg(p.scores), attempts: p.scores.length })).sort((a, b) => a.avg - b.avg),
      commonlyMissed: Object.entries(missedCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([point, n]) => ({ point, n })),
      items: answers,
    });
  } catch (err) {
    console.error("GET /teacher/topics/detail error:", err);
    res.status(500).json({ success: false, message: "Failed to load topic" });
  }
});

/**
 * GET /api/teacher/live-vivas
 * Returns all currently in-progress viva sessions for this teacher's assignments/docs.
 */
router.get("/teacher/live-vivas", requireRole("teacher", "institution_admin"), async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    const [assignments, files, classes] = await Promise.all([
      VivaAssignment.find({ ownerId: teacherId }).select("title fileId sectionTitle difficulty count groupIds").lean(),
      UserFile.find({ userId: teacherId }).select("fileName").lean(),
      StudentGroup.find({ ownerId: teacherId, kind: { $ne: "group" }, archived: { $ne: true } }).select("name linkedGroups").lean(),
    ]);
    const aIds = assignments.map((a) => String(a._id));
    const fIds = files.map((f) => String(f._id));
    const sessions = (aIds.length || fIds.length)
      ? await EvaluationSession.find({
          status: "in_progress",
          $or: [
            ...(aIds.length ? [{ assignmentId: { $in: aIds } }] : []),
            ...(fIds.length ? [{ fileId: { $in: fIds } }] : []),
          ],
        })
          .select("assignmentId fileId userId userEmail difficulty currentIndex questions.answeredAt totalScore maxScore tabSwitches fullscreenExits createdAt updatedAt")
          .sort({ updatedAt: -1 })
          .lean()
      : [];

    const aBy = Object.fromEntries(assignments.map((a) => [String(a._id), a]));
    const fBy = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const cName = Object.fromEntries(classes.map((c) => [String(c._id), c.name]));
    const classesOf = (gids = []) => [...new Set(gids.flatMap((id) => (cName[id] ? [id] : classes.filter((c) => (c.linkedGroups || []).includes(id)).map((c) => String(c._id)))))];
    const emails = [...new Set(sessions.map((s) => String(s.userEmail || "").toLowerCase()).filter(Boolean))];
    const users = emails.length ? await User.find({ email: { $in: emails } }).select("email name profilePicture").lean() : [];
    const uBy = Object.fromEntries(users.map((u) => [String(u.email || "").toLowerCase(), u]));

    const live = sessions.map((s) => {
      const a = s.assignmentId ? aBy[s.assignmentId] : null;
      const email = String(s.userEmail || "").toLowerCase();
      const u = uBy[email];
      const answered = (s.questions || []).filter((q) => q.answeredAt).length;
      const l = getLiveState(s._id);
      const connected = !!(l && l.connected && Date.now() - l.updatedAt <= 5 * 60 * 1000);
      if (!connected && answered === 0 && (s.currentIndex || 0) === 0) return null;
      const classIds = a ? classesOf(a.groupIds || []) : [];
      return {
        sessionId: String(s._id),
        assignmentId: s.assignmentId || "",
        title: a ? String(a.title || "").replace(/^viva:\s*/i, "") : (fBy[s.fileId] || "Practice Viva"),
        fileName: fBy[s.fileId] || "Document",
        sectionTitle: a?.sectionTitle || "",
        difficulty: s.difficulty,
        studentEmail: email,
        studentName: u?.name || email,
        studentPicture: u?.profilePicture || null,
        connected,
        phase: connected ? (l?.phase || "ready") : "offline",
        caption: l?.caption || "",
        events: l?.events || [],
        tabSwitches: s.tabSwitches || 0,
        fullscreenExits: s.fullscreenExits || 0,
        classIds,
        classroomNames: classIds.map((id) => cName[id]).filter(Boolean),
        currentIndex: s.currentIndex || 0,
        answered,
        totalQuestions: (s.questions || []).length || a?.count || 5,
        totalScore: s.totalScore || 0,
        maxScore: s.maxScore || ((s.questions || []).length || a?.count || 5) * 10,
        startedAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    }).filter(Boolean);

    res.json({
      success: true,
      live,
      classrooms: classes.map((c) => ({ _id: String(c._id), name: c.name })),
    });
  } catch (err) {
    console.error("GET /teacher/live-vivas:", err);
    res.status(500).json({ success: false, message: "Failed to load live vivas" });
  }
});

export default router;
