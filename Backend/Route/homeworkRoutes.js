import express from "express";
import { studentClassFilter } from "../services/workspaceContext.js";
import multer from "multer";
import mongoose from "mongoose";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import User from "../models/user.js";
import { requireRole } from "../middleware/requireRole.js";
import { notify, actorName } from "../services/notify.js";
import { matchQ, paginate } from "../middleware/paginate.js";
import PermissionSection from "../models/permissionSection.js";
import Topic from "../models/topic.js";
import { llmJson } from "../integration/src/llm.js";
import { uploadFileToS3, getFileDownloadUrl, deleteFileFromS3 } from "../services/s3Service.js";

/**
 * Homework assignments: teacher sets questions, students upload a PDF / Word answer.
 *   Teacher: POST/GET /homework, GET/PATCH/DELETE /homework/:id, PATCH /homework/:id/submissions/:sid
 *   Student: GET /student/homework, POST /homework/:id/submit (multipart "file")
 *   Both:    GET /homework/submissions/:sid/download
 */
const router = express.Router();
const isTeacher = requireRole("teacher", "institution_admin");
const isId = (v) => mongoose.isValidObjectId(v);
const meEmail = (req) => String(req.user?.email || "").toLowerCase();

const ALLOWED = {
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (ALLOWED[file.mimetype] || /\.(pdf|docx?)$/i.test(file.originalname) ? cb(null, true) : cb(new Error("Upload a PDF or Word file"))),
});

async function studentsOf(groupIds, ownerId) {
  const ids = (groupIds || []).filter(isId);
  const groups = await StudentGroup.find({ _id: { $in: ids }, ownerId }).select("name members kind").lean();
  const emails = [...new Set(groups.flatMap((g) => g.members.map((m) => m.email.toLowerCase())))];
  return { ids: groups.map((g) => String(g._id)), groups, emails };
}
const cleanQuestions = (qs) => (Array.isArray(qs) ? qs : []).map((q) => ({ text: String(q?.text ?? q ?? "").trim().slice(0, 2000) })).filter((q) => q.text);
const due = (d) => (d && !isNaN(new Date(d)) ? new Date(d) : null);

// ── Teacher ─────────────────────────────────────────────────────────────────
/**
 * POST /api/homework/generate-questions — draft written questions from a doc's parsed sections.
 * Body: { fileId, sectionIds?: string[] (default: all parsed sections), count (1-20), difficulty: easy|medium|hard, style?: string }
 * Returns: { questions: string[] } — the teacher edits / keeps / removes them in the form.
 */
