import { model } from "./chatbotGraph.js";
import ChatMessage from "../../models/chatMessage.js";
import ChatSession from "../../models/chatSession.js";
import ChatContext from "../../models/ChatContextSchema.js";
import Folder from "../../models/FolderSchema.js";
import Topic from "../../models/topic.js";
import User from "../../models/user.js";
import StudentGroup from "../../models/studentGroup.js";
import SectionGrant from "../../models/sectionGrant.js";
import UserFile from "../../models/userFile.js";
import PermissionSection from "../../models/permissionSection.js";
import VivaAssignment from "../../evaluation/vivaAssignment.js";
import EvaluationSession from "../../evaluation/evaluationSession.js";
import { Homework, HomeworkSubmission } from "../../models/homework.js";
import ClassEvent from "../../models/classEvent.js";

import {
  HumanMessage,
  AIMessage,
  SystemMessage
} from "@langchain/core/messages";

import {
  getFolderContext,
  getWeakTopics,
  getStructuredContext
} from "../../services/studyContextService.js";

import { lfConfig } from "../../services/langfuse.js";
import { resolveChatAccess, TIER } from "../../services/accessPolicyService.js";
import { getTieredContext, getSectionOutlines } from "../../services/tieredRetrievalService.js";

// ─────────────────────────────────────────────────────────────────────────────
// Build the system prompt with PROGRESSIVE access (see accessPolicyService.js)
//
//   FULL   (assign)  → teach in depth
//   BRIEF  (see)     → definitions / outline only
//   LOCKED (none)    → definition-level only, when needed or asked — never a
//                      flat refusal, never page text
//   HOME   (chat's own section) → ranked first; "in my home I am king"
//
// The owner of a file with no permission sections keeps the original
// whole-file behaviour.
// ─────────────────────────────────────────────────────────────────────────────

async function buildOwnerOverview(fileId, { includeOutline }) {
  let topicsBlock = "";
  let weakBlock = "";
  const ctx = await getFolderContext(fileId);
  if (ctx && ctx.topics.length > 0) {
    if (includeOutline) {
      const topicLines = ctx.topics
        .filter((t) => t.level === 0)
        .map((t, i) => `${i + 1}. ${t.title}`)
        .join("\n");
      if (topicLines) topicsBlock = `\n## Topics in Student's Study Material (${ctx.fileName})\n${topicLines}\n`;
    }
    const attempted = ctx.topics.filter((t) => t.performanceScore !== null && t.performanceScore !== undefined);
    if (attempted.length > 0) {
      const perfLines = attempted.map((t) => `  - ${t.title}: ${Number(t.performanceScore).toFixed(1)}%`).join("\n");
      topicsBlock += `\n## Student's Performance\n${perfLines}\n`;
    }
  }
  const { weakTopics, source } = await getWeakTopics(fileId, 70);
  if (weakTopics.length > 0) {
    const weakLines = weakTopics.slice(0, 10).map((t) => {
      const score = t.performanceScore !== null && t.performanceScore !== undefined
        ? `${Number(t.performanceScore).toFixed(1)}%`
        : "not attempted yet";
      return `  - ${t.topicName} (${score})`;
    }).join("\n");
    weakBlock = source === "not_attempted"
      ? `\n## Topics the Student Has Not Studied Yet\n${weakLines}\n`
      : `\n## Topics Needing Attention (Under 70%)\n${weakLines}\n`;
  }
  return { topicsBlock, weakBlock };
}

function renderChunks(chunks) {
  return chunks
    .map((c, i) => {
      const tags = [c.isHome ? "HOME" : "", c.sectionTitle, c.number, c.contentType, c.pageStart ? `p.${c.pageStart}` : ""]
        .filter(Boolean)
        .join(" · ");
      return `[Source ${i + 1}${tags ? " · " + tags : ""}] ${c.title}\n${c.content || ""}`;
    })
    .join("\n\n");
}

