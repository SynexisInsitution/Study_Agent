import express from "express";
import { studentClassFilter } from "../services/workspaceContext.js";
import mongoose from "mongoose";
import StudentGroup from "../models/studentGroup.js";
import Notification from "../models/notification.js";
import UserFile from "../models/userFile.js";
import User from "../models/user.js";
import PermissionSection from "../models/permissionSection.js";
import SectionGrant from "../models/sectionGrant.js";
import Topic from "../models/topic.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import Announcement from "../models/announcement.js";
import ClassEvent from "../models/classEvent.js";
import StreamComment from "../models/streamComment.js";
import { Institution } from "../models/institution.js";
import { ROUNDS_ENABLED, roundsVisibleFilter } from "../services/features.js";

const router = express.Router();
const isId = (v) => mongoose.isValidObjectId(v);
const meEmail = (req) => String(req.user?.email || "").toLowerCase();
const meUserId = (req) => String(req.user?.userId || "");
const pctOf = (score, max) => (score != null && max > 0 ? Math.round((score / max) * 100) : null);
const avgOf = (nums) => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null);

/** Helper: all classroom + linkedGroup IDs for joined classrooms. */
const classAndGroupIds = (classes) => [...new Set(classes.flatMap((c) => [String(c._id), ...(c.linkedGroups || [])]))];
const assignedFilter = (email, classes) => {
  const ids = classAndGroupIds(classes);
  return ids.length ? { $or: [{ studentEmails: email }, { groupIds: { $in: ids } }] } : { studentEmails: email };
};

/**
 * Helper: the round pipeline as this student sees it.
 * Rounds they're in are named + linkable; rounds they haven't reached are shown
 * only as "Round N" (no name, no link) so they know the stage exists.
 */
async function studentPipeline(c, email) {
  if (!c.pipelineId) return null;
  const rounds = await StudentGroup.find({ ownerId: c.ownerId, pipelineId: c.pipelineId, kind: { $ne: "group" }, archived: { $ne: true } })
    .select("name round members.email").sort({ round: 1, createdAt: 1 }).lean();
  if (rounds.length < 2) return null;
  return {
    round: c.round || 1,
    rounds: rounds.map((r) => {
      const reached = r.members.some((m) => m.email === email);
      return {
        round: r.round || 1,
        reached,
        current: String(r._id) === String(c._id),
        ...(reached ? { _id: String(r._id), name: r.name } : {}),
      };
    }),
  };
}

/** Helper: joined (non-pending, non-archived) classrooms for this student. */
async function joinedClassrooms(email) {
  const [groups, pending] = await Promise.all([
    StudentGroup.find({ kind: { $ne: "group" }, "members.email": email, archived: { $ne: true }, ...roundsVisibleFilter(), ...studentClassFilter() }).lean(),
    Notification.find({ email, type: "class_invite", status: "pending" }).select("data").lean(),
  ]);
  const pendingIds = new Set(pending.map((p) => String(p.data?.groupId)));
  return groups.filter((g) => !pendingIds.has(String(g._id)));
}

/**
 * GET /api/student/overview
 * Overview dashboard: KPIs, joined classrooms (with per-class avg marks),
 * unified assignments list (written + vivas), and recent marks.
 */