router.post("/homework/generate-questions", isTeacher, async (req, res) => {
  try {
    const { fileId, sectionIds = [], difficulty = "medium", style = "" } = req.body || {};
    const count = Math.min(20, Math.max(1, Number(req.body?.count) || 5));
    if (!mongoose.isValidObjectId(fileId)) return res.status(400).json({ success: false, message: "Pick a doc" });
    const file = await UserFile.findOne({ _id: fileId, userId: String(req.dbUser._id) }).select("fileName").lean();
    if (!file) return res.status(404).json({ success: false, message: "Doc not found" });

    const secFilter = { fileId: String(fileId), parseStatus: "parsed", ...(sectionIds.length ? { _id: { $in: sectionIds.filter((x) => mongoose.isValidObjectId(x)) } } : {}) };
    const sections = await PermissionSection.find(secFilter).select("title").lean();
    if (!sections.length) return res.status(400).json({ success: false, message: "Parse the chosen sections first — questions are written from their topics." });
    const topics = await Topic.find({ fileId: String(fileId), sectionId: { $in: sections.map((x) => x._id) }, level: { $lte: 1 } })
      .select("title summary keyConcepts content level").limit(120).lean();
    if (!topics.length) return res.status(400).json({ success: false, message: "No topics found in these sections yet." });

    // compact context so the prompt stays small
    const ctx = topics.map((t) => [
      `- ${t.title}${t.summary ? `: ${t.summary}` : ""}`,
      ...(t.keyConcepts || []).slice(0, 4).map((k) => `    • ${k.concept}: ${k.definition}`),
    ].join("\n")).join("\n").slice(0, 12000);

    const out = await llmJson(
      "You are a teacher writing a written homework assignment. Write clear, self-contained questions that students answer on paper (they may show working). Mix recall, explanation and application. Never reference 'the text' or page numbers.",
      `Doc: ${file.fileName}\nSections: ${sections.map((x) => x.title).join(", ")}\nDifficulty: ${difficulty}\nNumber of questions: ${count}\n${style ? `Teacher's note: ${String(style).slice(0, 500)}\n` : ""}\nTopics:\n${ctx}\n\nReturn {"questions":["...", "..."]} with exactly ${count} questions.`,
      { label: "homework_questions", fallback: { questions: [] } },
    );
    const questions = (Array.isArray(out?.questions) ? out.questions : []).map((q) => String(typeof q === "string" ? q : q?.text || "").trim()).filter(Boolean).slice(0, count);
    if (!questions.length) return res.status(502).json({ success: false, message: "Couldn't generate questions — try again." });
    res.json({ success: true, questions });
  } catch (err) {
    console.error("POST /homework/generate-questions error:", err);
    res.status(500).json({ success: false, message: "Couldn't generate questions" });
  }
});

router.post("/homework", isTeacher, async (req, res) => {
  try {
    const ownerId = String(req.dbUser._id);
    const b = req.body || {};
    const title = String(b.title || "").trim();
    if (!title) return res.status(400).json({ success: false, message: "Give the assignment a title" });
    const questions = cleanQuestions(b.questions);
    // questions are optional: no questions = attachment-only assignment (students upload one PDF / Word file)
    if (b.answerMode === "per_question" && !questions.length) return res.status(400).json({ success: false, message: "Answer-each-question needs at least one question" });
    const t = await studentsOf(b.groupIds, ownerId);
    if (!t.emails.length) return res.status(400).json({ success: false, message: "Pick a classroom or group with students" });
    if (b.fileId && !(await UserFile.exists({ _id: b.fileId, userId: ownerId }))) return res.status(400).json({ success: false, message: "Unknown doc" });

    const hw = await Homework.create({
      ownerId, title, instructions: String(b.instructions || "").trim(), questions,
      fileId: b.fileId || null, maxMarks: Math.min(1000, Math.max(1, Number(b.maxMarks) || 10)),
      answerMode: b.answerMode === "per_question" && questions.length ? "per_question" : "file",
      groupIds: t.ids, studentEmails: t.emails, dueAt: due(b.dueAt),
    });
    const by = await actorName(ownerId);
    await notify(t.emails, {
      type: "homework_assigned", actorName: by, title: `New assignment: ${title}`,
      body: `${questions.length ? `${questions.length} question${questions.length === 1 ? "" : "s"}` : "File upload"}${hw.dueAt ? ` · due ${hw.dueAt.toDateString()}` : ""} · ${hw.answerMode === "per_question" ? "answer each question" : "upload your answer as PDF or Word"}`,
      link: "/student", data: { homeworkId: String(hw._id) },
    });
    res.status(201).json({ success: true, homework: hw });
  } catch (err) {
    console.error("POST /homework:", err);
    res.status(500).json({ success: false, message: "Couldn't create the assignment" });
  }
});