async function buildStudentGlobalContext(userId) {
  try {
    if (!userId) return "";
    const user = await User.findById(userId).select("name email role").lean();
    if (!user?.email) return "";
    const email = String(user.email).trim().toLowerCase();

    const [groups, grants] = await Promise.all([
      StudentGroup.find({ kind: { $ne: "group" }, "members.email": email, archived: { $ne: true } }).select("name").lean(),
      SectionGrant.find({ grantedToEmail: email, status: "active" }).lean(),
    ]);
    const classIds = groups.map((g) => String(g._id));
    const fileIds = [...new Set(grants.map((g) => String(g.fileId)).filter(Boolean))];

    const [files, sections, topics, vivas, sessions, homeworks, subs, events] = await Promise.all([
      fileIds.length ? UserFile.find({ _id: { $in: fileIds } }).select("fileName totalPages").lean() : [],
      fileIds.length ? PermissionSection.find({ fileId: { $in: fileIds }, parseStatus: "parsed" }).select("fileId title pageStart pageEnd").lean() : [],
      fileIds.length ? Topic.find({ fileId: { $in: fileIds }, level: 0 }).select("sectionId title").lean() : [],
      VivaAssignment.find({ $or: [{ studentEmails: email }, ...(classIds.length ? [{ groupIds: { $in: classIds } }] : [])] })
        .select("title difficulty count dueAt")
        .lean(),
      EvaluationSession.find({ $or: [{ userId: String(userId) }, { userEmail: email }] })
        .select("assignmentId status totalScore maxScore questions.topicTitle questions.question questions.score questions.verdict questions.missingPoints questions.feedback report completedAt")
        .sort({ createdAt: -1 })
        .lean(),
      Homework.find({ $or: [{ studentEmails: email }, ...(classIds.length ? [{ groupIds: { $in: classIds } }] : [])] })
        .select("title maxMarks dueAt")
        .lean(),
      HomeworkSubmission.find({ email }).select("homeworkId marks feedback submittedAt").lean(),
      classIds.length
        ? ClassEvent.find({ classId: { $in: classIds } }).select("title startAt endAt location description classId").sort({ startAt: 1 }).lean()
        : [],
    ]);

    const fileById = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    const secById = Object.fromEntries(sections.map((s) => [String(s._id), s]));

    const booksLines = grants
      .map((g) => {
        const fname = fileById[String(g.fileId)];
        if (!fname) return null;
        const secList = (g.sections || [])
          .filter((gs) => gs.mode !== "none" && secById[String(gs.sectionId)])
          .map((gs) => {
            const s = secById[String(gs.sectionId)];
            const secTopics = topics.filter((t) => String(t.sectionId) === String(s._id)).map((t) => t.title);
            const tNote = secTopics.length ? ` | Topics: ${secTopics.join(", ")}` : "";
            return `${s.title} (pp. ${s.pageStart}-${s.pageEnd}, ${gs.mode === "full" ? "Read & Chat" : gs.mode === "assign" ? "AI Chat" : "Outline only"}${tNote})`;
          });
        if (!secList.length) return null;
        return `- ${fname}:\n  ${secList.join("\n  ")}`;
      })
      .filter(Boolean);

    const vivaLines = vivas.map((v) => {
      const done = sessions.filter((s) => s.assignmentId === String(v._id) && s.status === "completed");
      const best = done.sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))[0];
      const inProg = sessions.some((s) => s.assignmentId === String(v._id) && s.status === "in_progress");
      const due = v.dueAt ? `, due ${new Date(v.dueAt).toLocaleDateString()}` : "";
      if (!best) {
        return `- Viva "${v.title}" (${v.difficulty}, ${v.count} questions): ${inProg ? "In progress" : "Not started"}${due}`;
      }
      const pct = best.maxScore ? Math.round((best.totalScore / best.maxScore) * 100) : 0;
      const qLines = (best.questions || []).map((q, i) => {
        const missed = (q.missingPoints || []).length ? ` | Missed: ${q.missingPoints.join("; ")}` : "";
        return `    Q${i + 1} [${q.topicTitle || "General"}]: ${q.score ?? "—"}/10 (${q.verdict || "unanswered"})${missed}`;
      });
      const weak = best.report?.weakTopics?.length ? `\n    Weak topics to revise: ${best.report.weakTopics.join(", ")}` : "";
      const next = best.report?.nextSteps?.length ? `\n    Next steps: ${best.report.nextSteps.join("; ")}` : "";
      return `- Viva "${v.title}" (${v.difficulty}, ${v.count} questions): Completed — ${best.totalScore}/${best.maxScore} marks (${pct}%)${due}${weak}${next}\n${qLines.join("\n")}`;
    });

    const subByHw = Object.fromEntries(subs.map((s) => [String(s.homeworkId), s]));
    const hwLines = homeworks.map((h) => {
      const sub = subByHw[String(h._id)];
      const pct = sub?.marks != null && h.maxMarks ? ` (${Math.round((sub.marks / h.maxMarks) * 100)}%)` : "";
      const status = sub
        ? sub.marks != null
          ? `Graded: ${sub.marks}/${h.maxMarks} marks${pct}${sub.feedback ? ` | Feedback: ${sub.feedback}` : ""}`
          : "Submitted (awaiting grade)"
        : "Pending";
      const due = h.dueAt ? `, due ${new Date(h.dueAt).toLocaleDateString()}` : "";
      return `- Assignment "${h.title}" (max ${h.maxMarks} marks): ${status}${due}`;
    });

    const groupNameById = Object.fromEntries(groups.map((g) => [String(g._id), g.name]));
    const nowMs = Date.now();
    const eventLines = events.map((ev) => {
      const at = ev.startAt ? new Date(ev.startAt) : null;
      const tag = at && at.getTime() >= nowMs ? "[UPCOMING]" : "[PAST]";
      const cls = groupNameById[String(ev.classId)] || "Class";
      const loc = ev.location ? ` | Location: ${ev.location}` : "";
      const desc = ev.description ? ` | ${ev.description}` : "";
      return `- ${tag} Event "${ev.title}" (${cls}): ${at ? at.toLocaleString() : "TBD"}${loc}${desc}`;
    });

    return [
      `\n## STUDENT WORKSPACE CONTEXT (Synexis)`,
      `Current date/time: ${new Date().toLocaleString()}`,
      `Student: ${user.name || email} (${email})`,
      `Classrooms: ${groups.length ? groups.map((g) => g.name).join(", ") : "None yet"}`,
      `\nAssigned Books & Accessible Sections:\n${booksLines.length ? booksLines.join("\n") : "- None assigned yet"}`,
      `\nCalendar Events:\n${eventLines.length ? eventLines.join("\n") : "- None scheduled"}`,
      `\nVoice Vivas:\n${vivaLines.length ? vivaLines.join("\n") : "- None assigned yet"}`,
      `\nWritten Assignments:\n${hwLines.length ? hwLines.join("\n") : "- None assigned yet"}`,
    ].join("\n");
  } catch (err) {
    console.warn("[chat] buildStudentGlobalContext failed:", err.message);
    return "";
  }
}