router.get("/student/overview", async (req, res) => {
  try {
    const email = meEmail(req);
    const userId = meUserId(req);

    const classes = await joinedClassrooms(email);
    const classIds = classes.map((c) => String(c._id));
    const ownerIds = [...new Set(classes.map((c) => c.ownerId).filter(isId))];
    const wsIds = [...new Set(classes.map((c) => c.workspaceId).filter(isId))];

    const [owners, insts, docAssigns, hwList, vivaList, grants] = await Promise.all([
      User.find({ _id: { $in: ownerIds } }).select("name profilePicture").lean(),
      wsIds.length ? Institution.find({ _id: { $in: wsIds } }).select("name").lean() : [],
      ClassDocAssignment.find({ detachedAt: null, groupId: { $in: classIds } }).lean(),
      Homework.find(assignedFilter(email, classes)).sort({ dueAt: 1, createdAt: -1 }).lean(),
      VivaAssignment.find(assignedFilter(email, classes)).sort({ dueAt: 1, createdAt: -1 }).lean(),
      SectionGrant.find({ grantedToEmail: email, status: "active" }).lean(),
    ]);

    const hwIds = hwList.map((h) => String(h._id));
    const vivaIds = vivaList.map((v) => String(v._id));
    const fileIds = [...new Set([...docAssigns.map((a) => a.fileId), ...grants.map((g) => g.fileId), ...vivaList.map((v) => v.fileId)].filter(isId))];

    const [hwSubs, vivaSessions, files] = await Promise.all([
      HomeworkSubmission.find({ homeworkId: { $in: hwIds }, email }).lean(),
      EvaluationSession.find({ $or: [{ userId }, { userEmail: email }], ...(vivaIds.length ? {} : { assignmentId: null }) })
        .select("assignmentId fileId status totalScore maxScore currentIndex questions.answeredAt completedAt createdAt")
        .sort({ createdAt: -1 })
        .lean(),
      UserFile.find({ _id: { $in: fileIds } }).select("fileName").lean(),
    ]);

    const ownerBy = Object.fromEntries(owners.map((o) => [String(o._id), o]));
    const instBy = Object.fromEntries(insts.map((i) => [String(i._id), i.name]));
    const fileBy = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const subByHw = Object.fromEntries(hwSubs.map((s) => [String(s.homeworkId), s]));
    const classNameBy = Object.fromEntries(classes.map((c) => [String(c._id), c.name]));
    const classTeacherBy = Object.fromEntries(classes.map((c) => [String(c._id), ownerBy[c.ownerId]?.name || "Teacher"]));

    // Best completed session or latest in-progress session per viva assignment
    const sessionsByViva = new Map();
    for (const s of vivaSessions) {
      if (!s.assignmentId) continue;
      const list = sessionsByViva.get(s.assignmentId) || [];
      list.push(s);
      sessionsByViva.set(s.assignmentId, list);
    }

    const assignments = [
      ...hwList.map((h) => {
        const s = subByHw[String(h._id)];
        const status = s ? (s.marks != null ? "graded" : "submitted") : "pending";
        const pct = s?.marks != null ? pctOf(s.marks, h.maxMarks) : null;
        const clsName = (h.groupIds || []).map((id) => classNameBy[id]).find(Boolean) || "Class";
        return {
          _id: String(h._id),
          kind: "homework",
          title: h.title,
          classroom: clsName,
          groupIds: h.groupIds || [],
          dueAt: h.dueAt || null,
          createdAt: h.createdAt,
          status,
          score: s?.marks ?? null,
          maxScore: h.maxMarks,
          pct,
          feedback: s?.feedback || "",
          gradedAt: s?.gradedAt || null,
          submittedAt: s?.submittedAt || null,
        };
      }),
      ...vivaList.map((v) => {
        const list = sessionsByViva.get(String(v._id)) || [];
        const completed = list.filter((x) => x.status === "completed");
        const best = completed.sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))[0];
        const inProg = list.find((x) => x.status === "in_progress" && ((x.currentIndex || 0) > 0 || (x.questions || []).some((q) => q.answeredAt)));
        const status = best ? "completed" : inProg ? "in_progress" : "pending";
        const maxScore = best?.maxScore || v.count * 10;
        const pct = best ? pctOf(best.totalScore, maxScore) : null;
        const clsName = (v.groupIds || []).map((id) => classNameBy[id]).find(Boolean) || "Class";
        return {
          _id: String(v._id),
          kind: "viva",
          title: String(v.title || "").replace(/^viva:\s*/i, ""),
          classroom: clsName,
          teacher: ownerBy[v.ownerId]?.name || (v.groupIds || []).map((id) => classTeacherBy[id]).find(Boolean) || "Teacher",
          fileName: fileBy[v.fileId] || "Doc",
          sectionTitle: v.sectionTitle || "",
          count: v.count,
          difficulty: v.difficulty,
          answerTimeSec: v.answerTimeSec || 90,
          groupIds: v.groupIds || [],
          dueAt: v.dueAt || null,
          createdAt: v.createdAt,
          status,
          score: best?.totalScore ?? null,
          maxScore,
          pct,
          sessionId: best ? String(best._id) : inProg ? String(inProg._id) : null,
          completedAt: best?.completedAt || null,
        };
      }),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const marks = assignments
      .filter((a) => a.pct != null)
      .sort((a, b) => new Date(b.gradedAt || b.completedAt || b.createdAt) - new Date(a.gradedAt || a.completedAt || a.createdAt));

    const classSummaries = classes.map((c) => {
      const cid = String(c._id);
      const ids = new Set([cid, ...(c.linkedGroups || [])]);
      const clsAssigns = assignments.filter((a) => a.groupIds.some((g) => ids.has(g)));
      const clsPcts = clsAssigns.map((a) => a.pct).filter((x) => x != null);
      const clsDocs = new Set(docAssigns.filter((d) => d.groupId === cid && fileBy[d.fileId]).map((d) => d.fileId));
      return {
        _id: cid,
        name: c.name,
        round: ROUNDS_ENABLED && c.pipelineId ? c.round || 1 : null,
        pipelineId: ROUNDS_ENABLED ? c.pipelineId || null : null,
        description: c.description || "",
        teacher: ownerBy[c.ownerId]?.name || "Teacher",
        teacherPicture: ownerBy[c.ownerId]?.profilePicture || null,
        institution: (c.workspaceId && instBy[String(c.workspaceId)]) || null,
        students: c.members.length,
        docsCount: clsDocs.size,
        assignmentsCount: clsAssigns.length,
        pendingCount: clsAssigns.filter((a) => a.status === "pending" || a.status === "in_progress").length,
        avgMarks: avgOf(clsPcts),
      };
    });

    const activeDocIds = new Set([
      ...grants.filter((g) => (g.sections || []).length > 0).map((g) => g.fileId),
      ...docAssigns.map((d) => d.fileId),
    ].filter((fid) => fileBy[fid]));

    res.json({
      success: true,
      kpis: {
        classrooms: classes.length,
        assignmentsTotal: assignments.length,
        assignmentsPending: assignments.filter((a) => a.status === "pending" || a.status === "in_progress").length,
        docs: activeDocIds.size,
        avgMarks: avgOf(marks.map((m) => m.pct)),
        gradedCount: marks.length,
      },
      classrooms: classSummaries,
      assignments,
      marks,
    });
  } catch (err) {
    console.error("GET /student/overview:", err);
    res.status(500).json({ success: false, message: "Failed to load student overview" });
  }
});