router.get("/homework", paginate("homework", {
  // ?classId= ?q=
  filter: (req, h) => (!req.query.classId || (h.targets || []).some((t) => String(t._id) === String(req.query.classId))) && matchQ(req, h, ["title"]),
  // dropdown options + header totals over ALL homework
  extra: (req, list) => ({
    targets: [...new Map(list.flatMap((h) => h.targets || []).map((t) => [String(t._id), t])).values()],
    totals: { homework: list.length, pending: list.reduce((n, h) => n + ((h.submitted || 0) - (h.graded || 0)), 0) },
  }),
}), isTeacher, async (req, res) => {
  try {
    const ownerId = String(req.dbUser._id);
    const assignedBy = req.dbUser.name || req.dbUser.email || "";
    const list = await Homework.find({ ownerId }).sort({ createdAt: -1 }).lean();
    const ids = list.map((h) => String(h._id));
    const [subs, groups, files] = await Promise.all([
      HomeworkSubmission.find({ homeworkId: { $in: ids } }).select("homeworkId marks").lean(),
      StudentGroup.find({ ownerId }).select("name kind").lean(),
      UserFile.find({ userId: ownerId }).select("fileName").lean(),
    ]);
    const gName = Object.fromEntries(groups.map((g) => [String(g._id), { name: g.name, kind: g.kind || "classroom" }]));
    const fName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    res.json({
      success: true,
      homework: list.map((h) => {
        const s = subs.filter((x) => x.homeworkId === String(h._id));
        return {
          _id: String(h._id), title: h.title, questions: h.questions.length, maxMarks: h.maxMarks, dueAt: h.dueAt, createdAt: h.createdAt, assignedBy,
          doc: h.fileId ? fName[h.fileId] || "" : "", targets: (h.groupIds || []).filter((g) => gName[g]).map((g) => ({ _id: g, ...gName[g] })),
          students: h.studentEmails.length, submitted: s.length, graded: s.filter((x) => x.marks != null).length,
        };
      }),
    });
  } catch (err) {
    console.error("GET /homework:", err);
    res.status(500).json({ success: false, message: "Couldn't load assignments" });
  }
});

router.get("/homework/:id", isTeacher, async (req, res) => {
  try {
    const ownerId = String(req.dbUser._id);
    const h = isId(req.params.id) && await Homework.findOne({ _id: req.params.id, ownerId }).lean();
    if (!h) return res.status(404).json({ success: false, message: "Assignment not found" });
    const [subs, users, groups] = await Promise.all([
      HomeworkSubmission.find({ homeworkId: String(h._id) }).lean(),
      User.find({ email: { $in: h.studentEmails } }).select("email name").lean(),
      StudentGroup.find({ _id: { $in: h.groupIds } }).select("name kind members").lean(),
    ]);
    const nameOf = Object.fromEntries(users.map((u) => [u.email, u.name]));
    groups.forEach((g) => g.members.forEach((m) => { if (m.name && !nameOf[m.email]) nameOf[m.email] = m.name; }));
    const doc = h.fileId ? await UserFile.findById(h.fileId).select("fileName").lean() : null;
    res.json({
      success: true,
      homework: { ...h, _id: String(h._id), doc: doc ? { _id: String(doc._id), fileName: doc.fileName } : null, targets: groups.map((g) => ({ _id: String(g._id), name: g.name, kind: g.kind || "classroom" })) },
      students: h.studentEmails.map((e) => {
        const s = subs.find((x) => x.email === e);
        return { email: e, name: nameOf[e] || "", submission: s ? { _id: String(s._id), fileName: s.fileName, fileSize: s.fileSize, note: s.note, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback, late: !!(h.dueAt && s.submittedAt > h.dueAt),
          answers: (s.answers || []).map((x) => ({ qIndex: x.qIndex, text: x.text, fileName: x.fileName, fileSize: x.fileSize, hasFile: !!x.s3Key })) } : null };
      }),
    });
  } catch (err) {
    console.error("GET /homework/:id:", err);
    res.status(500).json({ success: false, message: "Couldn't load the assignment" });
  }
});

