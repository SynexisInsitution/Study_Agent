import User from "../models/user.js";
import ChatMessage from "../models/chatMessage.js";
import UserFile from "../models/userFile.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import { tokensFor, sumRows } from "./tokenUsage.js";

/**
 * Usage = what students and teachers actually did in a date range.
 *   students: vivas completed, AI study-chat messages, assignment submissions, active students
 *   teachers: vivas raised, assignments created, docs uploaded
 *
 * units: [{ id, name, kind, emails: string[], teacherIds?: string[] }]
 * Each unit gets the same student metrics; a unit with teacherIds also gets teacher metrics.
 */
const DAY = 86_400_000;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const pct = (s) => (s.maxScore > 0 ? (s.totalScore / s.maxScore) * 100 : null);
const mean = (a) => (a.length ? Math.round(a.reduce((n, x) => n + x, 0) / a.length) : null);

export function rangeFrom(daysParam) {
  const days = [7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * DAY);
  from.setHours(0, 0, 0, 0);
  return { days, from, to };
}

export async function computeUsage({ units, from, to, days, teacherIds = null, withTokens = true, workspaceId }) {
  const wsQ = workspaceId === undefined ? {} : { workspaceId: workspaceId ?? null }; // teacher-made counts in one workspace
  const allEmails = [...new Set(units.flatMap((u) => u.emails))];
  const allTeachers = teacherIds || [...new Set(units.flatMap((u) => u.teacherIds || []))];
  const users = allEmails.length ? await User.find({ email: { $in: allEmails } }).select("email").lean() : [];
  const emailOf = new Map(users.map((u) => [String(u._id), u.email]));
  const range = { $gte: from, $lte: to };

  const [sessions, chats, subs, vivasRaised, hwCreated, docs] = await Promise.all([
    allEmails.length ? EvaluationSession.find({ userEmail: { $in: allEmails }, status: "completed", completedAt: range }).select("userEmail totalScore maxScore completedAt").lean() : [],
    users.length ? ChatMessage.find({ userId: { $in: [...emailOf.keys()] }, role: "user", createdAt: range }).select("userId createdAt").lean() : [],
    allEmails.length ? HomeworkSubmission.find({ email: { $in: allEmails }, submittedAt: range }).select("email submittedAt").lean() : [],
    allTeachers.length ? VivaAssignment.find({ ...wsQ, ownerId: { $in: allTeachers }, createdAt: range }).select("ownerId createdAt").lean() : [],
    allTeachers.length ? Homework.find({ ...wsQ, ownerId: { $in: allTeachers }, createdAt: range }).select("ownerId createdAt").lean() : [],
    allTeachers.length ? UserFile.find({ ...wsQ, userId: { $in: allTeachers }, uploadedAt: range }).select("userId uploadedAt").lean() : [],
  ]);
  const chatRows = chats.map((c) => ({ email: emailOf.get(c.userId), at: c.createdAt })).filter((c) => c.email);

  // AI tokens from Langfuse (students + teachers), keyed by email
  const teacherUsers = allTeachers.length ? await User.find({ _id: { $in: allTeachers } }).select("email").lean() : [];
  const teacherEmail = new Map(teacherUsers.map((u) => [String(u._id), u.email]));
  const tk = withTokens
    ? await tokensFor([...allEmails, ...teacherEmail.values()], from, to, workspaceId === undefined ? {} : { workspaceEmails: [...teacherEmail.values()], workspaceId })
    : { available: false, reason: "disabled", partial: false, byEmail: new Map() };
  const tokSum = (emails) => sumRows(emails.flatMap((e) => tk.byEmail.get(String(e).toLowerCase()) || []));

  // Daily series for the whole scope
  const series = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY) series.push({ date: dayKey(t), vivas: 0, chats: 0, submissions: 0, active: 0, tokens: 0, teacherTokens: 0, cost: 0 });
  const idx = new Map(series.map((d, i) => [d.date, i]));
  const activeByDay = series.map(() => new Set());
  const bump = (at, field, email) => { const i = idx.get(dayKey(at)); if (i == null) return; series[i][field]++; if (email) activeByDay[i].add(email); };
  sessions.forEach((s) => bump(s.completedAt, "vivas", s.userEmail));
  chatRows.forEach((c) => bump(c.at, "chats", c.email));
  subs.forEach((s) => bump(s.submittedAt, "submissions", s.email));
  activeByDay.forEach((set, i) => (series[i].active = set.size));
  const studentSet = new Set(allEmails.map((e) => e.toLowerCase()));
  const teacherSet = new Set([...teacherEmail.values()].map((e) => e.toLowerCase()));
  for (const [email, rows] of tk.byEmail) {
    for (const r of rows) {
      const i = idx.get(r.date);
      if (i == null) continue;
      if (studentSet.has(email)) series[i].tokens += r.tokens;
      if (teacherSet.has(email)) series[i].teacherTokens += r.tokens;
      series[i].cost += r.cost;
    }
  }

  const stat = (u) => {
    const em = new Set(u.emails);
    const tids = new Set(u.teacherIds || []);
    const ss = sessions.filter((s) => em.has(s.userEmail));
    const cs = chatRows.filter((c) => em.has(c.email));
    const sb = subs.filter((s) => em.has(s.email));
    const active = new Set([...ss.map((s) => s.userEmail), ...cs.map((c) => c.email), ...sb.map((s) => s.email)]);
    return {
      id: u.id, name: u.name, kind: u.kind, meta: u.meta || null,
      students: em.size, activeStudents: active.size,
      activeRate: em.size ? Math.round((active.size / em.size) * 100) : 0,
      vivas: ss.length, avgScore: mean(ss.map(pct).filter((x) => x != null)),
      chats: cs.length, submissions: sb.length,
      tokens: tokSum(u.emails).tokens,
      cost: tokSum(u.emails).cost,
      ...(tids.size ? {
        teacherTokens: tokSum([...tids].map((id) => teacherEmail.get(id))).tokens,
        vivasRaised: vivasRaised.filter((v) => tids.has(v.ownerId)).length,
        assignmentsCreated: hwCreated.filter((h) => tids.has(h.ownerId)).length,
        docsUploaded: docs.filter((d) => tids.has(d.userId)).length,
      } : {}),
    };
  };

  const everyone = new Set([...sessions.map((s) => s.userEmail), ...chatRows.map((c) => c.email), ...subs.map((s) => s.email)]);
  return {
    range: { days, from, to },
    totals: {
      students: allEmails.length, activeStudents: everyone.size,
      activeRate: allEmails.length ? Math.round((everyone.size / allEmails.length) * 100) : 0,
      vivas: sessions.length, avgScore: mean(sessions.map(pct).filter((x) => x != null)),
      chats: chatRows.length, submissions: subs.length,
      vivasRaised: vivasRaised.length, assignmentsCreated: hwCreated.length, docsUploaded: docs.length,
    },
    tokens: {
      available: tk.available, reason: tk.reason || null, partial: tk.partial, workspaceScoped: !!tk.workspaceScoped,
      students: tokSum(allEmails),
      teachers: tokSum([...teacherEmail.values()]),
    },
    series,
    units: units.map(stat),
  };
}