/**
 * GET /api/student/classrooms/:id/overview
 * Classroom detail for a joined student: stream + comments, overview & avg marks,
 * performance breakdown, and assigned docs in this class.
 */
router.get("/student/classrooms/:id/overview", async (req, res) => {
  try {
    const email = meEmail(req);
    const userId = meUserId(req);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid classroom id" });

    const pending = await Notification.findOne({ email, type: "class_invite", status: "pending", "data.groupId": req.params.id })
      .select("_id actorName title body data createdAt").lean();
    if (pending) {
      // Send the invite so the page can show Accept / Decline right here
      return res.status(403).json({
        success: false,
        message: "Accept the class invitation first",
        invite: {
          _id: String(pending._id),
          className: pending.data?.groupName || "",
          from: pending.actorName || "",
          title: pending.title || "",
          body: pending.body || "",
          sentAt: pending.createdAt,
        },
      });
    }

    const c = await StudentGroup.findOne({ _id: req.params.id, kind: { $ne: "group" }, "members.email": email, archived: { $ne: true }, ...roundsVisibleFilter() }).lean();
    if (!c) return res.status(404).json({ success: false, message: "Classroom not found" });

    const cid = String(c._id);
    const ids = [cid, ...(c.linkedGroups || [])];

    const [owner, ann, hwList, vivaList, docAssigns, events, comments, grants] = await Promise.all([
      isId(c.ownerId) ? User.findById(c.ownerId).select("name profilePicture").lean() : null,
      Announcement.find({ classId: cid }).lean(),
      Homework.find({ ownerId: c.ownerId, groupIds: { $in: ids } }).lean(),
      VivaAssignment.find({ ownerId: c.ownerId, groupIds: { $in: ids } }).lean(),
      ClassDocAssignment.find({ detachedAt: null, groupId: cid }).lean(),
      ClassEvent.find({ classId: cid }).lean(),
      StreamComment.find({ classId: cid }).sort({ createdAt: 1 }).lean(),
      SectionGrant.find({ grantedToEmail: email, status: "active" }).lean(),
    ]);

    const fileIds = [...new Set([...docAssigns.map((d) => d.fileId), ...vivaList.map((v) => v.fileId)].filter(isId))];
    const sectionIds = docAssigns.flatMap((d) => (d.sections || []).map((s) => s.sectionId));

    const [files, sections, hwSubs, vivaSessions, docTopics] = await Promise.all([
      UserFile.find({ _id: { $in: fileIds } }).select("fileName totalPages uploadedAt").lean(),
      PermissionSection.find({ _id: { $in: sectionIds } }).select("title pageStart pageEnd parseStatus").lean(),
      HomeworkSubmission.find({ homeworkId: { $in: hwList.map((h) => String(h._id)) }, email }).lean(),
      EvaluationSession.find({ $or: [{ userId }, { userEmail: email }], assignmentId: { $in: vivaList.map((v) => String(v._id)) } })
        .select("assignmentId status totalScore maxScore currentIndex questions.answeredAt completedAt createdAt")
        .sort({ createdAt: -1 })
        .lean(),
      Topic.find({ fileId: { $in: fileIds }, level: 0 }).select("sectionId title").lean(),
    ]);

    const fileMap = Object.fromEntries(files.map((f) => [String(f._id), f]));
    const secMap = Object.fromEntries(sections.map((s) => [String(s._id), s]));
    const grantByFile = Object.fromEntries(grants.map((g) => [g.fileId, g]));
    const subByHw = Object.fromEntries(hwSubs.map((s) => [String(s.homeworkId), s]));

    // Assigned docs in this class, resolved with student's effective section modes
    const docs = docAssigns.map((d) => {
      const f = fileMap[d.fileId];
      if (!f) return null;
      const grant = grantByFile[d.fileId];
      const grantModes = Object.fromEntries((grant?.sections || []).map((s) => [String(s.sectionId), s.mode]));
      const secs = (d.sections || [])
        .map((s) => {
          const sid = String(s.sectionId);
          const ov = (d.overrides || []).find((o) => o.email === email && o.sectionId === sid);
          const effectiveMode = ov ? ov.mode : (grantModes[sid] || s.mode);
          if (effectiveMode === "none") return null;
          const info = secMap[sid];
          if (!info || info.parseStatus !== "parsed") return null;
          return {
            _id: sid,
            title: info.title || "Section",
            pageStart: info.pageStart || 1,
            pageEnd: info.pageEnd || 1,
            parseStatus: info.parseStatus || "unparsed",
            mode: effectiveMode,
            topics: docTopics.filter((t) => String(t.sectionId) === sid).map((t) => t.title),
          };
        })
        .filter(Boolean);
      if (!secs.length) return null;
      return {
        _id: d.fileId,
        fileName: f?.fileName || "Document",
        pages: f?.totalPages || null,
        assignedAt: d.createdAt,
        sections: secs,
      };
    }).filter(Boolean);

    // Performance & detailed items in this class
    const homework = hwList.map((h) => {
      const s = subByHw[String(h._id)];
      return {
        _id: String(h._id),
        kind: "homework",
        title: h.title,
        instructions: h.instructions || "",
        questions: (h.questions || []).map((q) => q.text),
        answerMode: h.answerMode || "file",
        announcements: h.announcements || [],
        dueAt: h.dueAt,
        createdAt: h.createdAt,
        status: s ? (s.marks != null ? "graded" : "submitted") : "pending",
        score: s?.marks ?? null,
        maxScore: h.maxMarks,
        pct: s?.marks != null ? pctOf(s.marks, h.maxMarks) : null,
        feedback: s?.feedback || "",
        submission: s ? {
          _id: String(s._id),
          fileName: s.fileName,
          submittedAt: s.submittedAt,
          marks: s.marks ?? null,
          feedback: s.feedback || "",
          answers: (s.answers || []).map((x) => ({ qIndex: x.qIndex, text: x.text, fileName: x.fileName, hasFile: !!x.s3Key })),
        } : null,
        at: s?.gradedAt || s?.submittedAt || h.createdAt,
      };
    }).sort((a, b) => new Date(b.at) - new Date(a.at));

    const vivas = vivaList.map((v) => {
      const attempts = vivaSessions.filter((s) => s.assignmentId === String(v._id));
      const completed = attempts.filter((s) => s.status === "completed");
      const best = completed.sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))[0];
      const inProg = attempts.find((s) => s.status === "in_progress" && ((s.currentIndex || 0) > 0 || (s.questions || []).some((q) => q.answeredAt)));
      const maxScore = best?.maxScore || v.count * 10;
      return {
        _id: String(v._id),
        kind: "viva",
        title: String(v.title || "").replace(/^viva:\s*/i, ""),
        fileId: v.fileId,
        fileName: fileMap[v.fileId]?.fileName || "Doc",
        sectionTitle: v.sectionTitle || "",
        count: v.count,
        difficulty: v.difficulty,
        answerTimeSec: v.answerTimeSec || 90,
        dueAt: v.dueAt,
        createdAt: v.createdAt,
        status: best ? "completed" : inProg ? "in_progress" : "pending",
        score: best?.totalScore ?? null,
        maxScore,
        pct: best ? pctOf(best.totalScore, maxScore) : null,
        sessionId: best ? String(best._id) : inProg ? String(inProg._id) : null,
        attempts: attempts.length,
        at: best?.completedAt || v.createdAt,
      };
    }).sort((a, b) => new Date(b.at) - new Date(a.at));

    const hwPerf = homework;
    const vivaPerf = vivas;
    const allPerf = [...hwPerf, ...vivaPerf];
    const scoredPcts = allPerf.map((p) => p.pct).filter((x) => x != null);
    const doneCount = allPerf.filter((p) => p.status === "graded" || p.status === "submitted" || p.status === "completed").length;

    // Stream items (announcements + assignments + vivas + events + docs)
    const hwById = Object.fromEntries(homework.map((h) => [h._id, h]));
    const vivaById = Object.fromEntries(vivas.map((v) => [v._id, v]));
    const stream = [
      ...ann.map((a) => ({ kind: "announcement", _id: String(a._id), text: a.text, pinned: a.pinned, at: a.createdAt, editedAt: a.updatedAt > a.createdAt ? a.updatedAt : null })),
      ...hwList.map((h) => {
        const hp = hwById[String(h._id)];
        return { kind: "assignment", _id: String(h._id), title: h.title, meta: `${h.questions.length} question${h.questions.length === 1 ? "" : "s"} · ${h.maxMarks} marks`, dueAt: h.dueAt, at: h.createdAt, status: hp?.status || "pending", score: hp?.score ?? null, maxScore: h.maxMarks, pct: hp?.pct ?? null, href: "/student/assignments" };
      }),
      ...vivaList.map((v) => {
        const vp = vivaById[String(v._id)];
        return { kind: "viva", _id: String(v._id), title: v.title, meta: `${fileMap[v.fileId]?.fileName || "Doc"}${v.sectionTitle ? ` · ${v.sectionTitle}` : ""} · ${v.count} questions · ${v.difficulty}`, dueAt: v.dueAt, at: v.createdAt, status: vp?.status || "pending", score: vp?.score ?? null, maxScore: vp?.maxScore ?? v.count * 10, pct: vp?.pct ?? null, sessionId: vp?.sessionId || null, href: "/student/assignments" };
      }),
      ...events.map((e) => ({ kind: "event", _id: String(e._id), title: e.title, description: e.description, location: e.location, startAt: e.startAt, endAt: e.endAt, dueAt: e.startAt, at: e.createdAt, meta: e.location || "" })),
      ...docs.map((d) => ({ kind: "doc", _id: String(d._id), title: d.fileName, meta: `${d.sections.length} section${d.sections.length === 1 ? "" : "s"} shared`, at: d.assignedAt, href: `/student/docs` })),
    ];
    stream.forEach((i) => {
      i.comments = comments
        .filter((cm) => cm.itemId === i._id && cm.itemKind === i.kind)
        .map((cm) => ({ _id: String(cm._id), name: cm.authorName || cm.authorEmail, email: cm.authorEmail, role: cm.role, text: cm.text, at: cm.createdAt }));
    });
    stream.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.at) - new Date(a.at));

    const studentsList = (c.members || [])
      .map((m) => ({ name: m.name || "", email: m.email }))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));

    const pipeline = ROUNDS_ENABLED ? await studentPipeline(c, email) : null;

    res.json({
      success: true,
      pipeline,
      classroom: {
        _id: cid,
        name: c.name,
        description: c.description || "",
        teacher: owner?.name || "Teacher",
        teacherPicture: owner?.profilePicture || null,
        students: c.members.length,
      },
      studentsList,
      stats: {
        avgMarks: avgOf(scoredPcts),
        homeworkGraded: hwPerf.filter((h) => h.status === "graded").length,
        homeworkTotal: hwPerf.length,
        vivasCompleted: vivaPerf.filter((v) => v.status === "completed").length,
        vivasTotal: vivaPerf.length,
        docsCount: docs.length,
        completionPct: allPerf.length ? Math.round((doneCount / allPerf.length) * 100) : null,
      },
      performance: allPerf.sort((a, b) => new Date(b.at) - new Date(a.at)),
      homework,
      vivas,
      docs,
      stream,
    });
  } catch (err) {
    console.error("GET /student/classrooms/:id/overview:", err);
    res.status(500).json({ success: false, message: "Failed to load classroom" });
  }
});