router.patch("/homework/:id", isTeacher, async (req, res) => {
  try {
    const h = isId(req.params.id) && await Homework.findOne({ _id: req.params.id, ownerId: String(req.dbUser._id) });
    if (!h) return res.status(404).json({ success: false, message: "Assignment not found" });
    const b = req.body || {};
    if (b.title !== undefined) h.title = String(b.title).trim() || h.title;
    if (b.instructions !== undefined) h.instructions = String(b.instructions).trim();
    if (b.questions !== undefined) h.questions = cleanQuestions(b.questions);
    if (b.dueAt !== undefined) h.dueAt = due(b.dueAt);
    if (b.maxMarks !== undefined) h.maxMarks = Math.min(1000, Math.max(1, Number(b.maxMarks) || h.maxMarks));
    await h.save();
    res.json({ success: true });
  } catch (err) {
    console.error("PATCH /homework/:id:", err);
    res.status(500).json({ success: false, message: "Couldn't update" });
  }
});

router.delete("/homework/:id", isTeacher, async (req, res) => {
  try {
    const h = isId(req.params.id) && await Homework.findOneAndDelete({ _id: req.params.id, ownerId: String(req.dbUser._id) });
    if (!h) return res.status(404).json({ success: false, message: "Assignment not found" });
    const subs = await HomeworkSubmission.find({ homeworkId: String(h._id) }).lean();
    await Promise.all(subs.map((s) => deleteFileFromS3(s.s3Key).catch(() => {})));
    await HomeworkSubmission.deleteMany({ homeworkId: String(h._id) });
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /homework/:id:", err);
    res.status(500).json({ success: false, message: "Couldn't delete" });
  }
});

router.post("/homework/:id/announcements", isTeacher, async (req, res) => {
  try {
    const h = isId(req.params.id) && await Homework.findOne({ _id: req.params.id, ownerId: String(req.dbUser._id) });
    if (!h) return res.status(404).json({ success: false, message: "Assignment not found" });
    const text = String(req.body?.text || "").trim().slice(0, 2000);
    if (!text) return res.status(400).json({ success: false, message: "Write something first" });
    h.announcements.push({ text, at: new Date() });
    await h.save();
    await notify(h.studentEmails, { type: "announcement", actorName: req.dbUser.name, title: `${h.title}: announcement`, body: text.slice(0, 200), link: "/student", data: { homeworkId: String(h._id) } });
    res.status(201).json({ success: true });
  } catch (err) {
    console.error("homework announcement:", err);
    res.status(500).json({ success: false, message: "Couldn't post" });
  }
});

router.delete("/homework/:id/announcements/:aid", isTeacher, async (req, res) => {
  try {
    const r = await Homework.updateOne({ _id: req.params.id, ownerId: String(req.dbUser._id) }, { $pull: { announcements: { _id: req.params.aid } } });
    if (!r.matchedCount) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("delete homework announcement:", err);
    res.status(500).json({ success: false, message: "Couldn't delete" });
  }
});

router.patch("/homework/:id/submissions/:sid", isTeacher, async (req, res) => {
  try {
    const h = isId(req.params.id) && await Homework.findOne({ _id: req.params.id, ownerId: String(req.dbUser._id) }).lean();
    if (!h) return res.status(404).json({ success: false, message: "Assignment not found" });
    const s = isId(req.params.sid) && await HomeworkSubmission.findOne({ _id: req.params.sid, homeworkId: String(h._id) });
    if (!s) return res.status(404).json({ success: false, message: "Submission not found" });
    const { marks, feedback } = req.body || {};
    if (marks !== undefined) s.marks = marks === null || marks === "" ? null : Math.max(0, Math.min(h.maxMarks, Number(marks)));
    if (feedback !== undefined) s.feedback = String(feedback).slice(0, 5000);
    s.gradedAt = s.marks != null ? new Date() : null;
    await s.save();
    if (s.marks != null) await notify([s.email], { type: "homework_graded", actorName: req.dbUser.name, title: `Graded: ${h.title}`, body: `${s.marks}/${h.maxMarks}${s.feedback ? ` · ${s.feedback.slice(0, 140)}` : ""}`, link: "/student", data: { homeworkId: String(h._id) } });
    res.json({ success: true });
  } catch (err) {
    console.error("PATCH submission:", err);
    res.status(500).json({ success: false, message: "Couldn't save the grade" });
  }
});

