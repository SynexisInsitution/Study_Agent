/**
 * Suggested by Claude: Synexis VIVA + STREAM data-flow tests, A to Z.
 *
 *   cd Backend && npm run test:viva                               # same as: node scripts/vivaStreamFlowTests.mjs
 *   node scripts/vivaStreamFlowTests.mjs --keep                   # keep the QA data afterwards
 *   node scripts/vivaStreamFlowTests.mjs --stop-on-fail           # stop at the first failing case
 *
 * TEST DATABASE ONLY: settings come from Backend/.env.test (copy .env.test.example). The script starts its
 * OWN copy of the API in this process, connected to TEST_DB_NAME — it never calls your dev server and never
 * touches the real database. It refuses to run if the database name doesn't contain "test".
 * Output: console + scripts/vivaStreamResults.md (readable report) + vivaStreamResults.json.
 *
 * ─────────────────────────────── THE RULES BEING TESTED ───────────────────────────────
 *  R1  Personal is personal. A teacher's Personal workspace (X-Workspace: personal) only shows
 *      Personal classes, docs, vivas, stream and live sessions. Nothing from the institution.
 *  R2  Institutional is institutional. Inside the institution workspace a teacher sees ONLY their
 *      institution data — never their Personal data, never another teacher's.
 *  R3  Teacher frontend = assigned subjects. Overview, classroom overview, stream, live, vivas list,
 *      calendar: everything is per subject the teacher teaches. Two subjects in the same class
 *      (same students!) must not leak into each other.
 *  R4  FA/HOD live in the ADMIN panel, not the teacher app. In the teacher app an FA is just a teacher:
 *      overview = their assigned subjects only (advise-only = empty). In the admin panel the FA's class
 *      performance shows the whole class, but only INSTITUTION vivas of that class's subjects.
 *  R5  Department = its classes. HOD sees the classes of their department, 404 on others.
 *  R6  Admin = institution data only. Admin class performance / teacher detail / student detail
 *      count institution vivas only — a student's Personal or other-teacher vivas never count.
 *  R7  Workspace switch never serves the other workspace's cached dashboard.
 *  R8  Results follow the subject (teacher change) and the roster (student removed).
 *
 * World built by the script:
 *   Departments CSE (HOD T5), ECE.   Groups G-CSE (c1..c6), G-ECE (e1..e4).
 *   CSE-A = G-CSE, subjects CS201→T1, CS207→T1, CS205→T2, FA = T2.
 *   ECE-A = G-ECE, subject EC101→T3, FA = T4 (advises only, teaches nothing).
 *   T1 also has a PERSONAL class (c1, c2, p1). X is an outside teacher (personal only) who gave c3 a viva.
 * Cleanup deletes only rows of the QA institution / QA users.
 */
import dotenv from "dotenv";
import http from "node:http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import Announcement from "../models/announcement.js";
import ClassEvent from "../models/classEvent.js";
import StreamComment from "../models/streamComment.js";
import Notification from "../models/notification.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, InstitutionStudent,
  JoinRequest, BatchAnnouncement, TeacherCode, AdminAiChat, instOwner,
} from "../models/adminConfig.js";

// Suggested by Claude: .env gives API keys; .env.test wins for everything test-specific (DB, JWT secret)
dotenv.config({ path: ".env" });
dotenv.config({ path: ".env.test", override: true });
const TEST_DB = process.env.TEST_DB_NAME || "synexis_test";
let BASE = "";
const KEEP = process.argv.includes("--keep");
const STOP = process.argv.includes("--stop-on-fail");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 864e5;

/* ======================= setup ======================= */

const TEACHERS = ["T1", "T2", "T3", "T4", "T5"];
const STUDENTS = ["c1", "c2", "c3", "c4", "c5", "c6", "e1", "e2", "e3", "e4", "p1"];
const C = { users: {}, tok: {} };
const uid = (k) => String(C.users[k]._id);
const mail = (k) => C.users[k].email;
const keyOfMail = (e) => Object.keys(C.users).find((k) => C.users[k].email === e) || e;

async function seed() {
  C.tag = "vs" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const mk = (k, role) => User.create({ googleId: `qa-${C.tag}-${k}`, name: `QA ${k}`, email: `${k.toLowerCase()}.${C.tag}@synexis.test`, role });
  C.users.O = await mk("O", "institution_admin");
  for (const k of [...TEACHERS, "X"]) C.users[k] = await mk(k, "teacher");
  for (const k of STUDENTS) C.users[k] = await mk(k, "student");
  const inst = await Institution.create({
    name: `Synexis QA ${C.tag}`, ownerId: uid("O"), admins: [uid("O")],
    teachers: TEACHERS.map((k) => ({ userId: uid(k), name: C.users[k].name, email: mail(k), departmentId: null })),
  });
  C.iid = String(inst._id);
  await User.updateMany({ _id: { $in: ["O", ...TEACHERS].map((k) => C.users[k]._id) } }, { institutionId: inst._id });
  for (const k in C.users) C.tok[k] = jwt.sign({ userId: C.users[k]._id, email: mail(k), role: C.users[k].role }, process.env.JWT_SECRET, { expiresIn: "3h" });
}