async function buildTeacherGlobalContext(userId) {
  try {
    if (!userId) return "";
    const teacherId = String(userId);
    const user = await User.findById(userId).select("name email role").lean();
    if (!user) return "";

    const [groups, files, vivas, homeworks] = await Promise.all([
      StudentGroup.find({ ownerId: teacherId, kind: { $ne: "group" }, archived: { $ne: true } })
        .select("name members")
        .lean(),
      UserFile.find({ userId: teacherId }).select("fileName totalPages").lean(),
      VivaAssignment.find({ ownerId: teacherId })
        .select("title difficulty count groupIds studentEmails dueAt")
        .lean(),
      Homework.find({ ownerId: teacherId })
        .select("title maxMarks groupIds studentEmails dueAt")
        .lean(),
    ]);

    const classIds = groups.map((g) => String(g._id));
    const vivaIds = vivas.map((v) => String(v._id));
    const hwIds = homeworks.map((h) => String(h._id));
    const allStudentEmails = [
      ...new Set(
        groups.flatMap((g) => (g.members || []).map((m) => String(m.email || "").trim().toLowerCase()).filter(Boolean))
      ),
    ];

    const [sessions, subs, studentUsers, events] = await Promise.all([
      vivaIds.length
        ? EvaluationSession.find({ assignmentId: { $in: vivaIds }, status: "completed" })
            .select("assignmentId userId userEmail totalScore maxScore questions.topicTitle questions.score questions.verdict questions.missingPoints report.weakTopics completedAt")
            .sort({ createdAt: -1 })
            .lean()
        : [],
      hwIds.length
        ? HomeworkSubmission.find({ homeworkId: { $in: hwIds } })
            .select("homeworkId email marks feedback submittedAt")
            .lean()
        : [],
      allStudentEmails.length
        ? User.find({ email: { $in: allStudentEmails } }).select("email name").lean()
        : [],
      classIds.length
        ? ClassEvent.find({ classId: { $in: classIds } }).select("title startAt endAt location description classId").sort({ startAt: 1 }).lean()
        : [],
    ]);

    const nameByEmail = {};
    for (const g of groups) {
      for (const m of g.members || []) {
        const em = String(m.email || "").trim().toLowerCase();
        if (em && m.name) nameByEmail[em] = m.name;
      }
    }
    for (const u of studentUsers) {
      const em = String(u.email || "").trim().toLowerCase();
      if (em && u.name) nameByEmail[em] = u.name;
    }

    const groupNameById = Object.fromEntries(groups.map((g) => [String(g._id), g.name]));
    const vivaById = Object.fromEntries(vivas.map((v) => [String(v._id), v]));
    const hwById = Object.fromEntries(homeworks.map((h) => [String(h._id), h]));

    // Group best completed session per (studentEmail, assignmentId)
    const bestSessionMap = new Map();
    for (const s of sessions) {
      const em = String(s.userEmail || "").trim().toLowerCase();
      if (!em || !s.assignmentId) continue;
      const key = `${em}|${s.assignmentId}`;
      const prev = bestSessionMap.get(key);
      if (!prev || (s.totalScore || 0) > (prev.totalScore || 0)) {
        bestSessionMap.set(key, s);
      }
    }

    // Group homework submission per (studentEmail, homeworkId)
    const subMap = new Map();
    for (const sub of subs) {
      const em = String(sub.email || "").trim().toLowerCase();
      if (em && sub.homeworkId) subMap.set(`${em}|${String(sub.homeworkId)}`, sub);
    }

    const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);

    // 1. Classroom comparison
    const classLines = groups.map((g) => {
      const gid = String(g._id);
      const members = (g.members || []).map((m) => String(m.email || "").trim().toLowerCase()).filter(Boolean);
      const classVivas = vivas.filter((v) => (v.groupIds || []).map(String).includes(gid));
      const classHws = homeworks.filter((h) => (h.groupIds || []).map(String).includes(gid));

      const vivaPcts = [];
      for (const em of members) {
        for (const v of classVivas) {
          const s = bestSessionMap.get(`${em}|${String(v._id)}`);
          if (s && s.maxScore) vivaPcts.push((s.totalScore / s.maxScore) * 100);
        }
      }
      const hwPcts = [];
      for (const em of members) {
        for (const h of classHws) {
          const sub = subMap.get(`${em}|${String(h._id)}`);
          if (sub?.marks != null && h.maxMarks) hwPcts.push((sub.marks / h.maxMarks) * 100);
        }
      }
      const vAvg = avg(vivaPcts);
      const hAvg = avg(hwPcts);
      const combined = avg([...vivaPcts, ...hwPcts]);
      const studentLabels = members.map((em) => `${nameByEmail[em] || em} (${em})`);
      return `- Classroom "${g.name}": ${members.length} students | Overall Avg: ${combined != null ? `${combined}%` : "N/A"} | Viva Avg: ${vAvg != null ? `${vAvg}%` : "N/A"} (${vivaPcts.length} completed) | Written Avg: ${hAvg != null ? `${hAvg}%` : "N/A"} (${hwPcts.length} graded)\n  Students: ${studentLabels.length ? studentLabels.join(", ") : "None"}`;
    });

    // 2. Viva overview
    const vivaLines = vivas.map((v) => {
      const vid = String(v._id);
      const vSessions = [...bestSessionMap.values()].filter((s) => s.assignmentId === vid);
      const pcts = vSessions.filter((s) => s.maxScore).map((s) => (s.totalScore / s.maxScore) * 100);
      const vAvg = avg(pcts);
      const classes = (v.groupIds || []).map((id) => groupNameById[String(id)]).filter(Boolean);
      const weakCounts = new Map();
      for (const s of vSessions) {
        for (const w of s.report?.weakTopics || []) {
          weakCounts.set(w, (weakCounts.get(w) || 0) + 1);
        }
      }
      const topWeak = [...weakCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, c]) => `${t} (${c})`);
      const due = v.dueAt ? `, Due: ${new Date(v.dueAt).toLocaleString()}` : "";
      return `- Viva "${v.title}" (${v.difficulty}, ${v.count} Qs${classes.length ? `, Classes: ${classes.join(", ")}` : ""}${due}): ${vSessions.length} completed | Avg: ${vAvg != null ? `${vAvg}%` : "N/A"}${topWeak.length ? ` | Common weak topics: ${topWeak.join(", ")}` : ""}`;
    });

    // 3. Written assignments overview
    const hwLines = homeworks.map((h) => {
      const hid = String(h._id);
      const hSubs = subs.filter((s) => String(s.homeworkId) === hid);
      const graded = hSubs.filter((s) => s.marks != null && h.maxMarks);
      const pcts = graded.map((s) => (s.marks / h.maxMarks) * 100);
      const hAvg = avg(pcts);
      const classes = (h.groupIds || []).map((id) => groupNameById[String(id)]).filter(Boolean);
      const due = h.dueAt ? `, Due: ${new Date(h.dueAt).toLocaleString()}` : "";
      return `- Assignment "${h.title}" (max ${h.maxMarks} marks${classes.length ? `, Classes: ${classes.join(", ")}` : ""}${due}): ${hSubs.length} submitted, ${graded.length} graded | Avg: ${hAvg != null ? `${hAvg}%` : "N/A"}`;
    });

    // 4. Per-student performance breakdown
    const studentLines = allStudentEmails.map((em) => {
      const studentClasses = groups
        .filter((g) => (g.members || []).some((m) => String(m.email || "").trim().toLowerCase() === em))
        .map((g) => g.name);
      const studentClassIds = new Set(
        groups
          .filter((g) => (g.members || []).some((m) => String(m.email || "").trim().toLowerCase() === em))
          .map((g) => String(g._id))
      );

      const stuVivas = vivas.filter(
        (v) =>
          (v.studentEmails || []).map((x) => String(x).toLowerCase()).includes(em) ||
          (v.groupIds || []).some((id) => studentClassIds.has(String(id)))
      );
      const stuHws = homeworks.filter(
        (h) =>
          (h.studentEmails || []).map((x) => String(x).toLowerCase()).includes(em) ||
          (h.groupIds || []).some((id) => studentClassIds.has(String(id)))
      );

      const vPcts = [];
      const vDetails = stuVivas.map((v) => {
        const s = bestSessionMap.get(`${em}|${String(v._id)}`);
        if (!s) return `Viva "${v.title}": Not completed`;
        const pct = s.maxScore ? Math.round((s.totalScore / s.maxScore) * 100) : 0;
        if (s.maxScore) vPcts.push(pct);
        const weak = s.report?.weakTopics?.length ? ` | Weak: ${s.report.weakTopics.join(", ")}` : "";
        const missedQs = (s.questions || [])
          .map((q, idx) => (q.missingPoints?.length ? `Q${idx + 1}[${q.topicTitle || "General"}:${q.score ?? "—"}/10]: ${q.missingPoints.join("; ")}` : null))
          .filter(Boolean)
          .slice(0, 3);
        const missedNote = missedQs.length ? ` | Missed: ${missedQs.join(" / ")}` : "";
        return `Viva "${v.title}": ${s.totalScore}/${s.maxScore} (${pct}%)${weak}${missedNote}`;
      });

      const hPcts = [];
      const hDetails = stuHws.map((h) => {
        const sub = subMap.get(`${em}|${String(h._id)}`);
        if (!sub) return `Assignment "${h.title}": Not submitted`;
        if (sub.marks == null) return `Assignment "${h.title}": Submitted (ungraded)`;
        const pct = h.maxMarks ? Math.round((sub.marks / h.maxMarks) * 100) : 0;
        if (h.maxMarks) hPcts.push(pct);
        return `Assignment "${h.title}": ${sub.marks}/${h.maxMarks} (${pct}%)${sub.feedback ? ` | Feedback: ${sub.feedback}` : ""}`;
      });

      const overall = avg([...vPcts, ...hPcts]);
      const vAvg = avg(vPcts);
      const hAvg = avg(hPcts);
      return [
        `- ${nameByEmail[em] || em} (${em}) | Classes: ${studentClasses.join(", ") || "None"} | Overall Avg: ${overall != null ? `${overall}%` : "N/A"} (Viva: ${vAvg != null ? `${vAvg}%` : "N/A"}, Written: ${hAvg != null ? `${hAvg}%` : "N/A"})`,
        ...[...vDetails, ...hDetails].map((d) => `    • ${d}`),
      ].join("\n");
    });

    const nowMs = Date.now();
    const calendarItems = [
      ...events.map((ev) => ({
        at: ev.startAt ? new Date(ev.startAt) : null,
        line: `Event "${ev.title}" (${groupNameById[String(ev.classId)] || "Class"})${ev.location ? ` | Location: ${ev.location}` : ""}${ev.description ? ` | ${ev.description}` : ""}`,
      })),
      ...homeworks.filter((h) => h.dueAt).map((h) => ({
        at: new Date(h.dueAt),
        line: `Assignment due: "${h.title}" (${h.maxMarks} marks, ${(h.groupIds || []).map((id) => groupNameById[String(id)]).filter(Boolean).join(", ") || "Assigned students"})`,
      })),
      ...vivas.filter((v) => v.dueAt).map((v) => ({
        at: new Date(v.dueAt),
        line: `Viva due: "${v.title}" (${v.count} Qs, ${(v.groupIds || []).map((id) => groupNameById[String(id)]).filter(Boolean).join(", ") || "Assigned students"})`,
      })),
    ]
      .sort((a, b) => (a.at?.getTime() || 0) - (b.at?.getTime() || 0))
      .map((item) => {
        const tag = item.at && item.at.getTime() >= nowMs ? "[UPCOMING]" : "[PAST]";
        return `- ${tag} ${item.at ? item.at.toLocaleString() : "TBD"} — ${item.line}`;
      });

    return [
      `\n## TEACHER WORKSPACE & CLASS PERFORMANCE CONTEXT (Synexis)`,
      `Current date/time: ${new Date().toLocaleString()}`,
      `Teacher: ${user.name || user.email} (${user.email})`,
      `Total Books/Docs Uploaded: ${files.length} (${files.map((f) => f.fileName).join(", ") || "None"})`,
      `\n### Calendar Events & Deadlines (${calendarItems.length}):\n${calendarItems.length ? calendarItems.join("\n") : "- No scheduled events or deadlines"}`,
      `\n### Classrooms Summary (${groups.length}):\n${classLines.length ? classLines.join("\n") : "- No classrooms yet"}`,
      `\n### Voice Vivas Summary (${vivas.length}):\n${vivaLines.length ? vivaLines.join("\n") : "- No vivas yet"}`,
      `\n### Written Assignments Summary (${homeworks.length}):\n${hwLines.length ? hwLines.join("\n") : "- No assignments yet"}`,
      `\n### Per-Student Performance (${allStudentEmails.length} students):\n${studentLines.length ? studentLines.join("\n") : "- No students yet"}`,
    ].join("\n");
  } catch (err) {
    console.warn("[chat] buildTeacherGlobalContext failed:", err.message);
    return "";
  }
}