// ── Student ─────────────────────────────────────────────────────────────────
router.get("/student/homework", paginate("homework"), async (req, res) => {
  try {
    const email = meEmail(req);
    const groups = await StudentGroup.find({ kind: { $ne: "group" }, "members.email": email, archived: { $ne: true }, ...studentClassFilter() }).select("name linkedGroups").lean();
    const gids = [...new Set(groups.flatMap((c) => [String(c._id), ...(c.linkedGroups || [])]))];
    const list = await Homework.find(gids.length ? { $or: [{ studentEmails: email }, { groupIds: { $in: gids } }] } : { studentEmails: email }).sort({ createdAt: -1 }).lean();
    const subs = await HomeworkSubmission.find({ email, homeworkId: { $in: list.map((h) => String(h._id)) } }).lean();
    const owners = await User.find({ _id: { $in: [...new Set(list.map((h) => h.ownerId))].filter(isId) } }).select("name").lean();
    const ownerName = Object.fromEntries(owners.map((o) => [String(o._id), o.name]));
    const classOf = (gids = []) => {
      const g = groups.find((c) => gids.includes(String(c._id)) || (c.linkedGroups || []).some((lg) => gids.includes(lg)));
      return g ? { _id: String(g._id), name: g.name } : null;
    };
    res.json({
      success: true,
      homework: list.map((h) => {
        const s = subs.find((x) => x.homeworkId === String(h._id));
        const cls = classOf(h.groupIds);
        return {
          _id: String(h._id), title: h.title, instructions: h.instructions, questions: h.questions.map((q) => q.text), answerMode: h.answerMode || "file",
          announcements: (h.announcements || []).map((a) => ({ text: a.text, at: a.at })).reverse(), maxMarks: h.maxMarks, dueAt: h.dueAt, createdAt: h.createdAt,
          teacher: ownerName[h.ownerId] || "Teacher",
          classroom: cls?.name || "",
          classroomId: cls?._id || "",
          submission: s ? { _id: String(s._id), fileName: s.fileName, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback,
            answers: (s.answers || []).map((x) => ({ qIndex: x.qIndex, text: x.text, fileName: x.fileName, hasFile: !!x.s3Key })) } : null,
        };
      }),
    });
  } catch (err) {
    console.error("GET /student/homework:", err);
    res.status(500).json({ success: false, message: "Couldn't load assignments" });
  }
});

/**
 * POST /api/homework/:id/submit (multipart)
 *  "file" mode:          file=<PDF/Word>, note?
 *  "per_question" mode:  answers=JSON [{ qIndex, text }], file_<qIndex>=<PDF/Word> (optional per question)
 *                        — answers merge with what was submitted before, so students can answer bit by bit.
 */