/**
 * GET /api/student/docs
 * All documents assigned to this student across all joined classrooms (or direct grants),
 * with sections, access modes, and classroom tags.
 */
router.get("/student/docs", async (req, res) => {
  try {
    const email = meEmail(req);
    const [grants, classes] = await Promise.all([
      SectionGrant.find({ grantedToEmail: email, status: "active" }).lean(),
      joinedClassrooms(email),
    ]);

    const activeGrants = grants.filter((g) => (g.sections || []).length > 0);
    const classIds = classes.map((c) => String(c._id));
    const classAssigns = classIds.length
      ? await ClassDocAssignment.find({ detachedAt: null, groupId: { $in: classIds } }).lean()
      : [];
    const fileIds = [...new Set([
      ...activeGrants.map((g) => g.fileId),
      ...classAssigns.map((a) => a.fileId),
    ])].filter(isId);

    const [files, sections, topics] = await Promise.all([
      UserFile.find({ _id: { $in: fileIds } }).select("fileName fileSize totalPages uploadedAt userId").lean(),
      PermissionSection.find({ fileId: { $in: fileIds } }).sort({ order: 1, pageStart: 1 }).lean(),
      Topic.find({ fileId: { $in: fileIds }, level: 0 }).select("sectionId title").lean(),
    ]);

    const ownerIds = [...new Set(files.map((f) => f.userId).filter(isId))];
    const owners = await User.find({ _id: { $in: ownerIds } }).select("name").lean();
    const ownerBy = Object.fromEntries(owners.map((o) => [String(o._id), o.name]));
    const classBy = Object.fromEntries(classes.map((c) => [String(c._id), c.name]));
    const secBy = Object.fromEntries(sections.map((s) => [String(s._id), s]));
    const grantByFile = Object.fromEntries(activeGrants.map((g) => [g.fileId, g]));

    const docs = files.map((f) => {
      const fid = String(f._id);
      const grant = grantByFile[fid];
      const docClasses = classAssigns
        .filter((a) => a.fileId === fid && classBy[a.groupId])
        .map((a) => ({ _id: a.groupId, name: classBy[a.groupId] }));

      const grantedSections = (grant?.sections || [])
        .map((gs) => {
          const s = secBy[String(gs.sectionId)];
          if (!s || gs.mode === "none") return null;
          const secTopics = topics.filter((t) => String(t.sectionId) === String(s._id)).map((t) => t.title);
          return {
            _id: String(s._id),
            title: s.title,
            pageStart: s.pageStart,
            pageEnd: s.pageEnd,
            parseStatus: s.parseStatus,
            mode: gs.mode,
            topics: secTopics,
          };
        })
        .filter(Boolean);

      if (!grantedSections.length && !docClasses.length) return null;

      return {
        _id: fid,
        fileName: f.fileName,
        fileSize: f.fileSize,
        pages: f.totalPages || null,
        uploadedAt: f.uploadedAt,
        teacher: ownerBy[f.userId] || "Teacher",
        classes: docClasses,
        sections: grantedSections,
      };
    }).filter(Boolean).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

    res.json({
      success: true,
      docs,
      classrooms: classes.map((c) => ({ _id: String(c._id), name: c.name })),
    });
  } catch (err) {
    console.error("GET /student/docs:", err);
    res.status(500).json({ success: false, message: "Failed to load docs" });
  }
});