async function cleanup() {
  if (!C.iid) return;
  const iid = new mongoose.Types.ObjectId(C.iid);
  const uids = Object.values(C.users).map((u) => String(u._id));
  const emails = Object.values(C.users).map((u) => u.email);
  for (const M of [Batch, Department, InstitutionStudent, AdminMember, AdminRole, InstitutionSettings, JoinRequest, TeacherInvite, BatchAnnouncement, AdminChannel, AdminAiChat]) await M.deleteMany({ institutionId: iid });
  const rooms = (await StudentGroup.find({ $or: [{ ownerId: instOwner(C.iid) }, { ownerId: { $in: uids } }] }).setOptions({ allWorkspaces: true }).select("_id").lean()).map((r) => String(r._id));
  await StreamComment.deleteMany({ classId: { $in: rooms } });
  await StudentGroup.deleteMany({ _id: { $in: rooms } }).setOptions({ allWorkspaces: true });
  await UserFile.deleteMany({ userId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await VivaAssignment.deleteMany({ ownerId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await Announcement.deleteMany({ ownerId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await ClassEvent.deleteMany({ ownerId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await ClassDocAssignment.deleteMany({ teacherId: { $in: uids } });
  await EvaluationSession.deleteMany({ userId: { $in: uids } });
  await Notification.deleteMany({ email: { $in: emails } });
  await TeacherCode.deleteMany({ userId: { $in: uids } });
  await Institution.deleteOne({ _id: iid });
  await User.deleteMany({ _id: { $in: uids } });
}

/* ======================= HTTP ======================= */

// ws: "inst" (default for staff) | "personal" | "all" (default for students). cache: true = let the response cache work.
async function api(who, method, url, body, { ws, cache = false } = {}) {
  const isStudent = C.users[who]?.role === "student";
  const w = ws || (isStudent ? "all" : "inst");
  const header = w === "inst" ? C.iid : w;
  for (let i = 0; i < 4; i++) {
    let r;
    try {
      r = await fetch(BASE + url, {
        method,
        headers: {
          Authorization: `Bearer ${C.tok[who]}`, "Content-Type": "application/json", "X-Workspace": header, "X-Institution-Id": C.iid,
          ...(cache ? {} : { "Cache-Control": "no-cache" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      if (i < 3) { console.log(`        … connection dropped (${e.cause?.code || e.message}), retrying in 5s`); await sleep(5000); continue; }
      throw e;
    }
    if (r.status === 429) { await sleep(1000 * (Number(r.headers.get("retry-after")) || 5)); continue; }
    let j = null; try { j = await r.json(); } catch { /* empty */ }
    return { status: r.status, body: j };
  }
  return { status: 429, body: null };
}
const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} → HTTP ${r.status} ${r.body?.message || ""}`); return r; };

/* ======================= the model (what SHOULD exist) ======================= */
// Subject key = "CSE-A·CS201". Institution subject classrooms are keyed the same way.
const W = {
  depts: {}, groups: {}, classes: {},
  rooms: {},   // subjKey → { id, owner, ck, code }
  proom: {},   // personal classrooms: key → { id, owner, members:Set }
  docs: {},    // dk → { id, owner, ws:"inst"|"p", subj, room, title }
  vivas: {},   // vk → { id, owner, ws, subj, room, title, due }
  S: [],       // sessions → { st, v, d, pct, done }
  ann: {}, events: {}, comments: {}, annIds: {}, // per room key
};
const roomName = (k) => k.replace("·", " · ");
const classMembers = (ck) => new Set(W.classes[ck].groups.flatMap((g) => [...W.groups[g].members]));
const wsOf = (s) => W.docs[s.d].ws;
const ownerOf = (s) => W.docs[s.d].owner;
const subjOf = (s) => (s.v ? W.vivas[s.v].subj : W.docs[s.d].subj);
const count = (f) => W.S.filter((s) => s.done && f(s)).length;
const sorted = (a) => [...a].sort();
const roomsOf = (t) => Object.entries(W.rooms).filter(([, r]) => r.owner === t).map(([k]) => k);
const proomsOf = (t) => Object.entries(W.proom).filter(([, r]) => r.owner === t).map(([k]) => k);
const roomAny = (k) => W.rooms[k] || W.proom[k];
const docWs = (ws) => (ws === "personal" ? "p" : "inst");

const exp = {
  // R1/R2/R3: teacher home overview
  ov(t, ws) {
    const w = docWs(ws);
    if (w === "inst") {
      const rs = roomsOf(t);
      const students = new Set([...rs.flatMap((k) => [...classMembers(W.rooms[k].ck)]), ...Object.values(W.docs).filter((d) => d.owner === t && d.ws === "inst").flatMap((d) => d.assignedTo)]);
      return { classrooms: rs.length, students: students.size, vivas: count((s) => ownerOf(s) === t && wsOf(s) === "inst") };
    }
    const ps = proomsOf(t);
    const students = new Set([...ps.flatMap((k) => [...W.proom[k].members]), ...Object.values(W.docs).filter((d) => d.owner === t && d.ws === "p").flatMap((d) => d.assignedTo)]);
    return { classrooms: ps.length, students: students.size, vivas: count((s) => ownerOf(s) === t && wsOf(s) === "p") };
  },
  // R3: one subject classroom (institution) or one personal classroom
  cls(k) {
    if (W.rooms[k]) {
      const mem = classMembers(W.rooms[k].ck);
      return { students: mem.size, vivas: count((s) => wsOf(s) === "inst" && subjOf(s) === k && mem.has(s.st)), assignments: Object.values(W.vivas).filter((v) => v.subj === k).length };
    }
    const p = W.proom[k];
    return { students: p.members.size, vivas: count((s) => wsOf(s) === "p" && ownerOf(s) === p.owner && p.members.has(s.st)), assignments: Object.values(W.vivas).filter((v) => v.room === k).length };
  },
  stream: (k) => ({
    announcements: W.ann[k] || 0, events: W.events[k] || 0, comments: W.comments[k] || 0,
    vivas: sorted(Object.values(W.vivas).filter((v) => v.room === k).map((v) => v.title)),
    docs: sorted(Object.values(W.docs).filter((d) => d.room === k).map((d) => d.title)),
  }),
  live: (t, ws) => sorted(W.S.filter((s) => !s.done && ownerOf(s) === t && wsOf(s) === docWs(ws)).map((s) => s.st)),
  assignments: (t, ws) => sorted(Object.values(W.vivas).filter((v) => v.owner === t && v.ws === docWs(ws)).map((v) => v.title)),
  calendar: (t, ws) => ({
    events: (docWs(ws) === "inst" ? roomsOf(t) : proomsOf(t)).reduce((n, k) => n + (W.events[k] || 0), 0),
    vivas: sorted(Object.values(W.vivas).filter((v) => v.owner === t && v.ws === docWs(ws) && v.due).map((v) => v.title)),
  }),
  // R4/R6: whole class, institution vivas of the class's subjects only
  classPerf(ck) {
    const mem = classMembers(ck);
    const subs = Object.keys(W.classes[ck].subjects).map((code) => `${ck}·${code}`);
    const inClass = (s) => wsOf(s) === "inst" && subs.includes(subjOf(s)) && mem.has(s.st);
    return {
      students: mem.size, vivas: count(inClass),
      subjects: Object.fromEntries(Object.keys(W.classes[ck].subjects).sort().map((code) => [code, count((s) => inClass(s) && subjOf(s) === `${ck}·${code}`)])),
      c1: mem.has("c1") ? count((s) => inClass(s) && s.st === "c1") : null,
    };
  },
  adminTeacher: (t) => ({
    vivas: sorted(Object.values(W.vivas).filter((v) => v.owner === t && v.ws === "inst").map((v) => v.title)),
    completions: count((s) => s.v && W.vivas[s.v].owner === t && W.vivas[s.v].ws === "inst"),
  }),
  adminStudent: (st) => ({
    vivas: sorted(Object.values(W.vivas).filter((v) => v.ws === "inst" && W.rooms[v.subj] && classMembers(W.rooms[v.subj].ck).has(st)).map((v) => v.title)),
    completed: count((s) => s.st === st && wsOf(s) === "inst"),
    practice: count((s) => s.st === st && wsOf(s) === "inst" && !s.v),
  }),
  // Suggested by Claude: teacher's Students pages — same workspace split as the overview
  teacherStudents(t, ws) {
    const w = docWs(ws);
    const emails = w === "inst"
      ? new Set([...roomsOf(t).flatMap((k) => [...classMembers(W.rooms[k].ck)]), ...Object.values(W.docs).filter((d) => d.owner === t && d.ws === "inst").flatMap((d) => d.assignedTo)])
      : new Set([...proomsOf(t).flatMap((k) => [...W.proom[k].members]), ...Object.values(W.docs).filter((d) => d.owner === t && d.ws === "p").flatMap((d) => d.assignedTo)]);
    return Object.fromEntries([...emails].sort().map((st) => [st, count((s) => s.st === st && ownerOf(s) === t && wsOf(s) === w)]));
  },
  teacherStudent: (t, st, ws) => ({ vivasCompleted: count((s) => s.st === st && ownerOf(s) === t && wsOf(s) === docWs(ws)) }),
  // Student's own overview: every class they're in (Personal + institution together, by design) and every viva given to them
  studentOverview: (st) => ({
    classrooms: Object.values(W.rooms).filter((r) => classMembers(r.ck).has(st)).length + Object.values(W.proom).filter((r) => r.members.has(st)).length,
    vivas: sorted(Object.values(W.vivas).filter((v) => v.students.includes(st)).map((v) => v.title)),
  }),
  // Suggested by Claude: docs of a subject the teacher lost show as unassigned in their library
  unassigned: (t) => sorted(Object.values(W.docs).filter((d) => d.owner === t && d.ws === "inst" && d.detached).map((d) => d.title)),
  studentCls: (k) => ({ announcements: W.ann[k] || 0, events: W.events[k] || 0, vivas: sorted(Object.values(W.vivas).filter((v) => v.room === k).map((v) => v.title)) }),
};

/* ======================= views (what the API shows) ======================= */

const V = {
  ov: (t, ws = "inst") => ({
    label: `${t} home overview (${ws})`,
    got: async () => { const r = await api(t, "GET", "/teacher/overview", undefined, { ws }); const k = r.body?.kpis || {}; return r.status === 200 ? { classrooms: k.classrooms, students: k.students, vivas: k.vivas } : r.status; },
    want: () => exp.ov(t, ws),
  }),
  rooms: (t) => ({
    label: `${t} subject classrooms`,
    got: async () => sorted(((await api(t, "GET", "/teacher/batches")).body?.batches || []).flatMap((b) => (b.teaching || []).filter((x) => x.subjectId).map((x) => `${b.name}·${x.subjectCode}`))),
    want: () => sorted(roomsOf(t)),
  }),
  cls: (k) => ({
    label: `Classroom overview ${roomName(k)}`,
    got: async () => {
      const r = roomAny(k);
      const res = await api(r.owner, "GET", `/teacher/classrooms/${r.id}/overview`, undefined, { ws: W.proom[k] ? "personal" : "inst" });
      return res.status === 200 ? { students: res.body.kpis.students, vivas: res.body.kpis.vivas, assignments: res.body.kpis.assignments } : res.status;
    },
    want: () => exp.cls(k),
  }),
  stream: (k) => ({
    label: `Stream ${roomName(k)}`,
    got: async () => {
      const r = roomAny(k);
      const res = await api(r.owner, "GET", `/teacher/classrooms/${r.id}/stream`, undefined, { ws: W.proom[k] ? "personal" : "inst" });
      if (res.status !== 200) return res.status;
      const it = res.body.items || [];
      return {
        announcements: it.filter((i) => i.kind === "announcement").length, events: it.filter((i) => i.kind === "event").length,
        comments: it.reduce((n, i) => n + (i.comments || []).length, 0),
        vivas: sorted(it.filter((i) => i.kind === "viva").map((i) => i.title)), docs: sorted(it.filter((i) => i.kind === "doc").map((i) => i.title)),
      };
    },
    want: () => exp.stream(k),
  }),
  live: (t, ws = "inst") => ({
    label: `${t} live vivas (${ws})`,
    got: async () => sorted(((await api(t, "GET", "/teacher/live-vivas", undefined, { ws })).body?.live || []).map((l) => keyOfMail(l.studentEmail))),
    want: () => exp.live(t, ws),
  }),
  assignments: (t, ws = "inst") => ({
    label: `${t} vivas list (${ws})`,
    got: async () => sorted(((await api(t, "GET", "/teacher/assignments", undefined, { ws })).body?.assignments || []).map((a) => a.title)),
    want: () => exp.assignments(t, ws),
  }),
  calendar: (t, ws = "inst") => ({
    label: `${t} calendar (${ws})`,
    got: async () => { const it = (await api(t, "GET", "/teacher/calendar", undefined, { ws })).body?.items || []; return { events: it.filter((i) => i.kind === "event").length, vivas: sorted(it.filter((i) => i.kind === "viva").map((i) => i.title)) }; },
    want: () => exp.calendar(t, ws),
  }),
  fa: (t, ck, wantStatus = 200) => ({
    label: `${t} (FA, admin panel) class performance ${ck}`,
    got: async () => perfShape(await api(t, "GET", `/admin/batches/${W.classes[ck].id}/performance`)),
    want: () => (wantStatus === 200 ? exp.classPerf(ck) : wantStatus),
  }),
  adminPerf: (who, ck, wantStatus = 200) => ({
    label: `${who === "O" ? "Admin" : `${who} (HOD)`} class performance ${ck}`,
    got: async () => perfShape(await api(who, "GET", `/admin/batches/${W.classes[ck].id}/performance`)),
    want: () => (wantStatus === 200 ? exp.classPerf(ck) : wantStatus),
  }),
  adminTeacher: (t) => ({
    label: `Admin teacher detail ${t}`,
    got: async () => { const r = await api("O", "GET", `/admin/teachers/${uid(t)}/detail`); return r.status === 200 ? { vivas: sorted(r.body.vivas.map((v) => v.title)), completions: r.body.stats.vivaCompletions } : r.status; },
    want: () => exp.adminTeacher(t),
  }),
  adminStudent: (st) => ({
    label: `Admin student detail ${st}`,
    got: async () => { const r = await api("O", "GET", `/admin/students/${encodeURIComponent(mail(st))}/detail`); return r.status === 200 ? { vivas: sorted(r.body.vivas.map((v) => v.title)), completed: r.body.stats.vivasCompleted, practice: r.body.practice.length } : r.status; },
    want: () => exp.adminStudent(st),
  }),
  studentCls: (st, k) => ({
    label: `Student ${st} sees ${roomName(k)}`,
    got: async () => {
      const r = await api(st, "GET", `/student/classrooms/${roomAny(k).id}/overview`);
      if (r.status !== 200) return r.status;
      const it = r.body.stream || [];
      return { announcements: it.filter((i) => i.kind === "announcement").length, events: it.filter((i) => i.kind === "event").length, vivas: sorted(it.filter((i) => i.kind === "viva").map((i) => i.title)) };
    },
    want: () => exp.studentCls(k),
  }),
  teacherStudents: (t, ws = "inst") => ({
    label: `${t} Students list (${ws})`,
    got: async () => Object.fromEntries(((await api(t, "GET", "/teacher/students?all=1", undefined, { ws })).body?.students || []).map((r) => [keyOfMail(r.email), r.vivas]).sort()),
    want: () => exp.teacherStudents(t, ws),
  }),
  teacherStudent: (t, st, ws = "inst") => ({
    label: `${t} student page ${st} (${ws})`,
    got: async () => { const r = await api(t, "GET", `/teacher/students/${encodeURIComponent(mail(st))}`, undefined, { ws }); return r.status === 200 ? { vivasCompleted: r.body.stats.vivasCompleted } : r.status; },
    want: () => exp.teacherStudent(t, st, ws),
  }),
  studentOverview: (st) => ({
    label: `Student ${st} overview`,
    got: async () => { const r = await api(st, "GET", "/student/overview"); return r.status === 200 ? { classrooms: r.body.kpis.classrooms, vivas: sorted((r.body.assignments || []).filter((a) => a.kind === "viva").map((a) => a.title)) } : r.status; },
    want: () => exp.studentOverview(st),
  }),
  unassigned: (t) => ({
    label: `${t} unassigned docs`,
    got: async () => sorted(((await api(t, "GET", "/teacher/docs?unassigned=1&page=1&limit=100")).body?.docs || []).map((d) => d.fileName)),
    want: () => exp.unassigned(t),
  }),
  // R7: prime the cache in Personal, then read the institution overview with caching ON
  cacheSwitch: (t) => ({
    label: `${t} overview after workspace switch (cache on)`,
    got: async () => {
      await api(t, "GET", "/teacher/overview", undefined, { ws: "personal", cache: true });
      const r = await api(t, "GET", "/teacher/overview", undefined, { ws: "inst", cache: true });
      const k = r.body?.kpis || {};
      return { classrooms: k.classrooms, students: k.students, vivas: k.vivas };
    },
    want: () => exp.ov(t, "inst"),
  }),
};
function perfShape(r) {
  if (r.status !== 200) return r.status;
  const b = r.body;
  const c1 = (b.students || []).find((s) => s.email === mail("c1"));
  return {
    students: b.summary.students, vivas: b.summary.vivas,
    subjects: Object.fromEntries((b.subjects || []).map((s) => [s.subjectCode, s.vivas]).sort()),
    c1: c1 ? c1.vivas : null,
  };
}

/* ======================= actions (API / DB + model update) ======================= */

const strip = (s) => ({ ...(s._id ? { _id: s._id } : {}), teacherId: s.teacherId || "", subject: s.subject, subjectCode: s.subjectCode || "", credits: s.credits ?? null, hoursPerWeek: s.hoursPerWeek ?? null, startDate: s.startDate || null, endDate: s.endDate || null });
const getSubjects = async (ck) => (await api("O", "GET", `/admin/batches/${W.classes[ck].id}`)).body?.batch?.subjects || [];
const putSubjects = (ck, rows) => api("O", "PATCH", `/admin/batches/${W.classes[ck].id}`, { subjects: rows.map(strip) });

const A = {
  async dept(dk) {
    const r = ok(await api("O", "POST", "/admin/departments", { name: dk, code: dk }), `dept ${dk}`);
    W.depts[dk] = { id: String(r.body.department._id) };
  },
  async hod(dk, t) { ok(await api("O", "PATCH", `/admin/departments/${W.depts[dk].id}`, { hodId: uid(t) }), `HOD ${dk}`); },
  async group(gk, dk, keys) {
    const r = ok(await api("O", "POST", "/admin/groups", { name: gk, departmentId: W.depts[dk].id, members: keys.map((k) => ({ name: C.users[k].name, email: mail(k) })) }), `group ${gk}`);
    W.groups[gk] = { id: String(r.body.group._id), members: new Set(keys) };
  },
  async cls(ck, dk, gks) {
    const r = ok(await api("O", "POST", "/admin/batches", { name: ck, departmentId: W.depts[dk].id, groupIds: gks.map((g) => W.groups[g].id) }), `class ${ck}`);
    W.classes[ck] = { id: String(r.body.batch._id), groups: gks, subjects: {}, advisor: null };
  },
  async subjects(ck, map) {
    const cur = await getSubjects(ck);
    const rows = [...cur.filter((s) => !(s.subjectCode in map)), ...Object.entries(map).map(([code, t]) => ({ ...(cur.find((s) => s.subjectCode === code) || {}), subject: code, subjectCode: code, teacherId: uid(t) }))];
    ok(await putSubjects(ck, rows), `subjects ${ck}`);
    Object.assign(W.classes[ck].subjects, map);
    await A.syncRooms();
  },
  async advisor(ck, t) { ok(await api("O", "PATCH", `/admin/batches/${W.classes[ck].id}`, { advisorId: uid(t) }), `FA ${ck}`); W.classes[ck].advisor = t; },
  // Opening the portal syncs subject classrooms; read their ids back
  async syncRooms() {
    W.rooms = {};
    for (const t of TEACHERS) {
      const bs = (await api(t, "GET", "/teacher/batches")).body?.batches || [];
      bs.forEach((b) => (b.teaching || []).filter((x) => x.subjectId).forEach((x) => (W.rooms[`${b.name}·${x.subjectCode}`] = { id: x.classroomId, owner: t, ck: b.name, code: x.subjectCode })));
    }
  },
  async personalRoom(pk, t, keys) {
    const g = await StudentGroup.create({ ownerId: uid(t), name: pk, kind: "classroom", workspaceId: null, members: keys.map((k) => ({ name: C.users[k].name, email: mail(k), joinedAt: new Date() })) });
    W.proom[pk] = { id: String(g._id), owner: t, members: new Set(keys) };
  },
  // doc: owner t, ws "inst"|"p", attached to room key (subject or personal room), shared with keys
  async doc(dk, t, ws, room, keys) {
    const f = await UserFile.create({ userId: uid(t), fileName: dk, s3Key: `qa/${C.tag}/${dk}.pdf`, fileSize: 1, workspaceId: ws === "inst" ? C.iid : null, assignedTo: keys.map(mail) });
    if (room) await ClassDocAssignment.create({ teacherId: uid(t), fileId: String(f._id), groupId: roomAny(room).id, sections: [] });
    W.docs[dk] = { id: String(f._id), owner: t, ws, subj: ws === "inst" ? room : null, room, title: dk, assignedTo: keys };
  },
  async viva(vk, dk, room, keys, due = null) {
    const d = W.docs[dk];
    const v = await VivaAssignment.create({
      ownerId: uid(d.owner), fileId: d.id, title: vk, count: 3, workspaceId: d.ws === "inst" ? C.iid : null,
      groupIds: room ? [roomAny(room).id] : [], studentEmails: keys.map(mail), dueAt: due ? new Date(Date.now() + due * DAY) : null,
    });
    W.vivas[vk] = { id: String(v._id), owner: d.owner, ws: d.ws, subj: d.ws === "inst" ? room : null, room, title: vk, due: !!due, doc: dk, students: keys };
  },
  // rows: [student, vivaKey|null, docKey|null, pct|null]  pct null = in progress (live)
  async sessions(rows) {
    for (const [st, vk, dkIn, pct] of rows) {
      const dk = dkIn || W.vivas[vk].doc;
      const done = pct != null;
      const q = { topicTitle: "QA concept", parentTopic: "QA heading", question: "QA question?", score: done ? pct / 10 : 5, answeredAt: new Date() };
      await EvaluationSession.create({
        userId: uid(st), userEmail: mail(st), fileId: W.docs[dk].id, assignmentId: vk ? W.vivas[vk].id : null,
        status: done ? "completed" : "in_progress", totalScore: done ? pct : 0, maxScore: done ? 100 : 0,
        completedAt: done ? new Date(Date.now() - DAY) : null, questions: [q], currentIndex: done ? 0 : 1,
      });
      W.S.push({ st, v: vk, d: dk, pct, done });
    }
  },
  async announce(room, text) {
    const r = roomAny(room);
    const res = ok(await api(r.owner, "POST", `/teacher/classrooms/${r.id}/announcements`, { text }, { ws: W.proom[room] ? "personal" : "inst" }), `announce ${room}`);
    W.ann[room] = (W.ann[room] || 0) + 1;
    (W.annIds[room] ||= []).push(String(res.body.announcement._id));
  },
  async event(room, title, inDays) {
    const r = roomAny(room);
    ok(await api(r.owner, "POST", `/teacher/classrooms/${r.id}/events`, { title, startAt: new Date(Date.now() + inDays * DAY).toISOString() }, { ws: W.proom[room] ? "personal" : "inst" }), `event ${room}`);
    W.events[room] = (W.events[room] || 0) + 1;
  },
  async studentComment(st, room) {
    ok(await api(st, "POST", `/student/classrooms/${roomAny(room).id}/comments`, { kind: "announcement", itemId: W.annIds[room][0], text: `QA comment from ${st}` }), `comment ${room}`);
    W.comments[room] = (W.comments[room] || 0) + 1;
  },
  async moveSubject(ck, code, t) {
    const k = `${ck}·${code}`;
    await A.subjects(ck, { [code]: t });
    Object.values(W.docs).filter((d) => d.subj === k && d.owner !== t).forEach((d) => { d.detached = true; d.room = null; d.assignedTo = []; });
  },
  async removeFromGroup(gk, st) {
    ok(await api("O", "PATCH", `/admin/groups/${W.groups[gk].id}`, { removeEmails: [mail(st)] }), `remove ${st}`);
    W.groups[gk].members.delete(st);
    await A.syncRooms();
  },
};

/* ======================= runner ======================= */

const results = [];
const norm = (v) => JSON.stringify(v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
const diff = (got, want) => {
  if (!got || !want || typeof got !== "object" || typeof want !== "object" || Array.isArray(got)) return `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`;
  return Object.keys({ ...got, ...want }).filter((k) => norm(got[k]) !== norm(want[k])).map((k) => `${k}: got ${JSON.stringify(got[k])}, want ${JSON.stringify(want[k])}`).join("; ");
};
let stopped = false, stage = "";

async function step(id, rule, title, action, views) {
  if (stopped) return;
  const cur = { id, stage, rule, title, checks: [] };
  try {
    if (action) await action();
    for (const v of views) {
      const got = await v.got();
      const want = v.want();
      const pass = norm(got) === norm(want);
      cur.checks.push({ label: v.label, ok: pass, detail: pass ? "" : diff(got, want), got, want });
    }
  } catch (e) { cur.error = e.message; }
  cur.status = cur.error ? "error" : cur.checks.every((c) => c.ok) ? "pass" : "fail";
  results.push(cur);
  console.log(`${cur.status === "pass" ? "PASS " : cur.status === "fail" ? "FAIL " : "ERROR"} ${id} [${rule}] ${title}  [${cur.checks.filter((c) => c.ok).length}/${cur.checks.length}]${cur.error ? `  — ${cur.error}` : ""}`);
  cur.checks.filter((c) => !c.ok).forEach((c) => console.log(`        ✗ ${c.label}: ${c.detail}`));
  if (STOP && cur.status !== "pass") stopped = true;
}
const S = (name) => { stage = name; console.log(`\n── ${name} ──`); };

/* ======================= the cases, A → Z ======================= */

async function cases() {
  const CSE = ["c1", "c2", "c3", "c4", "c5", "c6"], ECE = ["e1", "e2", "e3", "e4"];
  const K = { a201: "CSE-A·CS201", a207: "CSE-A·CS207", a205: "CSE-A·CS205", e101: "ECE-A·EC101", pers: "T1 Personal" };

  S("A. Institution set-up (admin API)");
  await step("A01", "R5", "Departments CSE + ECE, T5 = CSE HOD", async () => { await A.dept("CSE"); await A.dept("ECE"); await A.hod("CSE", "T5"); }, []);
  await step("A02", "R5", "Groups G-CSE (c1..c6), G-ECE (e1..e4)", async () => { await A.group("G-CSE", "CSE", CSE); await A.group("G-ECE", "ECE", ECE); }, []);
  await step("A03", "R3", "Classes CSE-A, ECE-A with subjects (T1 teaches CS201+CS207, T2 CS205, T3 EC101)", async () => {
    await A.cls("CSE-A", "CSE", ["G-CSE"]); await A.cls("ECE-A", "ECE", ["G-ECE"]);
    await A.subjects("CSE-A", { CS201: "T1", CS207: "T1", CS205: "T2" }); await A.subjects("ECE-A", { EC101: "T3" });
  }, [V.rooms("T1"), V.rooms("T2"), V.rooms("T3"), V.rooms("T4")]);
  await step("A04", "R4", "FA: T2 on CSE-A (also teaches CS205), T4 on ECE-A (advises only)", async () => { await A.advisor("CSE-A", "T2"); await A.advisor("ECE-A", "T4"); await A.syncRooms(); },
    [V.rooms("T2"), V.rooms("T4"), V.ov("T4"), V.fa("T2", "CSE-A"), V.fa("T4", "ECE-A")]);

  S("B. Docs and viva assignments");
  await step("B01", "R3", "Institution docs attached to their subject classrooms", async () => {
    await A.doc("D-CS201", "T1", "inst", K.a201, CSE); await A.doc("D-CS207", "T1", "inst", K.a207, CSE);
    await A.doc("D-CS205", "T2", "inst", K.a205, CSE); await A.doc("D-EC101", "T3", "inst", K.e101, ECE);
  }, [V.stream(K.a201), V.stream(K.a207), V.stream(K.a205), V.stream(K.e101)]);
  await step("B02", "R3", "Viva per subject (V-CS201 due in 7 days)", async () => {
    await A.viva("V-CS201", "D-CS201", K.a201, CSE, 7); await A.viva("V-CS207", "D-CS207", K.a207, CSE);
    await A.viva("V-CS205", "D-CS205", K.a205, CSE); await A.viva("V-EC101", "D-EC101", K.e101, ECE);
  }, [V.assignments("T1"), V.assignments("T2"), V.stream(K.a201), V.stream(K.a207), V.studentCls("c1", K.a201), V.studentCls("c1", K.a207)]);
  await step("B03", "R1", "T1's PERSONAL class (c1, c2, p1) with a personal doc + viva", async () => {
    await A.personalRoom(K.pers, "T1", ["c1", "c2", "p1"]);
    await A.doc("P-T1", "T1", "p", K.pers, ["c1", "c2", "p1"]); await A.viva("V-T1P", "P-T1", K.pers, ["c1", "c2", "p1"], 5);
  }, [V.assignments("T1", "personal"), V.assignments("T1", "inst"), V.stream(K.pers), V.studentCls("c1", K.pers)]);
  await step("B04", "R1", "Outside teacher X (personal only) gives c3 a viva", async () => {
    await A.doc("P-X", "X", "p", null, ["c3"]); await A.viva("V-X", "P-X", null, ["c3"]);
  }, [V.assignments("X", "personal"), V.assignments("T1", "inst")]);

  S("C. Viva results");
  await step("C01", "R3", "CS201 results: c1 80, c2 60, c3 40", () => A.sessions([["c1", "V-CS201", null, 80], ["c2", "V-CS201", null, 60], ["c3", "V-CS201", null, 40]]),
    [V.ov("T1"), V.cls(K.a201), V.cls(K.a207), V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A")]);
  await step("C02", "R3", "CS207 results (same teacher, same students): c1 90, c5 50", () => A.sessions([["c1", "V-CS207", null, 90], ["c5", "V-CS207", null, 50]]),
    [V.ov("T1"), V.cls(K.a201), V.cls(K.a207), V.fa("T2", "CSE-A")]);
  await step("C03", "R2", "CS205 results (T2): c2 70, c6 30", () => A.sessions([["c2", "V-CS205", null, 70], ["c6", "V-CS205", null, 30]]),
    [V.ov("T2"), V.ov("T1"), V.cls(K.a205), V.fa("T2", "CSE-A")]);
  await step("C04", "R5", "EC101 results (T3): e1 85, e2 45", () => A.sessions([["e1", "V-EC101", null, 85], ["e2", "V-EC101", null, 45]]),
    [V.ov("T3"), V.fa("T4", "ECE-A"), V.adminPerf("T5", "CSE-A"), V.adminPerf("T5", "ECE-A", 404), V.adminPerf("O", "ECE-A")]);
  await step("C05", "R3", "Practice vivas: c4 on D-CS201 (70), c1 on D-CS205 (60)", () => A.sessions([["c4", null, "D-CS201", 70], ["c1", null, "D-CS205", 60]]),
    [V.ov("T1"), V.ov("T2"), V.cls(K.a201), V.cls(K.a205), V.fa("T2", "CSE-A")]);
  await step("C06", "R1", "T1 PERSONAL results: c1 100, p1 20, c2 practice 50", () => A.sessions([["c1", "V-T1P", null, 100], ["p1", "V-T1P", null, 20], ["c2", null, "P-T1", 50]]),
    [V.ov("T1", "personal"), V.ov("T1"), V.cls(K.pers), V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A"), V.adminStudent("c1")]);
  await step("C07", "R6", "X PERSONAL result: c3 75 (c3 is a CSE-A student)", () => A.sessions([["c3", "V-X", null, 75]]),
    [V.ov("X", "personal"), V.ov("T1"), V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A"), V.adminStudent("c3")]);

  S("D. Live vivas");
  await step("D01", "R1/R2/R3", "In progress: c4 V-CS201, c2 V-T1P (personal), c6 V-CS205, c3 V-X", () => A.sessions([["c4", "V-CS201", null, null], ["c2", "V-T1P", null, null], ["c6", "V-CS205", null, null], ["c3", "V-X", null, null]]),
    [V.live("T1"), V.live("T1", "personal"), V.live("T2"), V.live("T3"), V.live("X", "personal"), V.ov("T1")]);

  S("E. Stream");
  await step("E01", "R3", "T1 announcement in CS201", () => A.announce(K.a201, "CS201: read chapter 2"),
    [V.stream(K.a201), V.stream(K.a207), V.studentCls("c1", K.a201), V.studentCls("c1", K.a207)]);
  await step("E02", "R3", "T1 event in CS207 (in 3 days)", () => A.event(K.a207, "CS207 lab", 3),
    [V.stream(K.a207), V.stream(K.a201), V.calendar("T1"), V.calendar("T1", "personal")]);
  await step("E03", "R2", "T2 announcement in CS205", () => A.announce(K.a205, "CS205: quiz Friday"),
    [V.stream(K.a205), V.stream(K.a201), V.studentCls("c2", K.a205)]);
  await step("E04", "R1", "T1 announcement in PERSONAL class", () => A.announce(K.pers, "Personal batch: extra session"),
    [V.stream(K.pers), V.stream(K.a201), V.studentCls("c1", K.pers), V.studentCls("c1", K.a201)]);
  await step("E05", "R3", "Student c1 comments on the CS201 announcement", () => A.studentComment("c1", K.a201),
    [V.stream(K.a201), V.stream(K.a207), V.stream(K.pers)]);

  S("F. Admin, HOD and FA views");
  await step("F01", "R6", "Admin teacher detail", null, [V.adminTeacher("T1"), V.adminTeacher("T2"), V.adminTeacher("T3")]);
  await step("F02", "R6", "Admin student detail", null, [V.adminStudent("c1"), V.adminStudent("c2"), V.adminStudent("e1")]);
  await step("F03", "R5", "HOD T5 sees CSE classes only", null, [V.adminPerf("T5", "CSE-A"), V.adminPerf("T5", "ECE-A", 404)]);
  await step("F04", "R4", "FA scope (admin panel): T4 can't open CSE-A; in the teacher app FA = own subjects only", null, [V.fa("T4", "CSE-A", 404), V.fa("T2", "ECE-A", 404), V.ov("T4"), V.ov("T2")]);

  S("G. Workspace switch");
  await step("G01", "R7", "Personal → institution overview within 30s (response cache on)", null, [V.cacheSwitch("T1")]);
  await step("G02", "R1", "Personal workspace shows no institution data", null, [V.ov("T1", "personal"), V.assignments("T1", "personal"), V.live("T1", "personal"), V.calendar("T1", "personal")]);

  S("I. Student pages");
  await step("I01", "R1/R2", "Teacher Students list + student page, institution vs Personal", null, [
    V.teacherStudents("T1"), V.teacherStudents("T1", "personal"), V.teacherStudents("T2"),
    V.teacherStudent("T1", "c1"), V.teacherStudent("T1", "c1", "personal"), V.teacherStudent("T2", "c1"), V.teacherStudent("T1", "c3"),
  ]);
  await step("I02", "R3", "Student's own overview: all their classes and vivas", null, [V.studentOverview("c1"), V.studentOverview("c3"), V.studentOverview("e1"), V.studentOverview("p1")]);

  S("H. Changes");
  await step("H01", "R8", "CS207 moved from T1 to T3 — results follow the subject, T1's doc becomes unassigned", () => A.moveSubject("CSE-A", "CS207", "T3"),
    [V.rooms("T1"), V.rooms("T3"), V.unassigned("T1"), V.unassigned("T3"), V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A")]);
  await step("H02", "R8", "CS207 back to T1 — classroom returns, doc stays unassigned until T1 re-assigns it", () => A.subjects("CSE-A", { CS207: "T1" }),
    [V.rooms("T1"), V.rooms("T3"), V.unassigned("T1"), V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A")]);
  await step("H03", "R8", "c5 removed from G-CSE — leaves every class view", () => A.removeFromGroup("G-CSE", "c5"),
    [V.fa("T2", "CSE-A"), V.adminPerf("O", "CSE-A"), V.cls(K.a201), V.cls(K.a205)]);

  S("Z. Final sweep");
  await step("Z01", "all", "Every subject view, FA card, admin and personal", null, [
    V.ov("T2"), V.ov("T4"), V.ov("T1", "personal"), V.ov("X", "personal"),
    V.cls(K.a201), V.cls(K.a205), V.cls(K.e101), V.cls(K.pers),
    V.stream(K.a201), V.stream(K.a205), V.stream(K.e101), V.stream(K.pers),
    V.live("T1"), V.live("T2"), V.live("T1", "personal"),
    V.fa("T2", "CSE-A"), V.fa("T4", "ECE-A"), V.adminPerf("O", "CSE-A"), V.adminPerf("O", "ECE-A"), V.adminPerf("T5", "CSE-A"),
    V.adminTeacher("T2"), V.adminStudent("c1"),
  ]);
}

/* ======================= report ======================= */

function writeReport() {
  const n = (s) => results.filter((r) => r.status === s).length;
  const checks = results.flatMap((r) => r.checks);
  const failing = results.filter((r) => r.status !== "pass");
  const byRule = {};
  failing.forEach((r) => r.checks.filter((c) => !c.ok).forEach((c) => (byRule[r.rule] ||= new Set()).add(c.label.replace(/ (CSE|ECE)-A.*| \(.*\)$/, ""))));
  const md = [
    `# Viva + Stream data-flow results`, "", `Run: ${new Date().toISOString()} · API: ${BASE}`, "",
    `**${n("pass")} pass · ${n("fail")} fail · ${n("error")} error** — ${checks.filter((c) => c.ok).length}/${checks.length} checks`, "",
    `Database: ${TEST_DB} (test only)`, "", "## Rules", "",
    "| Rule | Meaning |", "| --- | --- |",
    "| R1 | Personal is personal — Personal workspace shows only Personal data |",
    "| R2 | Institutional is institutional — never Personal data, never another teacher's |",
    "| R3 | Teacher app = assigned subjects — overview, classroom, stream, live, vivas, calendar per subject |",
    "| R4 | FA/HOD are admin-panel roles; teacher app = own subjects. Admin FA class view counts only institution vivas |",
    "| R5 | Department = its classes (HOD gets 404 on other departments) |",
    "| R6 | Admin counts institution vivas only |",
    "| R7 | Switching workspace never serves the other workspace's cached dashboard |",
    "| R8 | Results follow the subject and the roster |", "",
    "## World", "",
    "- CSE-A (G-CSE: c1..c6): CS201 → T1, CS207 → T1, CS205 → T2 · FA = T2",
    "- ECE-A (G-ECE: e1..e4): EC101 → T3 · FA = T4 (advises only)",
    "- T5 = CSE HOD · T1 has a Personal class (c1, c2, p1) · X = outside teacher (Personal), gave c3 a viva", "",
    ...(failing.length ? ["## What broke, by rule", "", ...Object.entries(byRule).sort().map(([r, s]) => `- **${r}**: ${[...s].join(", ")}`), ""] : []),
    "## Every case", "",
    "| Case | Rule | What happened | Result | Failed views (got vs want) |", "| --- | --- | --- | --- | --- |",
    ...results.map((r) => `| ${r.id} | ${r.rule} | ${r.title} | ${r.status === "pass" ? "✅ pass" : r.status === "fail" ? "❌ fail" : "⚠️ error"} | ${[r.error, ...r.checks.filter((c) => !c.ok).map((c) => `**${c.label}** — ${c.detail}`)].filter(Boolean).join("<br>").replace(/\|/g, "/")} |`),
  ].join("\n");
  fs.writeFileSync(path.join(HERE, "vivaStreamResults.md"), md);
  fs.writeFileSync(path.join(HERE, "vivaStreamResults.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 2));
  console.log(`\n${n("pass")} passed, ${n("fail")} failed, ${n("error")} errors (of ${results.length} cases, ${checks.filter((c) => c.ok).length}/${checks.length} checks)`);
  console.log(`Report: scripts/vivaStreamResults.md`);
  return n("pass") === results.length;
}

/* ======================= main ======================= */

async function main() {
  // Suggested by Claude: hard guards so this can only ever run against a test database
  if (!fs.existsSync(path.join(HERE, "..", ".env.test"))) throw new Error("Backend/.env.test not found — copy .env.test.example to .env.test first");
  if (!/test/i.test(TEST_DB)) throw new Error(`TEST_DB_NAME must contain "test" (got "${TEST_DB}") — refusing to touch a real database`);
  const uri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  if (!uri || !process.env.JWT_SECRET) throw new Error("Set TEST_MONGODB_URI (or MONGODB_URI) and JWT_SECRET (run from Backend/)");
  delete process.env.REDIS; delete process.env.REDIS_URL; // in-memory cache/rate limit, nothing shared with dev

  await mongoose.connect(uri, { dbName: TEST_DB });
  if (mongoose.connection.db.databaseName !== TEST_DB) throw new Error(`Connected to "${mongoose.connection.db.databaseName}", expected "${TEST_DB}" — stopping`);

  // Own API instance on the test DB (same routes as the real server)
  const { default: express } = await import("express");
  const { default: apiRoutes } = await import("../Route/Route.js");
  const app = express();
  app.use(express.json());
  app.use("/api", apiRoutes);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${server.address().port}/api`;
  console.log(`Synexis viva + stream data-flow tests → test DB "${TEST_DB}" (API ${BASE})`);

  try {
    await seed();
    await cases();
  } finally {
    if (KEEP) console.log(`\nKept QA institution "Synexis QA ${C.tag}" (${C.iid}) in "${TEST_DB}".`);
    else await cleanup().catch((e) => console.log("cleanup failed:", e.message));
    await new Promise((r) => server.close(r));
  }
  const allPass = writeReport();
  await mongoose.disconnect();
  process.exit(allPass ? 0 : 1);
}

main().catch(async (e) => { console.error("Test run failed:", e.message); await cleanup().catch(() => {}); process.exit(2); });
