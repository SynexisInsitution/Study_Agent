/**
 * Suggested by Claude: Synexis — EVERY GET API, A to Z, on the TEST database only.
 *
 *   cd Backend && npm run test:api                 # same as: node scripts/apiAllTests.mjs
 *   node scripts/apiAllTests.mjs --keep            # keep the QA data afterwards
 *
 * Uses scripts/testDb.mjs: settings from Backend/.env.test, own API instance on TEST_DB_NAME,
 * refuses to run unless the DB name contains "test". Never calls the dev server.
 *
 * For every read API the script checks two things:
 *   1. ACCESS — the right person gets in ("ok" = 2xx), the wrong person is refused ("deny" = 401/403/404).
 *   2. LEAK SCAN — every test item has a unique name (D-CS201, V-T1P, HW-CS205, ANN-T1P, CHAT-c1-P, …).
 *      Each probe lists the names that viewer must NEVER see; if any appears anywhere in the JSON
 *      response, the probe fails. This catches Personal ↔ institution leaks, subject mixing,
 *      cross-teacher, cross-student and out-of-department leaks without guessing response shapes.
 * At the end it reads every route registered in the backend and lists which were called.
 *
 * World:  CSE-A (c1..c6): CS201→T1, CS207→T1, CS205→T2, FA=T2 · ECE-A (e1..e4): EC101→T3, FA=T4 · T5=CSE HOD
 *         T1 Personal class (c1, c2, p1 — p1 is NOT in the institution) · X = outside teacher, Personal viva for c3
 * Output: console + scripts/apiAllResults.md (+ .json)
 */
import { startTestApi, TEST_DB } from "./testDb.mjs";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import PermissionSection from "../models/permissionSection.js";
import SectionGrant from "../models/sectionGrant.js";
import Topic from "../models/topic.js";
import ChatSession from "../models/chatSession.js";
import Announcement from "../models/announcement.js";
import ClassEvent from "../models/classEvent.js";
import StreamComment from "../models/streamComment.js";
import Notification from "../models/notification.js";
import { Homework } from "../models/homework.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, AdminMessage, InstitutionStudent,
  JoinRequest, BatchAnnouncement, TeacherCode, AdminAiChat, instOwner,
} from "../models/adminConfig.js";

const KEEP = process.argv.includes("--keep");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 864e5;
let BASE = "";

/* ======================= users ======================= */

const TEACHERS = ["T1", "T2", "T3", "T4", "T5"];
const CSE = ["c1", "c2", "c3", "c4", "c5", "c6"], ECE = ["e1", "e2", "e3", "e4"];
const C = { users: {}, tok: {}, calls: [] };
const uid = (k) => String(C.users[k]._id);
const mail = (k) => C.users[k].email;

async function seedUsers() {
  C.tag = "api" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const mk = (k, role) => User.create({ googleId: `qa-${C.tag}-${k}`, name: `QA ${k}`, email: `${k.toLowerCase()}.${C.tag}@synexis.test`, role });
  C.users.O = await mk("O", "institution_admin");
  for (const k of [...TEACHERS, "X"]) C.users[k] = await mk(k, "teacher");
  for (const k of [...CSE, ...ECE, "p1"]) C.users[k] = await mk(k, "student");
  C.instName = `Synexis QA ${C.tag}`;
  const inst = await Institution.create({
    name: C.instName, ownerId: uid("O"), admins: [uid("O")],
    teachers: TEACHERS.map((k) => ({ userId: uid(k), name: C.users[k].name, email: mail(k), departmentId: null })),
  });
  C.iid = String(inst._id);
  await User.updateMany({ _id: { $in: ["O", ...TEACHERS].map((k) => C.users[k]._id) } }, { institutionId: inst._id });
  for (const k in C.users) C.tok[k] = jwt.sign({ userId: C.users[k]._id, email: mail(k), role: C.users[k].role }, process.env.JWT_SECRET, { expiresIn: "3h" });
}

/* ======================= HTTP ======================= */