router.post("/homework/:id/submit", (req, res, next) => upload.any()(req, res, (err) => (err ? res.status(400).json({ success: false, message: err.message }) : next())), async (req, res) => {
  try {
    const email = meEmail(req);
    const h = isId(req.params.id) && await Homework.findById(req.params.id).lean();
    const inClass = h && (h.studentEmails.includes(email) || await StudentGroup.exists({
      "members.email": email,
      $or: [{ _id: { $in: (h.groupIds || []).filter(isId) } }, { linkedGroups: { $in: h.groupIds || [] } }],
    }));
    if (!h || !inClass) return res.status(404).json({ success: false, message: "Assignment not found" });
    const prev = await HomeworkSubmission.findOne({ homeworkId: String(h._id), email });
    if (prev?.marks != null) return res.status(409).json({ success: false, message: "Already graded — ask your teacher to reopen it" });
    const files = req.files || [];
    const safeName = (f) => f.originalname.replace(/[^\w.\- ]+/g, "_").slice(-120);
    const put = (f, sub) => uploadFileToS3(f.buffer, `homework/${h._id}/${sub}${safeName(f)}`, String(req.user.userId), f.mimetype || "application/octet-stream");
    const me = await User.findById(req.user.userId).select("name").lean();
    const base = { note: String(req.body?.note || "").slice(0, 2000), submittedAt: new Date(), name: me?.name || "" };

    if ((h.answerMode || "file") === "per_question") {
      let incoming = [];
      try { incoming = JSON.parse(req.body?.answers || "[]"); } catch { return res.status(400).json({ success: false, message: "Bad answers" }); }
      const nQ = (h.questions || []).length;
      const byIdx = new Map((prev?.answers || []).map((x) => [x.qIndex, { qIndex: x.qIndex, text: x.text, s3Key: x.s3Key, fileName: x.fileName, fileSize: x.fileSize }]));
      for (const x of Array.isArray(incoming) ? incoming : []) {
        const i = Number(x?.qIndex);
        if (!Number.isInteger(i) || i < 0 || i >= nQ) continue;
        const cur = byIdx.get(i) || { qIndex: i, text: "", s3Key: "", fileName: "", fileSize: 0 };
        if (typeof x.text === "string") cur.text = x.text.slice(0, 10000);
        if (x.removeFile && cur.s3Key) { await deleteFileFromS3(cur.s3Key).catch(() => {}); cur.s3Key = ""; cur.fileName = ""; cur.fileSize = 0; }
        byIdx.set(i, cur);
      }
      // per-question mode is written answers only — any uploaded files are ignored
      const answers = [...byIdx.values()].filter((x) => x.text.trim() || x.s3Key).sort((a, b) => a.qIndex - b.qIndex);
      // every question needs its own written answer
      const empty = (h.questions || []).map((_, i) => i).filter((i) => !(byIdx.get(i)?.text || "").trim());
      if (empty.length) return res.status(400).json({ success: false, message: `Answer every question — ${empty.map((i) => `Q${i + 1}`).join(", ")} ${empty.length === 1 ? "is" : "are"} empty` });
      await HomeworkSubmission.updateOne({ homeworkId: String(h._id), email }, { $set: { ...base, answers } }, { upsert: true });
      return res.json({ success: true, answered: answers.length, of: nQ });
    }

    const file = files.find((f) => f.fieldname === "file") || files[0];
    if (!file) return res.status(400).json({ success: false, message: "Attach a PDF or Word file" });
    const key = await put(file, "");
    if (prev?.s3Key) await deleteFileFromS3(prev.s3Key).catch(() => {});
    await HomeworkSubmission.updateOne(
      { homeworkId: String(h._id), email },
      { $set: { ...base, s3Key: key, fileName: file.originalname, fileSize: file.size } },
      { upsert: true }
    );
    res.json({ success: true });
  } catch (err) {
    console.error("POST /homework/:id/submit:", err);
    res.status(500).json({ success: false, message: "Upload failed" });
  }
});

router.get("/homework/submissions/:sid/download", async (req, res) => {
  try {
    const s = isId(req.params.sid) && await HomeworkSubmission.findById(req.params.sid).lean();
    if (!s) return res.status(404).json({ success: false, message: "Not found" });
    const h = await Homework.findById(s.homeworkId).select("ownerId").lean();
    const mine = s.email === meEmail(req) || h?.ownerId === String(req.user.userId);
    if (!mine) return res.status(403).json({ success: false, message: "Not allowed" });
    const q = req.query.q !== undefined ? (s.answers || []).find((x) => x.qIndex === Number(req.query.q)) : null;
    const key = q ? q.s3Key : s.s3Key;
    if (!key) return res.status(404).json({ success: false, message: "No file for this answer" });
    res.json({ success: true, url: await getFileDownloadUrl(key), fileName: q ? q.fileName : s.fileName });
  } catch (err) {
    console.error("download submission:", err);
    res.status(500).json({ success: false, message: "Couldn't get the file" });
  }
});

export default router;