async function buildSystemPrompt({ userId, message, fileId, access, conversationSummary }) {
  const header = [
    "You are a personalized AI study assistant on Synexis.",
    conversationSummary ? `\nConversation so far:\n${conversationSummary}` : "",
  ];

  // ── No file context → workspace-aware general assistant ────────────────
  if (!fileId || !access) {
    const actor = userId ? await User.findById(userId).select("role").lean() : null;
    if (actor && (actor.role === "teacher" || actor.role === "institution_admin")) {
      const teacherCtx = await buildTeacherGlobalContext(userId);
      return [...header, teacherCtx, `
## YOUR RULES
1. You are the teacher's **Class & Student Performance Analytics Assistant** on Synexis.
2. Use the TEACHER WORKSPACE & CLASS PERFORMANCE CONTEXT above to answer questions about individual student performance, compare classrooms/batches, rank top performers, identify struggling students, analyze viva weak topics & missed points, and summarize written assignment grades.
3. Present comparisons (student-vs-student or class-vs-class) using clean Markdown tables and clear percentages/marks.
4. Never invent students, scores, or submissions not present in the context. If a student hasn't completed a viva or submitted an assignment, state that clearly.
5. Stay focused on teaching, student performance, classrooms, vivas, assignments, and uploaded course materials. Politely decline unrelated off-topic requests.
`].filter(Boolean).join("\n");
    }

    const studentCtx = await buildStudentGlobalContext(userId);
    return [...header, studentCtx, `
## YOUR RULES
1. You are the student's **Performance & Study Overview Assistant**. Focus on their classrooms, viva marks and per-question missed points, written assignment grades and teacher feedback, weak topics, deadlines, study planning, and which books/sections they have access to.
2. Use the STUDENT WORKSPACE CONTEXT above accurately. Never say you cannot see their account or tell them to check external platforms like Canvas, Blackboard, or Moodle.
3. DO NOT TEACH BOOK/PDF CONTENT HERE: If the student asks to explain a concept, walk through a chapter, solve coding/book problems, or answer detailed questions about a book or PDF, do NOT teach it in General Chat. Instead, point them to the matching book and section from their Assigned Books list above and tell them to start a **Book Chat** (+ Chat → select that book) for full book-grounded answers.
4. STAY STRICTLY ON-TOPIC: If the student asks about anything unrelated to their courses, marks, vivas, assignments, or study plan (e.g., celebrities, investors, entertainment, general trivia, personal advice), politely decline in 1–2 sentences and invite them to ask about their performance, vivas, assignments, or study plan instead.
`].filter(Boolean).join("\n");
  }

  // ── Legacy: owner of a file without permission sections → whole file ───
  if (access.isOwner && access.sections.length === 0) {
    const { topicsBlock, weakBlock } = await buildOwnerOverview(fileId, { includeOutline: true });
    const r = await getStructuredContext(message, fileId, 6);
    const ragBlock = r.chunks.length ? `\n## Relevant Content from Student's Documents\n${renderChunks(r.chunks)}\n` : "";
    console.log(`[RAG] mode=${r.mode} sources=${r.chunks.length} (owner, whole file)`);
    return [...header, topicsBlock, weakBlock, ragBlock, `
## YOUR RULES
1. Answer questions about the student's study material fully and in depth, grounding answers in "Relevant Content" when present. You may add general knowledge, examples and clarifications.
2. For "what should I study?", recommend from "Topics Needing Attention" / "Not Studied Yet" if present.
3. For the topic list, reproduce the outline above EXACTLY. Never invent chapters.
4. Be specific, concise, and educationally focused.
`].filter(Boolean).join("\n");
  }

  // ── Tiered path ────────────────────────────────────────────────────────
  const full = access.sections.filter((s) => s.tier === TIER.FULL);
  const brief = access.sections.filter((s) => s.tier === TIER.BRIEF);
  const locked = access.sections.filter((s) => s.tier === TIER.LOCKED);
  const home = access.homeSection;
  const homeLocked = !!(home && home.tier !== TIER.FULL);

  const outlines = await getSectionOutlines(fileId, access.sections);
  const secLine = (s, withTopics, max = 15) => {
    const titles = (outlines.get(s._id) || []).slice(0, max);
    const tag = s.isHome ? " [HOME]" : "";
    const pages = s.pageStart ? ` (pages ${s.pageStart}–${s.pageEnd})` : "";
    return withTopics && titles.length
      ? `  • "${s.title}"${tag}${pages}:\n${titles.map((t) => `      - ${t}`).join("\n")}`
      : `  • "${s.title}"${tag}`;
  };

  let accessBlock = `\n## ACCESS MAP for this chat (authoritative — overrides anything said earlier in the conversation)\n`;
  accessBlock += home
    ? `Home section of this chat: "${home.title}" — ${home.tier === TIER.FULL ? "FULL access" : home.tier === TIER.BRIEF ? "VIEW-ONLY (brief)" : "LOCKED (access removed)"}\n`
    : `This chat is not tied to one section.\n`;
  if (full.length) accessBlock += `\nFULL access — teach in depth:\n${full.map((s) => secLine(s, true)).join("\n")}\n`;
  if (brief.length) accessBlock += `\nVIEW-ONLY — outline + short definitions only:\n${brief.map((s) => secLine(s, true)).join("\n")}\n`;
  if (locked.length) accessBlock += `\nLOCKED — definition-level only (topic names below are for recognition; do not list them to the student):\n${locked.map((s) => secLine(s, true, 8)).join("\n")}\n`;
  if (!access.isOwner && !access.hasGrant) accessBlock += `\nThe student currently has NO granted sections in this file.\n`;

  let weakBlock = "";
  if (access.isOwner) ({ weakBlock } = await buildOwnerOverview(fileId, { includeOutline: false }));

  const ctx = await getTieredContext(message, fileId, access, { limit: 6, relatedCap: 3, backgroundCap: 3 });
  console.log(
    `[RAG] mode=${ctx.mode} primary=${ctx.primary.length} (home=${ctx.primary.filter((c) => c.isHome).length}) related=${ctx.related.length} background=${ctx.background.length} | home=${home ? `${home.title}:${home.tier}` : "none"}`
  );

  const ragBlock = ctx.primary.length
    ? `\n## Relevant Content (FULL access — ground your answer here; [HOME] = this chat's own section)\n${renderChunks(ctx.primary)}\n`
    : "";
  const relatedBlock = ctx.related.length
    ? `\n## Connected Topics the Student Can Also Access (knowledge graph)\n${ctx.related.map((r) => `- ${r.title} (in "${r.sectionTitle}"): ${r.summary}`).join("\n")}\n`
    : "";
  const backgroundBlock = ctx.background.length
    ? `\n## Brief Background — RESTRICTED concepts (definition level ONLY, never expand)\n${ctx.background
        .map((b) => `- ${b.title} (in "${b.sectionTitle}", ${b.tier === TIER.BRIEF ? "view-only" : "locked"}${b.reason === "prerequisite" ? ", prerequisite of the current topic" : ", asked by student"}): ${b.definition}`)
        .join("\n")}\n`
    : "";

  const rules = [
    `\n## YOUR RULES`,
    home && home.tier === TIER.FULL
      ? `1. HOME FIRST: this chat belongs to "${home.title}". For vague or general requests ("explain this", "what are the topics", "give me practice questions"), answer from the home section first.`
      : `1. Prefer FULL-access content when a request is vague.`,
    `2. FULL ACCESS: anything inside a FULL-access section may be taught completely — explanations, examples, code, full solutions — even when it is not the home section. Never refuse or water down FULL-access topics.`,
    `3. PROGRESSIVE RESTRICTION for VIEW-ONLY and LOCKED topics: do NOT refuse flatly and do NOT reply only "this topic is restricted". Give a minimal answer instead: a 1–3 sentence definition or intuition, plus (if relevant) one line on how it connects to what the student is studying. Do NOT give step-by-step explanations, worked examples, code, full problem solutions, or long follow-ups on it. End with one short line such as: "<topic> is covered in <section>, which isn't in your full access — ask your instructor if you need the full walkthrough." VIEW-ONLY topics may additionally have their subtopic outline listed.`,
    `4. PREREQUISITES: when a FULL topic depends on a restricted concept listed under "Brief Background", weave in its short definition so the answer makes sense, then continue teaching the FULL topic in depth.`,
    homeLocked
      ? `5. HOME IS NOT FULLY ACCESSIBLE: the student's access to this chat's section "${home.title}" is ${home.tier === TIER.BRIEF ? "view-only" : "removed"}. If asked whether it is available, say so plainly. Teach it only as rule 3 allows and suggest continuing with a FULL-access section${full.length ? ` (${full.map((s) => `"${s.title}"`).join(", ")})` : ""}.`
      : `5. If the student asks what they can study here, name the FULL-access sections (and VIEW-ONLY ones as overview-only).`,
    `6. GENERAL KNOWLEDGE: general study questions not covered by any section of this book may be answered normally — unless the question is clearly about a VIEW-ONLY or LOCKED topic, in which case rule 3 applies.`,
    `7. Topic-list requests: reproduce FULL and VIEW-ONLY titles exactly as listed above. Never invent chapters. For LOCKED sections mention only the section name.`,
    `8. The ACCESS MAP is current. If earlier messages went deeper into something that is now VIEW-ONLY or LOCKED, do not continue or repeat that depth.`,
    `9. Be specific, concise, and educationally focused.`,
  ].join("\n");

  return [...header, accessBlock, weakBlock, ragBlock, relatedBlock, backgroundBlock, rules]
    .filter(Boolean)
    .join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN HANDLER: POST /api/chat-stream
// Body: { message, chatId, fileId?, folderId? }
// ─────────────────────────────────────────────────────────────────────────────
export const chatStreamHandler = async (req, res) => {

  try {

    const {
      message,
      chatId,
      fileId: bodyFileId,
      folderId: bodyFolderId,
      sectionId: bodySectionId,
    } = req.body;
    const userId = req.user.userId;

    console.log("------ New Streaming Chat ------");
    console.log(`chatId: ${chatId} | fileId: ${bodyFileId} | folderId: ${bodyFolderId} | sectionId: ${bodySectionId}`);

    // ─── Resolve fileId + sectionId (body → ChatSession fallback) ─────────
    let fileId = bodyFileId || null;
    let folderId = bodyFolderId || null;
    let sectionId = bodySectionId || null;

    if (!fileId && !folderId || !sectionId) {
      const session = await ChatSession.findOne({ chatId, userId })
        .select("fileId folderId sectionId")
        .lean();
      if (session) {
        fileId = fileId || session.fileId || null;
        folderId = folderId || session.folderId || null;
        sectionId = sectionId || session.sectionId || null;
        if (fileId || folderId) {
          console.log(`📎 Context from ChatSession — fileId: ${fileId} | folderId: ${folderId} | sectionId: ${sectionId}`);
        }
      }
    }

    // fileId is the primary key; treat folderId as fileId fallback
    const contextFileId = fileId || folderId || null;

    // ─── Load / create ChatContext ────────────────────────────────────────
    let context = await ChatContext.findOne({ chatId });

    if (!context) {
      context = await ChatContext.create({
        chatId,
        userId,
        fileId: contextFileId,
        folderId: folderId || null,
        summary: "",
        recentMessages: [],
      });
    } else if (!context.fileId && contextFileId) {
      await ChatContext.updateOne(
        { chatId },
        { $set: { fileId: contextFileId, folderId: folderId || null } }
      );
      context.fileId = contextFileId;
    }

    // ─── Build topic-scoped system prompt ────────────────────────────────
    const resolvedFileId = contextFileId || context.fileId || null;

    // ─── Resolve progressive access (server-side, from the grant) ────────
    const access = resolvedFileId
      ? await resolveChatAccess({
          fileId: resolvedFileId,
          userId,
          userEmail: req.user?.email,
          homeSectionId: sectionId, // this chat's HOME section
        })
      : null;

    // If permissions changed since this chat's memory was written (or this is
    // an old chat whose home section is now restricted), start memory fresh so
    // earlier full-depth answers can't leak back in.
    const homeRestricted = !!(access?.homeSection && access.homeSection.tier !== TIER.FULL);
    const accessChanged = !!access && (
      (context.accessSig && context.accessSig !== access.signature) ||
      (!context.accessSig && homeRestricted)
    );
    let history = context.recentMessages || [];
    let memorySummary = context.summary || "";
    if (accessChanged) {
      console.log(`🔐 [Access] permissions changed for chat ${chatId} → resetting chat memory`);
      history = [];
      memorySummary = "";
    }

    const systemPromptText = await buildSystemPrompt({
      userId,
      message,
      fileId: resolvedFileId,
      access,
      conversationSummary: memorySummary,
    });

    console.log(`🧠 System prompt built (${systemPromptText.length} chars) | Has context: ${resolvedFileId ? "YES — " + resolvedFileId : "NO"}`);

    // ─── Build LangChain messages ─────────────────────────────────────────
    const messages = [new SystemMessage(systemPromptText)];

    for (const msg of history) {
      messages.push(
        msg.role === "user"
          ? new HumanMessage(msg.content)
          : new AIMessage(msg.content)
      );
    }
    messages.push(new HumanMessage(message));

    // Langfuse: group every LLM call in this request under one chat session.
    const lf = lfConfig({ userId: req.user.email || userId, sessionId: chatId }); // same user id (email) as every other trace

    // ─── SSE headers ──────────────────────────────────────────────────────
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    // ─── Generate Title Asynchronously (if first message) ─────────────────
    const isFirstMessage = context.recentMessages.length === 0;
    let titlePromise = null;
    if (isFirstMessage) {
      titlePromise = model.invoke([
        new SystemMessage("You are a helpful assistant. Provide a short, relevant title (3 to 5 words) for a chat that starts with the following message. Respond ONLY with the title text."),
        new HumanMessage(message)
      ], { ...lf, runName: "chat_title" }).then(res => {
        const title = res.content.trim().replace(/^["']|["']$/g, "");
        return title;
      }).catch(err => {
        console.error("Failed to generate title:", err);
        return null;
      });
    }

    // ─── Stream LLM response ──────────────────────────────────────────────
    const stream = await model.stream(messages, { ...lf, runName: "chat_reply" });
    let assistantText = "";

    for await (const chunk of stream) {
      const token = chunk.content || "";
      assistantText += token;
      // JSON-encode so embedded newlines/special chars don't break SSE format
      res.write(`data: ${JSON.stringify({ text: token })}\n\n`);
    }

    // ─── Send Title if generated ──────────────────────────────────────────
    let finalTitle = null;
    if (titlePromise) {
      finalTitle = await titlePromise;
      if (finalTitle) {
        res.write(`data: ${JSON.stringify({ title: finalTitle })}\n\n`);
      }
    }

    // ─── Save messages ────────────────────────────────────────────────────
    await ChatMessage.insertMany([
      { chatId, userId, role: "user", content: message },
      { chatId, userId, role: "assistant", content: assistantText },
    ]);

    // ─── Score Detection ──────────────────────────────────────────────────
    // Only attempt scoring when there's a file context (topic-based chat)
    if (resolvedFileId) {
      try {
        const scoreDetectionPrompt = `You are evaluating a student's understanding based on a Q&A exchange.

User message: "${message}"
AI response: "${assistantText.slice(0, 800)}"

Did this exchange involve the student demonstrating, answering, or being evaluated on knowledge of a specific topic?

If YES, extract the topic name (use the exact topic name from the study material if possible) and assign a score from 0-10 based on:
- 0-3: No understanding shown or wrong answers
- 4-6: Partial understanding
- 7-8: Good understanding  
- 9-10: Excellent understanding

Return ONLY valid JSON:
{"hasScore": true, "topicName": "exact topic name", "score": 7, "reason": "brief reason"}

If NO knowledge exchange happened (e.g. just asking for explanation, general questions), return:
{"hasScore": false}`;

        const scoreResult = await model.invoke([
          new SystemMessage("You are a strict educational evaluator. Return ONLY valid JSON, no markdown."),
          new HumanMessage(scoreDetectionPrompt)
        ], { ...lf, runName: "score_detection" });

        let scoreData = null;
        try {
          const raw = scoreResult.content.trim().replace(/```json|```/g, "").trim();
          scoreData = JSON.parse(raw);
        } catch (e) {
          console.log("[Score] Could not parse score JSON:", scoreResult.content);
        }

        if (scoreData?.hasScore && scoreData.topicName && typeof scoreData.score === "number") {
          const score = Math.min(10, Math.max(0, scoreData.score));
          const performanceScore = (score / 10) * 100;
          const weakFlag = performanceScore < 70;

          // Find topic in DB to get topicId
          const topicDoc = await Topic.findOne({
            fileId: resolvedFileId,
            title: { $regex: scoreData.topicName.trim(), $options: "i" }
          }).select("_id title").lean();

          const topicName = topicDoc?.title || scoreData.topicName;
          const topicId = topicDoc?._id?.toString() || null;

          // Upsert the score into FolderSchema
          const folder = await Folder.findOneAndUpdate(
            { fileId: resolvedFileId },
            { $setOnInsert: { userId, fileId: resolvedFileId } },
            { upsert: true, returnDocument: "after" }
          );

          const existingTopicIdx = folder.topics.findIndex(
            (t) => t.topicName?.toLowerCase() === topicName.toLowerCase()
          );

          const newMark = { score, total: 10, attemptedAt: new Date() };

          if (existingTopicIdx >= 0) {
            // Add mark to existing topic
            folder.topics[existingTopicIdx].marks.push(newMark);
            const allMarks = folder.topics[existingTopicIdx].marks;
            const avg = allMarks.reduce((s, m) => s + (m.score / m.total) * 100, 0) / allMarks.length;
            folder.topics[existingTopicIdx].performanceScore = Math.round(avg * 10) / 10;
            folder.topics[existingTopicIdx].weakFlag = avg < 70;
          } else {
            // Add new topic entry
            folder.topics.push({
              topicId,
              topicName,
              marks: [newMark],
              performanceScore,
              weakFlag
            });
          }

          await folder.save();

          // Emit scoreUpdate SSE event to frontend
          const updatedTopic = existingTopicIdx >= 0 ? folder.topics[existingTopicIdx] : folder.topics[folder.topics.length - 1];
          res.write(`data: ${JSON.stringify({
            scoreUpdate: {
              topicName,
              score,
              total: 10,
              performanceScore: updatedTopic.performanceScore,
              weakFlag: updatedTopic.weakFlag,
              reason: scoreData.reason
            }
          })}\n\n`);

          console.log(`📊 [Score] Saved: "${topicName}" → ${score}/10 (${performanceScore.toFixed(1)}%) | weak: ${weakFlag}`);
        }
      } catch (scoreErr) {
        console.error("[Score] Detection failed:", scoreErr.message);
        // Non-fatal — don't break the stream
      }
    }

    // ─── Update ChatSession ─────
    const updatePayload = {
      $setOnInsert: {
        ...(contextFileId && { fileId: contextFileId }),
        ...(folderId && { folderId }),
        ...(sectionId && { sectionId }),
      }
    };
    if (finalTitle) {
      updatePayload.$set = { title: finalTitle };
    } else if (isFirstMessage) {
      updatePayload.$setOnInsert.title = message.trim().slice(0, 60);
    }

    await ChatSession.findOneAndUpdate(
      { chatId, userId },
      updatePayload,
      { upsert: true, returnDocument: "after" }
    );

    // ─── Update conversation memory ───────────────────────────────────────
    const updatedMessages = [
      ...history,
      { role: "user", content: message },
      { role: "assistant", content: assistantText },
    ].slice(-8);

    // Generate rolling summary
    const summaryResult = await model.invoke([
      new SystemMessage("Summarize conversations in 2 concise sentences. Focus on topics discussed and key points made."),
      new HumanMessage(
        `Previous summary:\n${memorySummary || "(none)"}\n\nRecent messages:\n${updatedMessages.map((m) => `${m.role}: ${m.content}`).join("\n")}\n\nUpdated summary:`
      ),
    ], { ...lf, runName: "chat_summary" });

    // ─── Save updated context ─────────────────────────────────────────────
    await ChatContext.updateOne(
      { chatId },
      {
        $set: {
          summary: summaryResult.content,
          recentMessages: updatedMessages,
          accessSig: access?.signature ?? null,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    // ─── Done ──────────────────────────────────────────────────────
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();

  } catch (error) {
    console.error("Streaming error:", error);
    res.write(`data: ERROR\n\n`);
    res.end();
  }
};