// ws: "inst" | "personal" | "all"; internal: call /api/internal with or without the MCP secret
async function api(who, method, url, body, { ws, internal = false, secret = false } = {}) {
  const isStudent = C.users[who]?.role === "student";
  const w = ws || (isStudent ? "all" : "inst");
  const base = internal ? BASE.replace(/\/api$/, "/api/internal") : BASE;
  if (method !== "GET") C.calls.push(`${method} ${(internal ? "/api/internal" : "/api") + url.split("?")[0]}`);
  for (let i = 0; i < 6; i++) {
    const r = await fetch(base + url, {
      method,
      headers: {
        ...(who ? { Authorization: `Bearer ${C.tok[who]}` } : {}), "Content-Type": "application/json", "Cache-Control": "no-cache",
        "X-Workspace": w === "inst" ? C.iid : w, "X-Institution-Id": C.iid,
        ...(secret ? { "X-MCP-Secret": process.env.MCP_SECRET || "mcp-internal-secret" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 429) { await sleep(1000 * (Number(r.headers.get("retry-after")) || 5)); continue; }
    let j = null; try { j = await r.json(); } catch { /* empty */ }
    return { status: r.status, body: j };
  }
  return { status: 429, body: null };
}
const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} → HTTP ${r.status} ${r.body?.message || r.body?.error || ""}`); return r; };

/* ======================= the world ======================= */

const W = { depts: {}, groups: {}, classes: {}, rooms: {}, proom: null, docs: {}, secs: {}, topics: {}, vivas: {}, hw: {}, sess: {}, chats: {}, subjects: {}, channel: null };
const roomKey = (ck, code) => `${ck}·${code}`;

async function build() {
  // admin structure
  for (const dk of ["CSE", "ECE"]) W.depts[dk] = String(ok(await api("O", "POST", "/admin/departments", { name: dk, code: dk }), `dept ${dk}`).body.department._id);
  ok(await api("O", "PATCH", `/admin/departments/${W.depts.CSE}`, { hodId: uid("T5") }), "HOD");
  const group = async (gk, dk, keys) => (W.groups[gk] = String(ok(await api("O", "POST", "/admin/groups", { name: gk, departmentId: W.depts[dk], members: keys.map((k) => ({ name: C.users[k].name, email: mail(k) })) }), gk).body.group._id));
  await group("G-CSE", "CSE", CSE); await group("G-ECE", "ECE", ECE);
  const cls = async (ck, dk, gk) => (W.classes[ck] = String(ok(await api("O", "POST", "/admin/batches", { name: ck, departmentId: W.depts[dk], groupIds: [W.groups[gk]] }), ck).body.batch._id));
  await cls("CSE-A", "CSE", "G-CSE"); await cls("ECE-A", "ECE", "G-ECE");
  const subjects = async (ck, map) => ok(await api("O", "PATCH", `/admin/batches/${W.classes[ck]}`, { subjects: Object.entries(map).map(([code, t]) => ({ subject: code, subjectCode: code, teacherId: uid(t) })) }), `subjects ${ck}`);
  await subjects("CSE-A", { CS201: "T1", CS207: "T1", CS205: "T2" }); await subjects("ECE-A", { EC101: "T3" });
  ok(await api("O", "PATCH", `/admin/batches/${W.classes["CSE-A"]}`, { advisorId: uid("T2") }), "FA CSE-A");
  ok(await api("O", "PATCH", `/admin/batches/${W.classes["ECE-A"]}`, { advisorId: uid("T4") }), "FA ECE-A");
  for (const ck of ["CSE-A", "ECE-A"]) ((await api("O", "GET", `/admin/batches/${W.classes[ck]}`)).body?.batch?.subjects || []).forEach((s) => (W.subjects[roomKey(ck, s.subjectCode)] = String(s._id)));
  for (const t of TEACHERS) ((await api(t, "GET", "/teacher/batches")).body?.batches || []).forEach((b) => (b.teaching || []).filter((x) => x.subjectId).forEach((x) => (W.rooms[roomKey(b.name, x.subjectCode)] = { id: x.classroomId, owner: t })));
  for (const k of ["CSE-A·CS201", "CSE-A·CS207", "CSE-A·CS205", "ECE-A·EC101"]) if (!W.rooms[k]) throw new Error(`classroom ${k} was not created`);

  // T1's Personal class (p1 is only here)
  const pr = await StudentGroup.create({ ownerId: uid("T1"), name: "T1 Personal", kind: "classroom", workspaceId: null, members: ["c1", "c2", "p1"].map((k) => ({ name: C.users[k].name, email: mail(k), joinedAt: new Date() })) });
  W.proom = { id: String(pr._id), owner: "T1" };

  // docs + one parsed section + one topic each; assigned through the real API (creates grants + notifications)
  const doc = async (dk, t, ws, roomId) => {
    const f = await UserFile.create({ userId: uid(t), fileName: dk, s3Key: `qa/${C.tag}/${dk}.pdf`, fileSize: 1, workspaceId: ws === "inst" ? C.iid : null, assignedTo: [] });
    const s = await PermissionSection.create({ fileId: String(f._id), userId: uid(t), title: `SEC-${dk}`, pageStart: 1, pageEnd: 2, parseStatus: "parsed" });
    const tp = await Topic.create({ fileId: String(f._id), userId: uid(t), sectionId: s._id, level: 0, title: `TOPIC-${dk}`, summary: "", content: "QA" });
    W.docs[dk] = String(f._id); W.secs[dk] = String(s._id); W.topics[dk] = String(tp._id);
    if (roomId) ok(await api(t, "PUT", `/teacher/docs/${f._id}/classes/${roomId}`, { sections: [{ sectionId: String(s._id), mode: "full" }] }, { ws: ws === "inst" ? "inst" : "personal" }), `assign ${dk}`);
  };
  await doc("D-CS201", "T1", "inst", W.rooms["CSE-A·CS201"].id);
  await doc("D-CS207", "T1", "inst", W.rooms["CSE-A·CS207"].id);
  await doc("D-CS205", "T2", "inst", W.rooms["CSE-A·CS205"].id);
  await doc("D-EC101", "T3", "inst", W.rooms["ECE-A·EC101"].id);
  await doc("P-T1", "T1", "p", W.proom.id);
  await doc("P-X", "X", "p", null);
  await UserFile.updateOne({ _id: W.docs["P-X"] }, { assignedTo: [mail("c3")] });

  // vivas + homework (DB — the same rows the create APIs write)
  const viva = async (vk, dk, owner, ws, roomId, keys) => (W.vivas[vk] = String((await VivaAssignment.create({
    ownerId: uid(owner), fileId: W.docs[dk], title: vk, count: 3, workspaceId: ws === "inst" ? C.iid : null,
    groupIds: roomId ? [roomId] : [], studentEmails: keys.map(mail), dueAt: new Date(Date.now() + 5 * DAY),
  }))._id));
  await viva("V-CS201", "D-CS201", "T1", "inst", W.rooms["CSE-A·CS201"].id, CSE);
  await viva("V-CS207", "D-CS207", "T1", "inst", W.rooms["CSE-A·CS207"].id, CSE);
  await viva("V-CS205", "D-CS205", "T2", "inst", W.rooms["CSE-A·CS205"].id, CSE);
  await viva("V-EC101", "D-EC101", "T3", "inst", W.rooms["ECE-A·EC101"].id, ECE);
  await viva("V-T1P", "P-T1", "T1", "p", W.proom.id, ["c1", "c2", "p1"]);
  await viva("V-X", "P-X", "X", "p", null, ["c3"]);
  const hw = async (hk, owner, ws, roomId, keys) => (W.hw[hk] = String((await Homework.create({
    ownerId: uid(owner), title: hk, questions: [{ text: "QA question" }], maxMarks: 10, workspaceId: ws === "inst" ? C.iid : null,
    groupIds: [roomId], studentEmails: keys.map(mail), dueAt: new Date(Date.now() + 6 * DAY),
  }))._id));
  await hw("HW-CS201", "T1", "inst", W.rooms["CSE-A·CS201"].id, CSE);
  await hw("HW-CS205", "T2", "inst", W.rooms["CSE-A·CS205"].id, CSE);
  await hw("HW-EC101", "T3", "inst", W.rooms["ECE-A·EC101"].id, ECE);
  await hw("HW-T1P", "T1", "p", W.proom.id, ["c1", "c2", "p1"]);

  // viva attempts: completed + live
  const sess = async (key, st, vk, pct) => (W.sess[key] = String((await EvaluationSession.create({
    userId: uid(st), userEmail: mail(st), fileId: (await VivaAssignment.findById(W.vivas[vk]).setOptions({ allWorkspaces: true }).lean()).fileId, assignmentId: W.vivas[vk],
    status: pct == null ? "in_progress" : "completed", totalScore: pct ?? 0, maxScore: pct == null ? 0 : 100,
    completedAt: pct == null ? null : new Date(Date.now() - DAY), currentIndex: pct == null ? 1 : 0,
    questions: [{ topicTitle: "QA concept", parentTopic: "QA heading", question: "QA question?", score: pct == null ? 5 : pct / 10, answeredAt: new Date() }],
  }))._id));
  await sess("c1_201", "c1", "V-CS201", 80); await sess("c1_207", "c1", "V-CS207", 90); await sess("c2_205", "c2", "V-CS205", 70);
  await sess("e1_101", "e1", "V-EC101", 85); await sess("c1_t1p", "c1", "V-T1P", 100); await sess("c3_x", "c3", "V-X", 75);
  await sess("live_c4", "c4", "V-CS201", null); await sess("live_c2p", "c2", "V-T1P", null);

  // stream (real API)
  const announce = async (t, roomId, text, ws = "inst") => String(ok(await api(t, "POST", `/teacher/classrooms/${roomId}/announcements`, { text }, { ws }), text).body.announcement._id);
  W.ann201 = await announce("T1", W.rooms["CSE-A·CS201"].id, "ANN-CS201");
  await announce("T2", W.rooms["CSE-A·CS205"].id, "ANN-CS205");
  await announce("T1", W.proom.id, "ANN-T1P", "personal");
  ok(await api("T1", "POST", `/teacher/classrooms/${W.rooms["CSE-A·CS207"].id}/events`, { title: "EV-CS207", startAt: new Date(Date.now() + 3 * DAY).toISOString() }), "event");
  ok(await api("c1", "POST", `/student/classrooms/${W.rooms["CSE-A·CS201"].id}/comments`, { kind: "announcement", itemId: W.ann201, text: "QA comment" }), "comment");
  ok(await api("O", "POST", `/admin/batches/${W.classes["CSE-A"]}/announcements`, { text: "BANN-CSE-A" }), "batch announcement");

  // chats (DB) + admin staff channel (API)
  for (const [key, dk] of [["CHAT-c1-CS201", "D-CS201"], ["CHAT-c1-P", "P-T1"]]) {
    W.chats[key] = `qa-${C.tag}-${key}`;
    await ChatSession.create({ chatId: W.chats[key], userId: uid("c1"), fileId: W.docs[dk], title: key });
  }
  W.channel = String(ok(await api("O", "POST", "/admin/channels", { name: "QA staff" }), "channel").body.channel._id);
  ok(await api("O", "POST", `/admin/channels/${W.channel}/messages`, { text: "MSG-staff" }), "message");
}

/* ======================= leak markers ======================= */
// A marker is a unique string that only certain viewers may see. TOPIC-/SEC- names contain the doc name, so a doc name covers them.

let M, NO;
function markers() {
  const em = (ks) => ks.map(mail);
  M = {
    cs201: ["D-CS201", "V-CS201", "HW-CS201", "ANN-CS201", "CHAT-c1-CS201"],
    cs207: ["D-CS207", "V-CS207", "EV-CS207"],
    t1p: ["P-T1", "V-T1P", "HW-T1P", "ANN-T1P", "T1 Personal", "CHAT-c1-P", mail("p1")],
    t2: ["D-CS205", "V-CS205", "HW-CS205", "ANN-CS205"],
    t3: ["D-EC101", "V-EC101", "HW-EC101"],
    x: ["P-X", "V-X", mail("X")],
    cseStud: em(CSE), eceStud: em(ECE),
  };
  const t1inst = [...M.cs201, ...M.cs207];
  // NO[viewer] = names that viewer must never see
  NO = {
    T1i: [...M.t1p, ...M.t2, ...M.t3, ...M.x],                          // T1, institution workspace
    T1p: [...t1inst, ...M.t2, ...M.t3, ...M.x, "BANN-CSE-A"],           // T1, Personal workspace
    T1i201: [...M.t1p, ...M.t2, ...M.t3, ...M.x, ...M.cs207],           // T1 inside the CS201 classroom / doc
    T2i: [...t1inst, ...M.t1p, ...M.t3, ...M.x],
    T3i: [...t1inst, ...M.t1p, ...M.t2, ...M.x],
    T4i: [...t1inst, ...M.t1p, ...M.t2, ...M.t3, ...M.x],               // advises ECE-A, teaches nothing
    Xp: [...t1inst, ...M.t1p, ...M.t2, ...M.t3, "CSE-A", "ECE-A", C.instName],
    FA2: [...M.t1p, ...M.x, ...M.t3, ...M.eceStud],                     // T2's FA class view (whole CSE-A)
    c1: [...M.t3, ...M.x, ...M.eceStud],
    c1in201: [...M.t3, ...M.x, ...M.eceStud, ...M.cs207, ...M.t2, "P-T1", "V-T1P", "HW-T1P", "ANN-T1P"],
    c2: [...M.t3, ...M.x, "CHAT-c1-CS201", "CHAT-c1-P"],
    e1: [...t1inst, ...M.t1p, ...M.t2, ...M.x, ...M.cseStud, "CSE-A", "BANN-CSE-A"],
    p1: [...t1inst, ...M.t2, ...M.t3, ...M.x, "CSE-A", "ECE-A", "BANN-CSE-A", C.instName],
    admin: [...M.t1p, ...M.x],
    admin201: [...M.t1p, ...M.x, ...M.cs207],
    hod: [...M.t1p, ...M.x, ...M.t3, ...M.eceStud, "ECE-A"],
    fa4: [...M.t1p, ...M.x, ...t1inst, ...M.t2, ...M.cseStud, "CSE-A"],
  };
}

/* ======================= probes ======================= */

const results = [];
let area = "";
async function probe(id, who, ws, url, expect, forbid = [], { internal = false, secret = false, note = "" } = {}) {
  const r = await api(who, "GET", url, undefined, { ws, internal, secret });
  const text = JSON.stringify(r.body ?? "");
  const leaks = [...new Set(forbid.filter((m) => m && text.includes(m)))];
  const statusOk = expect === "ok" ? r.status >= 200 && r.status < 300
    : expect === "deny" ? [401, 403, 404].includes(r.status)
      : r.status < 500;
  const pass = statusOk && !leaks.length;
  const shown = (internal ? "/api/internal" : "/api") + url;
  results.push({ id, area, who: who || "anon", ws: ws || (C.users[who]?.role === "student" ? "all" : "inst"), url: shown, path: shown.split("?")[0], expect, status: r.status, leaks, pass, note,
    message: !statusOk ? (r.body?.message || r.body?.error || "") : "" });
  console.log(`${pass ? "PASS" : "FAIL"} ${id.padEnd(5)} ${(who || "anon").padEnd(3)} ${String(ws || "").padEnd(8)} ${shown.slice(0, 90).padEnd(90)} want ${expect.padEnd(4)} got ${r.status}${leaks.length ? `  LEAK: ${leaks.join(", ")}` : ""}`);
}
const A = (name) => { area = name; console.log(`\n── ${name} ──`); };

async function probes() {
  const D = W.docs, R = W.rooms, V = W.vivas, S = W.sess, cA = W.classes["CSE-A"], eA = W.classes["ECE-A"];
  const r201 = R["CSE-A·CS201"].id;

  A("1. Teacher home + lists (Personal vs institution)");
  for (const [id, url] of [["T01", "/teacher/overview"], ["T02", "/teacher/assignments"], ["T03", "/teacher/calendar"], ["T04", "/teacher/live-vivas"],
    ["T05", "/teacher/students?all=1"], ["T06", "/teacher/docs"], ["T07", "/teacher/recent-work"], ["T08", "/teacher/usage"], ["T09", "/teacher/invites"],
    ["T10", "/homework"], ["T11", "/groups"], ["T12", "/teacher/topics/detail?name=QA%20concept"], ["T13", "/suggestions"], ["T14", "/files"]]) {
    await probe(`${id}a`, "T1", "inst", url, "ok", NO.T1i);
    await probe(`${id}b`, "T1", "personal", url, "ok", NO.T1p);
  }
  await probe("T15", "T2", "inst", "/teacher/overview", "ok", NO.T2i);
  await probe("T16", "T3", "inst", "/teacher/overview", "ok", NO.T3i);
  await probe("T17", "T4", "inst", "/teacher/overview", "ok", NO.T4i, { note: "advise-only teacher: empty" });
  await probe("T18", "X", "personal", "/teacher/overview", "ok", NO.Xp);
  await probe("T19", "T2", "inst", "/teacher/students?all=1", "ok", NO.T2i);
  await probe("T20", "T2", "inst", "/teacher/live-vivas", "ok", NO.T2i);

  A("2. Teacher: one subject, one doc, one student");
  await probe("T21", "T1", "inst", `/teacher/classrooms/${r201}/overview`, "ok", NO.T1i201);
  await probe("T22", "T1", "inst", `/teacher/classrooms/${r201}/stream`, "ok", NO.T1i201);
  await probe("T23", "T2", "inst", `/teacher/classrooms/${r201}/overview`, "deny");
  await probe("T24", "T2", "inst", `/teacher/classrooms/${r201}/stream`, "deny");
  await probe("T25", "T1", "personal", `/teacher/classrooms/${W.proom.id}/overview`, "ok", NO.T1p);
  await probe("T26", "T1", "personal", `/teacher/classrooms/${W.proom.id}/stream`, "ok", NO.T1p);
  await probe("T27", "T1", "inst", `/groups/${r201}`, "ok", NO.T1i201);
  await probe("T28", "T2", "inst", `/groups/${r201}`, "deny");
  await probe("T29", "T1", "inst", `/groups/${W.groups["G-CSE"]}/links`, "any", NO.T1i);
  for (const [id, sfx] of [["T30", ""], ["T31", "/access"], ["T32", "/sections"], ["T33", `/sections/${W.secs["D-CS201"]}`]]) {
    await probe(`${id}a`, "T1", "inst", `/teacher/docs/${D["D-CS201"]}${sfx}`, "ok", NO.T1i201);
    await probe(`${id}b`, "T1", "personal", `/teacher/docs/${D["D-CS201"]}${sfx}`, "deny", [], { note: "institution doc from Personal" });
    await probe(`${id}c`, "T2", "inst", `/teacher/docs/${D["D-CS201"]}${sfx}`, "deny");
  }
  await probe("T34", "T1", "personal", `/teacher/docs/${D["P-T1"]}`, "ok", NO.T1p);
  await probe("T35", "T1", "inst", `/teacher/docs/${D["P-T1"]}`, "deny", [], { note: "Personal doc from institution" });
  await probe("T36", "T1", "inst", `/teacher/students/${encodeURIComponent(mail("c1"))}`, "ok", NO.T1i);
  await probe("T37", "T1", "personal", `/teacher/students/${encodeURIComponent(mail("c1"))}`, "ok", NO.T1p);
  await probe("T38", "T2", "inst", `/teacher/students/${encodeURIComponent(mail("c1"))}`, "ok", NO.T2i);
  await probe("T39", "T3", "inst", `/teacher/students/${encodeURIComponent(mail("c1"))}`, "any", NO.T3i, { note: "not T3's student" });
  await probe("T40", "T1", "inst", `/homework/${W.hw["HW-CS201"]}`, "ok", NO.T1i201);
  await probe("T41", "T2", "inst", `/homework/${W.hw["HW-CS201"]}`, "deny");
  await probe("T42", "T1", "personal", `/homework/${W.hw["HW-CS201"]}`, "deny");
  await probe("T43", "T1", "personal", `/homework/${W.hw["HW-T1P"]}`, "ok", NO.T1p);
  await probe("T44", "T1", "inst", `/homework/${W.hw["HW-T1P"]}`, "deny");

  A("3. Teacher: classes, FA card, colleagues, codes, policy");
  await probe("T45", "T1", "inst", "/teacher/batches", "ok", NO.T1i);
  await probe("T46", "T1", "personal", "/teacher/batches", "ok", NO.T1p);
  await probe("T47", "T2", "inst", `/teacher/batches/${cA}`, "ok", NO.FA2, { note: "FA card: whole class" });
  await probe("T48", "T1", "inst", `/teacher/batches/${cA}`, "deny", [], { note: "not the FA" });
  await probe("T49", "T4", "inst", `/teacher/batches/${cA}`, "deny");
  await probe("T50", "T2", "inst", `/teacher/batches/${cA}/students/${encodeURIComponent(mail("c1"))}`, "ok", NO.FA2);
  await probe("T51", "T1", "inst", `/teacher/batches/${cA}/students/${encodeURIComponent(mail("c1"))}`, "deny");
  await probe("T52", "T2", "inst", `/teacher/batches/${cA}/students/${encodeURIComponent(mail("e1"))}`, "deny");
  await probe("T53", "T1", "inst", `/teacher/teachers/${uid("T2")}/profile`, "ok", NO.T1i);
  await probe("T54", "T1", "personal", `/teacher/teachers/${uid("T2")}/profile`, "deny");
  await probe("T55", "X", "personal", `/teacher/teachers/${uid("T2")}/profile`, "deny");
  await probe("T56", "T1", "inst", "/teacher/policy", "ok", NO.T1i);
  await probe("T57", "T1", "personal", "/teacher/policy", "ok", NO.T1p);
  await probe("T58", "T1", "personal", "/teacher/join-code", "ok", NO.T1p);
  await probe("T59", "T1", "personal", "/teacher/join-requests", "ok", NO.T1p);
  await probe("T60", "T1", "inst", "/teacher/join-requests", "deny", [], { note: "Personal-only page" });
  await probe("T61", "T1", "personal", `/teacher/groups/${W.proom.id}/join-code`, "deny", NO.T1p, { note: "join codes are for student groups, not classrooms" });
  await probe("T62", "T2", "inst", `/teacher/groups/${W.proom.id}/join-code`, "deny");

  A("4. Viva results, live view, attempts");
  await probe("V01", "T1", "inst", `/evaluation/assignments/${V["V-CS201"]}/results`, "ok", NO.T1i201);
  await probe("V02", "T1", "personal", `/evaluation/assignments/${V["V-CS201"]}/results`, "deny");
  await probe("V03", "T2", "inst", `/evaluation/assignments/${V["V-CS201"]}/results`, "deny");
  await probe("V04", "T1", "personal", `/evaluation/assignments/${V["V-T1P"]}/results`, "ok", NO.T1p);
  await probe("V05", "T1", "inst", `/evaluation/assignments/${V["V-T1P"]}/results`, "deny");
  await probe("V06", "T1", "inst", `/evaluation/assignments/${V["V-CS201"]}/live/${S.live_c4}`, "ok", NO.T1i201);
  await probe("V07", "T2", "inst", `/evaluation/assignments/${V["V-CS201"]}/live/${S.live_c4}`, "deny");
  await probe("V08", "T1", "inst", `/evaluation/assignments/${V["V-T1P"]}/live/${S.live_c2p}`, "deny");
  await probe("V09", "T1", "inst", `/teacher/vivas/${S.c1_201}`, "ok", NO.T1i201);
  await probe("V10", "T1", "personal", `/teacher/vivas/${S.c1_201}`, "deny");
  await probe("V11", "T2", "inst", `/teacher/vivas/${S.c1_201}`, "deny");
  await probe("V12", "T1", "personal", `/teacher/vivas/${S.c1_t1p}`, "ok", NO.T1p);
  await probe("V13", "T1", "inst", `/teacher/vivas/${S.c1_t1p}`, "deny");
  await probe("V14", "T1", "inst", `/evaluation/assignments?fileId=${D["D-CS201"]}`, "ok", NO.T1i201);
  await probe("V15", "c1", "all", `/evaluation/assignments?fileId=${D["D-CS201"]}`, "ok", NO.c1);
  await probe("V16", "e1", "all", `/evaluation/assignments?fileId=${D["D-CS201"]}`, "any", ["V-CS201"], { note: "not e1's doc" });
  await probe("V17", "c1", "all", "/evaluation", "ok", NO.c1);
  await probe("V18", "c1", "all", `/evaluation/${S.c1_201}`, "ok", NO.c1);
  await probe("V19", "c2", "all", `/evaluation/${S.c1_201}`, "deny", [], { note: "another student's attempt" });
  await probe("V20", "T1", "inst", `/evaluation/${S.c1_201}`, "deny");
  await probe("V21", "c1", "all", `/student/vivas/${S.c1_201}`, "ok", NO.c1);
  await probe("V22", "c2", "all", `/student/vivas/${S.c1_201}`, "deny");

  A("5. Student pages");
  for (const [id, url] of [["S01", "/student/overview"], ["S02", "/student/docs"], ["S03", "/student/calendar"], ["S04", "/student/classrooms"],
    ["S05", "/student/results"], ["S06", "/student/homework"], ["S07", "/student/institution-announcements"], ["S08", "/student/workspaces"], ["S09", "/notifications"]]) {
    await probe(`${id}a`, "c1", "all", url, "ok", NO.c1);
    await probe(`${id}b`, "e1", "all", url, "ok", NO.e1);
    await probe(`${id}c`, "p1", "all", url, "ok", NO.p1, { note: "p1 is only in T1's Personal class" });
  }
  await probe("S10", "c1", "all", `/student/classrooms/${r201}/overview`, "ok", NO.c1in201);
  await probe("S11", "e1", "all", `/student/classrooms/${r201}/overview`, "deny");
  await probe("S12", "c1", "all", `/student/docs/${D["D-CS201"]}/sections/${W.secs["D-CS201"]}`, "ok", NO.c1in201);
  await probe("S13", "e1", "all", `/student/docs/${D["D-CS201"]}/sections/${W.secs["D-CS201"]}`, "deny");

  A("6. Files, access, topics, records");
  await probe("F01", "T1", "inst", `/files/${D["D-CS201"]}`, "ok", NO.T1i201);
  await probe("F02", "c1", "all", `/files/${D["D-CS201"]}`, "ok", NO.c1in201);
  await probe("F03", "e1", "all", `/files/${D["D-CS201"]}`, "deny");
  await probe("F04", "T2", "inst", `/files/${D["D-CS201"]}`, "deny");
  await probe("F05", "c1", "all", "/files", "ok", NO.c1);
  await probe("F06", "e1", "all", "/files", "ok", NO.e1);
  await probe("F07", "T1", "inst", `/access/${D["D-CS201"]}/overview`, "ok", NO.T1i201);
  await probe("F08", "c1", "all", `/access/${D["D-CS201"]}/overview`, "ok", NO.c1in201);
  await probe("F09", "e1", "all", `/access/${D["D-CS201"]}/overview`, "deny", ["D-CS201"], { note: "not e1's doc: must not reveal it" });
  await probe("F10", "c1", "all", `/access/${D["D-CS201"]}/my-scope`, "ok", NO.c1in201);
  await probe("F11", "e1", "all", `/access/${D["D-CS201"]}/my-scope`, "any", ["D-CS201"]);
  await probe("F12", "T1", "inst", `/access/${D["D-CS201"]}/grants`, "ok", NO.T1i201);
  await probe("F13", "c1", "all", `/access/${D["D-CS201"]}/grants`, "deny");
  await probe("F14", "T1", "inst", `/topics/${D["D-CS201"]}`, "ok", NO.T1i201);
  await probe("F15", "e1", "all", `/topics/${D["D-CS201"]}`, "any", ["D-CS201"]);
  await probe("F16", "T1", "inst", `/topics/progress/${D["D-CS201"]}`, "any", NO.T1i201);
  await probe("F17", "T1", "inst", `/topics/topic/${W.topics["D-CS201"]}`, "ok", NO.T1i201);
  await probe("F18", "T2", "inst", `/topics/topic/${W.topics["D-CS201"]}`, "deny");
  await probe("F19", "c1", "all", "/records", "ok", NO.c1);
  await probe("F20", "c1", "all", `/records/${D["D-CS201"]}`, "any", NO.c1in201);
  await probe("F21", "e1", "all", `/records/${D["D-CS201"]}`, "deny", ["D-CS201"], { note: "not e1's doc" });

  A("7. Chats, notifications, account");
  await probe("C01", "c1", "all", "/chats", "ok", NO.c1);
  await probe("C02", "c2", "all", "/chats", "ok", NO.c2);
  await probe("C03", "c1", "all", `/chats/file/${D["D-CS201"]}`, "ok", NO.c1);
  await probe("C04", "c2", "all", `/chats/file/${D["D-CS201"]}`, "any", NO.c2);
  await probe("C05", "c1", "all", `/chats/folder/${new mongoose.Types.ObjectId()}`, "any", NO.c1);
  await probe("C06", "c1", "all", `/chat/${W.chats["CHAT-c1-CS201"]}/title`, "ok", NO.c1);
  await probe("C07", "c2", "all", `/chat/${W.chats["CHAT-c1-CS201"]}/title`, "any", NO.c2, { note: "another student's chat" });
  await probe("C08", "c1", "all", `/chat/${W.chats["CHAT-c1-CS201"]}/history`, "any", NO.c1);
  await probe("C09", "c2", "all", `/chat/${W.chats["CHAT-c1-CS201"]}/history`, "any", NO.c2, { note: "another student's chat: only their own messages (empty)" });
  await probe("C10", "T1", "inst", "/me/profile", "ok", NO.T1i);
  await probe("C11", "T1", "personal", "/me/profile", "ok", NO.T1p);
  await probe("C12", "c1", "all", "/me/notification-prefs", "ok", NO.c1);
  await probe("C13", "T1", "inst", "/me/workspaces", "ok", NO.T1i);
  await probe("C14", "X", "personal", "/me/workspaces", "ok", NO.Xp, { note: "X is not in the institution" });
  await probe("C15", "T1", "inst", "/institutions/me", "ok", NO.T1i);
  await probe("C16", "X", "personal", "/institutions/me", "ok", NO.Xp);
  await probe("C17", "X", "personal", "/join/mine", "ok", NO.Xp);
  await probe("C18", null, "inst", `/auth/invite/qa-not-a-real-token`, "any", [], { note: "public, bogus token" });

  A("8. Admin panel — owner");
  for (const [id, url] of [["A01", "/admin/me"], ["A02", "/admin/overview"], ["A03", "/admin/batches"], ["A04", `/admin/batches/${cA}`],
    ["A05", `/admin/batches/${cA}/performance`], ["A06", `/admin/batches/${cA}/announcements`], ["A07", `/admin/batches/${cA}/assignable-teachers`],
    ["A08", `/admin/batches/${cA}/usage`], ["A09", "/admin/departments"], ["A10", `/admin/departments/${W.depts.CSE}/detail`],
    ["A11", `/admin/departments/${W.depts.CSE}/usage`], ["A12", "/admin/groups"], ["A13", "/admin/students"],
    ["A14", `/admin/students/${encodeURIComponent(mail("c1"))}/detail`], ["A15", "/admin/join-code"], ["A16", "/admin/join-requests"],
    ["A17", "/admin/members"], ["A18", "/admin/roles"], ["A19", "/admin/settings"], ["A20", "/admin/teachers"],
    ["A21", `/admin/teachers/${uid("T1")}/detail`], ["A22", "/admin/usage"], ["A23", "/admin/channels"],
    ["A24", `/admin/channels/${W.channel}/messages`], ["A25", "/admin/ai/chats"]]) await probe(id, "O", "inst", url, "ok", NO.admin);
  await probe("A26", "O", "inst", `/admin/batches/${cA}/courses/${W.subjects["CSE-A·CS201"]}`, "ok", NO.admin201, { note: "one course: no CS207 data" });
  await probe("A27", "O", "inst", `/admin/students/${encodeURIComponent(mail("p1"))}/detail`, "deny", NO.admin, { note: "p1 is only in a Personal class" });
  await probe("A28", "O", "inst", `/admin/teachers/${uid("X")}/detail`, "deny", NO.admin, { note: "X is not in the institution" });
  await probe("A29", "O", "inst", `/admin/ai/chats/${new mongoose.Types.ObjectId()}`, "any", NO.admin);

  A("9. Admin panel — HOD (CSE) and FA (ECE-A)");
  for (const [id, url] of [["H01", "/admin/overview"], ["H02", "/admin/batches"], ["H03", "/admin/students"], ["H04", "/admin/teachers"],
    ["H05", "/admin/departments"], ["H06", "/admin/usage"], ["H07", `/admin/batches/${cA}/performance`]]) await probe(id, "T5", "inst", url, "ok", NO.hod);
  await probe("H08", "T5", "inst", `/admin/batches/${eA}`, "deny");
  await probe("H09", "T5", "inst", `/admin/batches/${eA}/performance`, "deny");
  await probe("H10", "T5", "inst", `/admin/departments/${W.depts.ECE}/detail`, "deny");
  await probe("H11", "T5", "inst", `/admin/students/${encodeURIComponent(mail("e1"))}/detail`, "deny");
  await probe("H12", "T5", "inst", `/admin/teachers/${uid("T3")}/detail`, "deny");
  for (const [id, url] of [["H13", "/admin/overview"], ["H14", "/admin/batches"], ["H15", "/admin/students"], ["H16", `/admin/batches/${eA}/performance`]]) await probe(id, "T4", "inst", url, "ok", NO.fa4);
  await probe("H17", "T4", "inst", `/admin/batches/${cA}`, "deny");
  await probe("H18", "T4", "inst", `/admin/students/${encodeURIComponent(mail("c1"))}/detail`, "deny");
  await probe("H19", "T1", "inst", "/admin/overview", "deny", [], { note: "plain teacher" });
  await probe("H20", "c1", "all", "/admin/overview", "deny");
  await probe("H21", "X", "personal", "/admin/overview", "deny");

  A("10. Internal MCP routes (need X-MCP-Secret)");
  await probe("I01", "T1", "inst", `/folder-context/${D["D-CS201"]}`, "deny", [], { internal: true, note: "no secret" });
  await probe("I02", null, "inst", `/folder-context/${D["D-CS201"]}`, "any", [], { internal: true, secret: true });
  await probe("I03", null, "inst", `/weak-topics/${D["D-CS201"]}`, "any", [], { internal: true, secret: true });
  await probe("I04", null, "inst", `/rag-context`, "any", [], { internal: true, secret: true, note: "no query: no AI call" });
}

/* ======================= coverage: every registered route ======================= */

function listRoutes(router, prefix) {
  const out = [];
  for (const layer of router?.stack || []) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      const methods = Object.keys(layer.route.methods || {}).filter((m) => layer.route.methods[m] && m !== "_all");
      for (const p of paths) for (const m of methods) out.push({ method: m.toUpperCase(), path: prefix + p });
    } else if (layer.handle?.stack) {
      let sub = "";
      if (layer.slash === false || layer.path) for (const cand of ["/auth"]) { try { if (layer.match(`${cand}/x`)) sub = cand; } catch { /* */ } }
      out.push(...listRoutes(layer.handle, prefix + sub));
    }
  }
  return out;
}
const rx = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, (c) => (c === "{" || c === "}" ? "" : `\\${c}`)).replace(/\/\*\w*/g, "/.*").replace(/:\w+/g, "[^/]+") + "$");
const SKIP = [/\/download$/, /\/pdf$/, /\/question\/audio$/];

/* ======================= report ======================= */

function report(routes) {
  const pass = results.filter((r) => r.pass).length;
  const leaks = results.filter((r) => r.leaks.length);
  const access = results.filter((r) => !r.pass && !r.leaks.length);
  const uniq = [...new Map(routes.map((r) => [`${r.method} ${r.path}`, r])).values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  const probed = (r) => results.some((x) => rx(r.path).test(x.path));
  const used = (r) => C.calls.some((c) => { const [m, p] = c.split(" "); return m === r.method && rx(r.path).test(p); });
  const gets = uniq.filter((r) => r.method === "GET"), writes = uniq.filter((r) => r.method !== "GET");
  const getRow = (r) => `| GET | \`${r.path}\` | ${probed(r) ? "✅ probed" : SKIP.some((s) => s.test(r.path)) ? "⏭ skipped (S3 / audio)" : "❌ not probed"} |`;
  const md = [
    "# All-API results", "", `Run: ${new Date().toISOString()} · Database: ${TEST_DB} (test only)`, "",
    `**${pass}/${results.length} probes pass** · ${leaks.length} leak${leaks.length === 1 ? "" : "s"} · ${access.length} access problem${access.length === 1 ? "" : "s"}`,
    `GET APIs called: ${gets.filter(probed).length}/${gets.length} · write APIs used while building the world: ${writes.filter(used).length}/${writes.length}`, "",
    "## How to read this", "",
    "- **want ok** = this person should get in (2xx). **want deny** = must be refused (401/403/404). **want any** = anything but a crash (5xx); only the leak scan decides.",
    "- **LEAK** = a name this viewer must never see was found in the response. Names: D-/P- = docs, V- = vivas, HW- = homework, ANN-/EV- = stream, CHAT- = student chats, BANN- = admin class announcement, p1 = student only in T1's Personal class, X = outside teacher.",
    "- ws: inst = institution workspace, personal = Personal workspace, all = student (sees every class)", "",
    ...(leaks.length ? ["## Leaks", "", "| Probe | Who | ws | API | Found |", "| --- | --- | --- | --- | --- |",
      ...leaks.map((r) => `| ${r.id} | ${r.who} | ${r.ws} | \`${r.url}\` | ${r.leaks.join(", ")} |`), ""] : []),
    ...(access.length ? ["## Access problems", "", "| Probe | Who | ws | API | Want | Got | Message |", "| --- | --- | --- | --- | --- | --- | --- |",
      ...access.map((r) => `| ${r.id} | ${r.who} | ${r.ws} | \`${r.url}\` | ${r.expect} | ${r.status} | ${String(r.message).replace(/\|/g, "/")} |`), ""] : []),
    "## Every probe", "", "| Probe | Area | Who | ws | API | Want | Got | Result | Note |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...results.map((r) => `| ${r.id} | ${r.area.replace(/^\d+\. /, "")} | ${r.who} | ${r.ws} | \`${r.url.replace(/\|/g, "/")}\` | ${r.expect} | ${r.status} | ${r.pass ? "✅" : r.leaks.length ? `❌ leak: ${r.leaks.join(", ")}` : "❌ access"} | ${r.note} |`), "",
    "## Every read API in the backend", "", "| Method | Route | Status |", "| --- | --- | --- |", ...gets.map(getRow), "",
    "## Write APIs (POST / PUT / PATCH / DELETE)", "", "Write APIs are exercised only as far as building the test world needs; this suite checks what each read API shows.", "",
    "| Method | Route | Used in this run |", "| --- | --- | --- |", ...writes.map((r) => `| ${r.method} | \`${r.path}\` | ${used(r) ? "✅" : "—"} |`),
  ].join("\n");
  fs.writeFileSync(path.join(HERE, "apiAllResults.md"), md);
  fs.writeFileSync(path.join(HERE, "apiAllResults.json"), JSON.stringify({ at: new Date().toISOString(), db: TEST_DB, results, notProbed: gets.filter((r) => !probed(r)).map((r) => r.path) }, null, 2));
  console.log(`\n${pass}/${results.length} probes pass · ${leaks.length} leaks · ${access.length} access problems`);
  console.log(`GET APIs called: ${gets.filter(probed).length}/${gets.length}. Not called: ${gets.filter((r) => !probed(r)).map((r) => r.path).join(", ") || "none"}`);
  console.log("Report: scripts/apiAllResults.md");
  return pass === results.length;
}

/* ======================= cleanup ======================= */

async function cleanup() {
  if (!C.iid) return;
  const iid = new mongoose.Types.ObjectId(C.iid);
  const uids = Object.values(C.users).map((u) => String(u._id));
  const emails = Object.values(C.users).map((u) => u.email);
  const fileIds = Object.values(W.docs);
  const channels = (await AdminChannel.find({ institutionId: iid }).select("_id").lean()).map((c) => c._id);
  await AdminMessage.deleteMany({ channelId: { $in: channels } }).catch(() => {});
  for (const M_ of [Batch, Department, InstitutionStudent, AdminMember, AdminRole, InstitutionSettings, JoinRequest, TeacherInvite, BatchAnnouncement, AdminChannel, AdminAiChat]) await M_.deleteMany({ institutionId: iid });
  const rooms = (await StudentGroup.find({ $or: [{ ownerId: instOwner(C.iid) }, { ownerId: { $in: uids } }] }).setOptions({ allWorkspaces: true }).select("_id").lean()).map((r) => String(r._id));
  await StreamComment.deleteMany({ classId: { $in: rooms } });
  await StudentGroup.deleteMany({ _id: { $in: rooms } }).setOptions({ allWorkspaces: true });
  for (const M_ of [UserFile, PermissionSection, Topic]) await M_.deleteMany({ userId: { $in: uids } }).setOptions({ allWorkspaces: true });
  for (const M_ of [VivaAssignment, Homework, Announcement, ClassEvent]) await M_.deleteMany({ ownerId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await ChatSession.deleteMany({ userId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await SectionGrant.deleteMany({ fileId: { $in: fileIds } });
  await ClassDocAssignment.deleteMany({ teacherId: { $in: uids } });
  await EvaluationSession.deleteMany({ userId: { $in: uids } });
  await Notification.deleteMany({ email: { $in: emails } });
  await TeacherCode.deleteMany({ userId: { $in: uids } });
  await JoinRequest.deleteMany({ userId: { $in: uids } });
  await Institution.deleteOne({ _id: iid });
  await User.deleteMany({ _id: { $in: uids } });
}

/* ======================= main ======================= */

async function main() {
  const testApi = await startTestApi();
  BASE = testApi.base;
  console.log(`Synexis all-API tests → test DB "${TEST_DB}" (API ${BASE})`);
  let allPass = false;
  try {
    await seedUsers();
    console.log("Building the test world…");
    await build();
    markers();
    await probes();
    allPass = report([...listRoutes(testApi.routers.api, "/api"), ...listRoutes(testApi.routers.internal, "/api/internal")]);
  } finally {
    if (KEEP) console.log(`\nKept QA institution "${C.instName}" (${C.iid}) in "${TEST_DB}".`);
    else await cleanup().catch((e) => console.log("cleanup failed:", e.message));
    await testApi.close();
    await mongoose.disconnect();
  }
  process.exit(allPass ? 0 : 1);
}

main().catch(async (e) => { console.error("Test run failed:", e.message); await cleanup().catch(() => {}); process.exit(2); });