/**
 * GET /api/student/docs/:fileId/sections/:sectionId
 * Returns one granted, parsed section's topics, summaries, and tags for the student.
 */
router.get("/student/docs/:fileId/sections/:sectionId", async (req, res) => {
  try {
    const email = meEmail(req);
    const { fileId, sectionId } = req.params;
    if (!isId(fileId) || !isId(sectionId)) {
      return res.status(400).json({ success: false, message: "Invalid id" });
    }

    const [file, section, grant] = await Promise.all([
      UserFile.findById(fileId).select("fileName").lean(),
      PermissionSection.findOne({ _id: sectionId, fileId }).select("title pageStart pageEnd parseStatus").lean(),
      SectionGrant.findOne({ fileId, grantedToEmail: email, status: "active" }).lean(),
    ]);

    if (!file || !section) return res.status(404).json({ success: false, message: "Section not found" });
    const granted = (grant?.sections || []).find((s) => String(s.sectionId) === String(sectionId));
    if (!granted || granted.mode === "none") {
      return res.status(403).json({ success: false, message: "You don't have access to this section" });
    }
    if (section.parseStatus !== "parsed") {
      return res.status(404).json({ success: false, message: "Section is not parsed yet" });
    }

    const topics = await Topic.find({ fileId, sectionId: section._id, level: { $lte: 1 } })
      .sort({ order: 1, pageStart: 1 })
      .select("level parentTopicId title summary subtopics")
      .lean();
    const mains = topics.filter((t) => t.level === 0);

    res.json({
      success: true,
      doc: { _id: String(file._id), fileName: file.fileName },
      section: {
        _id: String(section._id),
        title: section.title,
        pageStart: section.pageStart,
        pageEnd: section.pageEnd,
        parseStatus: section.parseStatus,
        mode: granted.mode,
        topics: mains.map((t) => {
          const childTags = topics
            .filter((x) => x.level === 1 && String(x.parentTopicId) === String(t._id))
            .map((x) => x.title);
          return {
            title: t.title,
            summary: t.summary || "",
            subtopics: childTags.length ? childTags : Array.isArray(t.subtopics) ? t.subtopics : [],
          };
        }),
      },
    });
  } catch (err) {
    console.error("GET /student/docs/:fileId/sections/:sectionId:", err);
    res.status(500).json({ success: false, message: "Couldn't load section" });
  }
});

/**
 * GET /api/student/results
 * Complete student results: overall avg, written homework marks & feedback,
 * voice viva scores & topic breakdown.
 */
router.get("/student/results", async (req, res) => {
  try {
    const email = meEmail(req);
    const userId = meUserId(req);

    const classes = await joinedClassrooms(email);
    const [hwList, vivaList, hwSubs, sessions] = await Promise.all([
      Homework.find(assignedFilter(email, classes)).sort({ createdAt: -1 }).lean(),
      VivaAssignment.find(assignedFilter(email, classes)).sort({ createdAt: -1 }).lean(),
      HomeworkSubmission.find({ email }).sort({ submittedAt: -1 }).lean(),
      EvaluationSession.find({ $or: [{ userId }, { userEmail: email }] })
        .select("assignmentId fileId sectionId status difficulty totalScore maxScore currentIndex report questions.topicTitle questions.score questions.answeredAt completedAt createdAt")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const classBy = Object.fromEntries(classes.map((c) => [String(c._id), c.name]));
    const ownerIds = [...new Set([...hwList.map((h) => h.ownerId), ...vivaList.map((v) => v.ownerId)].filter(isId))];
    const fileIds = [...new Set([...sessions.map((s) => s.fileId), ...vivaList.map((v) => v.fileId)].filter(isId))];

    const [owners, files] = await Promise.all([
      User.find({ _id: { $in: ownerIds } }).select("name").lean(),
      UserFile.find({ _id: { $in: fileIds } }).select("fileName").lean(),
    ]);

    const ownerBy = Object.fromEntries(owners.map((o) => [String(o._id), o.name]));
    const fileBy = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const vivaBy = Object.fromEntries(vivaList.map((v) => [String(v._id), v]));
    const subByHw = Object.fromEntries(hwSubs.map((s) => [String(s.homeworkId), s]));

    const homework = hwList.map((h) => {
      const s = subByHw[String(h._id)];
      return {
        _id: String(h._id),
        title: h.title,
        classroom: (h.groupIds || []).map((id) => classBy[id]).find(Boolean) || "Class",
        teacher: ownerBy[h.ownerId] || "Teacher",
        maxMarks: h.maxMarks,
        marks: s?.marks ?? null,
        pct: s?.marks != null ? pctOf(s.marks, h.maxMarks) : null,
        feedback: s?.feedback || "",
        status: s ? (s.marks != null ? "graded" : "submitted") : "pending",
        submittedAt: s?.submittedAt || null,
        gradedAt: s?.gradedAt || null,
        dueAt: h.dueAt || null,
      };
    });

    const vivas = sessions
      .filter((s) => s.status === "completed" || (s.currentIndex || 0) > 0 || (s.questions || []).some((q) => q.answeredAt))
      .map((s) => {
      const a = s.assignmentId ? vivaBy[s.assignmentId] : null;
      const maxScore = s.maxScore || (s.questions?.length || 5) * 10;
      return {
        sessionId: String(s._id),
        assignmentId: s.assignmentId || null,
        title: a ? String(a.title || "").replace(/^viva:\s*/i, "") : (fileBy[s.fileId] || "Practice Viva"),
        fileName: fileBy[s.fileId] || "Doc",
        sectionTitle: a?.sectionTitle || "",
        classroom: a ? ((a.groupIds || []).map((id) => classBy[id]).find(Boolean) || "Class") : "Self-practice",
        difficulty: s.difficulty,
        status: s.status,
        totalScore: s.totalScore ?? 0,
        maxScore,
        pct: s.status === "completed" ? pctOf(s.totalScore, maxScore) : null,
        summary: s.report?.summary || "",
        strengths: s.report?.strengths || [],
        weakTopics: s.report?.weakTopics || [],
        completedAt: s.completedAt || null,
        createdAt: s.createdAt,
      };
    });

    // Aggregate topic mastery from completed viva questions
    const topicBuckets = new Map();
    for (const s of sessions) {
      if (s.status !== "completed") continue;
      for (const q of s.questions || []) {
        if (!q.topicTitle || q.score == null) continue;
        const b = topicBuckets.get(q.topicTitle) || { topic: q.topicTitle, scores: [], fileName: fileBy[s.fileId] || "" };
        b.scores.push(Math.round((q.score / 10) * 100));
        topicBuckets.set(q.topicTitle, b);
      }
    }
    const topics = [...topicBuckets.values()]
      .map((b) => ({ topic: b.topic, fileName: b.fileName, avgPct: avgOf(b.scores), attempts: b.scores.length }))
      .sort((a, b) => (a.avgPct ?? 0) - (b.avgPct ?? 0));

    const hwPcts = homework.map((h) => h.pct).filter((x) => x != null);
    const vivaPcts = vivas.map((v) => v.pct).filter((x) => x != null);

    res.json({
      success: true,
      summary: {
        overallAvg: avgOf([...hwPcts, ...vivaPcts]),
        homeworkAvg: avgOf(hwPcts),
        vivaAvg: avgOf(vivaPcts),
        gradedHomework: hwPcts.length,
        totalHomework: homework.length,
        completedVivas: vivaPcts.length,
      },
      homework,
      vivas,
      topics,
    });
  } catch (err) {
    console.error("GET /student/results:", err);
    res.status(500).json({ success: false, message: "Failed to load results" });
  }
});

/**
 * GET /api/student/calendar?from=ISO&to=ISO&classId=...
 * Events, assignment deadlines, and viva deadlines across all joined classrooms
 * (or filtered to a single classroom).
 */
router.get("/student/calendar", async (req, res) => {
  try {
    const email = meEmail(req);
    const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 45 * 864e5);
    const to = req.query.to ? new Date(req.query.to) : new Date(Date.now() + 90 * 864e5);
    const classIdFilter = req.query.classId ? String(req.query.classId) : "";

    const classes = await joinedClassrooms(email);
    const targetClasses = classIdFilter ? classes.filter((c) => String(c._id) === classIdFilter) : classes;
    const classIds = targetClasses.map((c) => String(c._id));
    const classSet = new Set(classIds);

    const classesOf = (ids = []) => {
      const matched = targetClasses
        .filter((c) => {
          const cid = String(c._id);
          const allIds = new Set([cid, ...(c.linkedGroups || [])]);
          return ids.some((id) => allIds.has(String(id)));
        })
        .map((c) => String(c._id));
      return matched;
    };

    const [events, hw, vivas] = await Promise.all([
      ClassEvent.find({ classId: { $in: classIds }, startAt: { $gte: from, $lte: to } }).lean(),
      Homework.find({ ...assignedFilter(email, targetClasses), dueAt: { $gte: from, $lte: to } }).select("title dueAt groupIds maxMarks").lean(),
      VivaAssignment.find({ ...assignedFilter(email, targetClasses), dueAt: { $gte: from, $lte: to } }).select("title dueAt groupIds count difficulty").lean(),
    ]);

    const items = [
      ...events
        .filter((e) => classSet.has(String(e.classId)))
        .map((e) => ({
          kind: "event",
          _id: String(e._id),
          title: e.title,
          at: e.startAt,
          end: e.endAt || null,
          location: e.location || "",
          description: e.description || "",
          classIds: [String(e.classId)],
          href: `/student/classrooms/${e.classId}`,
        })),
      ...hw
        .map((h) => ({ h, cids: classesOf(h.groupIds) }))
        .filter(({ cids }) => !classIdFilter || cids.length > 0)
        .map(({ h, cids }) => ({
          kind: "assignment",
          _id: String(h._id),
          title: h.title,
          at: h.dueAt,
          meta: `${h.maxMarks} marks`,
          classIds: cids,
          href: cids[0] ? `/student/classrooms/${cids[0]}` : "/student/assignments",
        })),
      ...vivas
        .map((v) => ({ v, cids: classesOf(v.groupIds) }))
        .filter(({ cids }) => !classIdFilter || cids.length > 0)
        .map(({ v, cids }) => ({
          kind: "viva",
          _id: String(v._id),
          title: String(v.title || "").replace(/^viva:\s*/i, ""),
          at: v.dueAt,
          meta: `${v.count} questions · ${v.difficulty}`,
          classIds: cids,
          href: cids[0] ? `/student/classrooms/${cids[0]}` : "/student/assignments",
        })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));

    res.json({
      success: true,
      items,
      classrooms: classes.map((c) => ({ _id: String(c._id), name: c.name })),
    });
  } catch (err) {
    console.error("GET /student/calendar:", err);
    res.status(500).json({ success: false, message: "Failed to load calendar" });
  }
});

/**
 * GET /api/student/vivas/:sessionId
 * Full viva report for the student who took it (completed sessions only).
 */
router.get("/student/vivas/:sessionId", async (req, res) => {
  try {
    const email = meEmail(req);
    const userId = meUserId(req);
    if (!isId(req.params.sessionId)) return res.status(400).json({ success: false, message: "Invalid id" });

    const s = await EvaluationSession.findOne({
      _id: req.params.sessionId,
      $or: [{ userId }, ...(email ? [{ userEmail: email }] : [])],
    }).lean();
    if (!s) return res.status(404).json({ success: false, message: "Viva not found" });
    if (s.status !== "completed") {
      return res.status(400).json({ success: false, message: "Complete the viva to view the full report" });
    }

    const [student, file, assignment, section, classes] = await Promise.all([
      isId(s.userId) ? User.findById(s.userId).select("name email profilePicture").lean().catch(() => null) : null,
      isId(s.fileId) ? UserFile.findById(s.fileId).select("fileName").lean() : null,
      s.assignmentId && isId(s.assignmentId)
        ? VivaAssignment.findById(s.assignmentId).select("title difficulty count answerTimeSec sectionTitle createdAt").lean()
        : null,
      s.sectionId && isId(s.sectionId)
        ? PermissionSection.findById(s.sectionId).select("title pageStart pageEnd").lean()
        : null,
      joinedClassrooms(email),
    ]);

    let prev = new Date(s.createdAt).getTime();
    const questions = (s.questions || []).map((q, i) => {
      const at = q.answeredAt ? new Date(q.answeredAt).getTime() : null;
      const took = at ? Math.max(0, Math.round((at - prev) / 1000)) : null;
      if (at) prev = at;
      const words = q.transcript ? q.transcript.trim().split(/\s+/).filter(Boolean).length : 0;
      return {
        index: i + 1,
        topic: q.topicTitle || "",
        question: q.question,
        transcript: q.transcript,
        words,
        score: q.score,
        verdict: q.verdict,
        feedback: q.feedback,
        coveredPoints: q.coveredPoints || [],
        missingPoints: q.missingPoints || [],
        keyPoints: q.keyPoints || [],
        referenceAnswer: q.referenceAnswer || "",
        sourceExcerpt: q.sourceExcerpt || "",
        answeredAt: q.answeredAt,
        secondsTaken: took,
      };
    });

    const answered = questions.filter((q) => q.score != null);
    const covered = answered.reduce((n, q) => n + q.coveredPoints.length, 0);
    const missed = answered.reduce((n, q) => n + q.missingPoints.length, 0);
    const times = answered.map((q) => q.secondsTaken).filter((x) => x != null);

    const byTopic = {};
    answered.forEach((q) => (byTopic[q.topic || "General"] ||= []).push(q.score * 10));

    const [history, peers] = await Promise.all([
      EvaluationSession.find({
        fileId: s.fileId,
        status: "completed",
        $or: [{ userId }, ...(email ? [{ userEmail: email }] : [])],
      })
        .select("totalScore maxScore completedAt createdAt assignmentId")
        .sort({ createdAt: 1 })
        .lean(),
      s.assignmentId
        ? EvaluationSession.find({ assignmentId: s.assignmentId, status: "completed" }).select("totalScore maxScore").lean()
        : [],
    ]);

    const peerScores = peers.map((x) => pctOf(x.totalScore, x.maxScore)).filter((x) => x != null).sort((a, b) => b - a);
    const myPct = pctOf(s.totalScore, s.maxScore);

    res.json({
      success: true,
      viva: {
        _id: String(s._id),
        status: s.status,
        difficulty: s.difficulty,
        answerTimeSec: s.answerTimeSec,
        startedAt: s.createdAt,
        completedAt: s.completedAt,
        durationSec: s.completedAt ? Math.round((new Date(s.completedAt) - new Date(s.createdAt)) / 1000) : null,
        score: myPct,
        totalScore: s.totalScore,
        maxScore: s.maxScore,
        integrity: { tabSwitches: s.tabSwitches || 0, fullscreenExits: s.fullscreenExits || 0 },
        report: s.report || {},
      },
      student: {
        email: email || student?.email || "",
        name: student?.name || email || "Student",
        picture: student?.profilePicture || null,
        classes: classes.map((c) => ({ _id: String(c._id), name: c.name })),
      },
      doc: {
        _id: String(s.fileId),
        fileName: file?.fileName || "Document",
        section: section ? { title: section.title, pages: `${section.pageStart}–${section.pageEnd}` } : null,
      },
      assignment: assignment
        ? {
            _id: String(assignment._id),
            title: String(assignment.title || "").replace(/^viva:\s*/i, ""),
            difficulty: assignment.difficulty,
            count: assignment.count,
            answerTimeSec: assignment.answerTimeSec,
            section: assignment.sectionTitle,
          }
        : null,
      stats: {
        questions: questions.length,
        answered: answered.length,
        keyPoints: {
          covered,
          missed,
          coverage: covered + missed ? Math.round((covered / (covered + missed)) * 100) : null,
        },
        avgAnswerSec: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
        avgWords: answered.length ? Math.round(answered.reduce((n, q) => n + q.words, 0) / answered.length) : null,
        verdicts: answered.reduce((m, q) => ((m[q.verdict || "unrated"] = (m[q.verdict || "unrated"] || 0) + 1), m), {}),
      },
      topics: Object.entries(byTopic).map(([topic, v]) => ({ topic, score: avgOf(v), questions: v.length })),
      questions,
      history: history.map((h) => ({
        _id: String(h._id),
        score: pctOf(h.totalScore, h.maxScore),
        date: h.completedAt || h.createdAt,
        current: String(h._id) === String(s._id),
      })),
      peers: s.assignmentId ? { count: peerScores.length, avg: avgOf(peerScores), rank: myPct != null ? peerScores.indexOf(myPct) + 1 : null } : null,
    });
  } catch (err) {
    console.error("GET /student/vivas/:sessionId:", err);
    res.status(500).json({ success: false, message: "Failed to load viva report" });
  }
});

export default router;
