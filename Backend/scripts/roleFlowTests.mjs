/**
 * Suggested by Claude: Synexis role-flow tests (30 cases, see the "Synexis Role-Flow Test Cases" doc).
 *
 *   cd Backend && node scripts/roleFlowTests.mjs            # run all, then delete the test data
 *   node scripts/roleFlowTests.mjs --keep                    # keep the last QA institution to click through
 *   node scripts/roleFlowTests.mjs --only A,B                # run some sections
 *   TEST_API=http://localhost:4000/api node scripts/roleFlowTests.mjs
 *
 * Needs the backend running and the same .env (MONGODB_URI, JWT_SECRET).
 * Creates a separate "Synexis QA <tag>" institution with fake @synexis.test users, signs them in by
 * minting JWTs, drives the real HTTP API, and writes scripts/roleFlowResults.{json,md}.
 * Cleanup only deletes rows tied to the QA institution id or the QA user ids.
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, InstitutionStudent,
  JoinRequest, BatchAnnouncement, TeacherCode, AdminAiChat, instOwner,
} from "../models/adminConfig.js";

let BASE = (process.env.TEST_API || "http://localhost:4000/api").replace(/\/$/, "");
const KEEP = process.argv.includes("--keep");
const onlyArg = process.argv.find((a, i) => process.argv[i - 1] === "--only");
const ONLY = onlyArg ? new Set(onlyArg.toUpperCase().split(",")) : null;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- seeding ---------------- */

const contexts = [];

async function seed() {
  const tag = "qa" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const users = {};
  for (const k of ["O", "H", "F", "T2", "T3", "T4", "T5"]) {
    users[k] = await User.create({
      googleId: `qa-${tag}-${k}`, name: `QA ${k}`, email: `${k.toLowerCase()}.${tag}@synexis.test`,
      role: k === "O" ? "institution_admin" : "teacher",
    });
  }
  const inst = await Institution.create({ name: `Synexis QA ${tag}`, ownerId: String(users.O._id), admins: [String(users.O._id)], teachers: [] });
  const iid = inst._id;
  const c = { tag, iid: String(iid), users, classes: {}, tok: {} };
  contexts.push(c);
  await User.updateMany({ _id: { $in: Object.values(users).map((u) => u._id) } }, { institutionId: iid });
  const cse = await Department.create({ institutionId: iid, name: "CSE", code: "CSE" });
  const ece = await Department.create({ institutionId: iid, name: "ECE", code: "ECE" });
  c.dept = { CSE: String(cse._id), ECE: String(ece._id) };
  const dep = { H: c.dept.CSE, F: c.dept.CSE, T2: c.dept.CSE, T3: c.dept.CSE, T4: c.dept.ECE, T5: null };
  inst.teachers = Object.keys(dep).map((k) => ({ userId: String(users[k]._id), name: users[k].name, email: users[k].email, departmentId: dep[k] }));
  await inst.save();
  const studs = (p, n) => Array.from({ length: n }, (_, i) => ({ name: `${p} ${i + 1}`, email: `${p.toLowerCase()}${i + 1}.${tag}@synexis.test` }));
  c.students = { A: studs("SA", 10), B: studs("SB", 8), E: studs("SE", 6) };
  c.g = {};
  for (const [k, name, d] of [["A", "G-CSE-A", c.dept.CSE], ["B", "G-CSE-B", c.dept.CSE], ["E", "G-ECE-A", c.dept.ECE]]) {
    const g = await StudentGroup.create({ ownerId: instOwner(iid), kind: "group", name, departmentId: d, members: c.students[k] });
    c.g[k] = String(g._id);
    await InstitutionStudent.insertMany(c.students[k].map((s) => ({ institutionId: iid, ...s, departmentId: d })));
  }
  for (const k in users) c.tok[k] = jwt.sign({ userId: users[k]._id, email: users[k].email, role: users[k].role }, process.env.JWT_SECRET, { expiresIn: "2h" });
  c.uid = (k) => String(users[k]._id);
  c.email = (k) => users[k].email;
  return c;
}

const mustHave = (Model, field) => { if (!Model.schema.path(field)) throw new Error(`cleanup guard: ${Model.modelName}.${field} missing`); };
async function cleanup(c) {
  const iid = new mongoose.Types.ObjectId(c.iid);
  const uids = Object.values(c.users).map((u) => String(u._id));
  if (!uids.length) return;
  for (const M of [Batch, Department, InstitutionStudent, AdminMember, AdminRole, InstitutionSettings, JoinRequest, TeacherInvite, BatchAnnouncement, AdminChannel, AdminAiChat]) {
    mustHave(M, "institutionId");
    await M.deleteMany({ institutionId: iid });
  }
  mustHave(StudentGroup, "ownerId"); mustHave(UserFile, "userId"); mustHave(ClassDocAssignment, "teacherId"); mustHave(EvaluationSession, "userEmail"); mustHave(TeacherCode, "userId");
  await StudentGroup.deleteMany({ $or: [{ ownerId: instOwner(c.iid) }, { ownerId: { $in: uids } }] }).setOptions({ allWorkspaces: true });
  await UserFile.deleteMany({ userId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await ClassDocAssignment.deleteMany({ teacherId: { $in: uids } });
  await EvaluationSession.deleteMany({ userEmail: { $regex: `\\.${c.tag}@synexis\\.test$` } });
  await TeacherCode.deleteMany({ userId: { $in: uids } });
  await Institution.deleteOne({ _id: iid });
  await User.deleteMany({ _id: { $in: uids } });
}

/* ---------------- HTTP ---------------- */

async function api(c, who, method, url, body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    // Suggested by Claude: a dropped connection (backend restarting) is retried, not reported as a failure
    let r;
    try {
      r = await fetch(BASE + url, {
      method,
      headers: {
        Authorization: `Bearer ${c.tok[who]}`, "Content-Type": "application/json",
        "X-Workspace": c.iid, "X-Institution-Id": c.iid, "Cache-Control": "no-cache",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    } catch (e) {
      if (attempt < 3) { console.log(`        … connection dropped (${e.cause?.code || e.message}), retrying in 5s`); await sleep(5000); continue; }
      throw e;
    }
    if (r.status === 429) { await sleep(1000 * (Number(r.headers.get("retry-after")) || 5)); continue; }
    let json = null;
    try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, body: json };
  }
  return { status: 429, body: null };
}

/* ---------------- actions ---------------- */

const strip = (s) => ({ ...(s._id ? { _id: s._id } : {}), teacherId: s.teacherId || "", subject: s.subject, subjectCode: s.subjectCode || "", credits: s.credits ?? null, hoursPerWeek: s.hoursPerWeek ?? null, startDate: s.startDate || null, endDate: s.endDate || null });
const ok = (r, what) => { if (r.status >= 300) throw new Error(`${what} → ${r.status} ${r.body?.message || ""}`); return r; };

const act = {
  setHod: (c, dept, who) => api(c, "O", "PATCH", `/admin/departments/${c.dept[dept]}`, { hodId: who ? c.uid(who) : null }),
  async createClass(c, by, name, groupKey, deptKey) {
    const r = await api(c, by, "POST", "/admin/batches", { name, groupIds: [c.g[groupKey]], ...(deptKey ? { departmentId: c.dept[deptKey] } : {}) });
    if (r.body?.batch?._id) c.classes[name] = String(r.body.batch._id);
    return r;
  },
  async subjects(c, by, cls) { return (await api(c, by, "GET", `/admin/batches/${c.classes[cls]}`)).body?.batch?.subjects || []; },
  putSubjects: (c, by, cls, rows) => api(c, by, "PATCH", `/admin/batches/${c.classes[cls]}`, { subjects: rows.map(strip) }),
  async addSubject(c, by, cls, code, who) {
    const cur = await act.subjects(c, by, cls);
    return act.putSubjects(c, by, cls, [...cur, { subject: code, subjectCode: code, teacherId: who ? c.uid(who) : "" }]);
  },
  async editSubject(c, by, cls, code, patch) {
    const cur = await act.subjects(c, by, cls);
    return act.putSubjects(c, by, cls, cur.map((s) => (s.subjectCode === code ? { ...s, ...patch } : s)));
  },
  async removeSubject(c, by, cls, code) {
    const cur = await act.subjects(c, by, cls);
    return act.putSubjects(c, by, cls, cur.filter((s) => s.subjectCode !== code));
  },
  setAdvisor: (c, by, cls, who) => api(c, by, "PATCH", `/admin/batches/${c.classes[cls]}`, { advisorId: who ? c.uid(who) : null }),
};

/* ---------------- views ---------------- */

const role = async (c, who) => { const r = await api(c, who, "GET", "/admin/me"); return r.status === 200 ? r.body.role.key : r.status; };
const stats = async (c, who) => (await api(c, who, "GET", "/admin/overview")).body?.stats || {};
async function cards(c, who) {
  const bs = (await api(c, who, "GET", "/teacher/batches")).body?.batches || [];
  return {
    fa: bs.filter((b) => b.isAdvisor).map((b) => b.name).sort(),
    subjects: bs.flatMap((b) => (b.teaching || []).filter((t) => t.subjectId).map((t) => `${b.name}·${t.subjectCode}`)).sort(),
  };
}
const faView = (c, who, cls) => api(c, who, "GET", `/teacher/batches/${c.classes[cls]}`);
async function room(c, who, cls, code, archived = false) {
  const b = await Batch.findById(c.classes[cls]).lean();
  const s = (b?.subjects || []).find((x) => x.subjectCode === code);
  if (!s) return null;
  return StudentGroup.findOne({ ownerId: c.uid(who), batchId: c.classes[cls], subjectId: String(s._id), archived: archived ? true : { $ne: true } }).setOptions({ allWorkspaces: true }).lean();
}
const adminBatchNames = async (c, who) => ((await api(c, who, "GET", "/admin/batches")).body?.batches || []).map((b) => b.name).sort();

/* ---------------- runner ---------------- */

const results = [];
let cur = null;
const norm = (v) => (Array.isArray(v) ? JSON.stringify([...v].sort()) : JSON.stringify(v));
function check(label, got, want) { cur.checks.push({ ok: norm(got) === norm(want), label, got, want }); }
function checkTrue(label, cond, got) { cur.checks.push({ ok: !!cond, label, got, want: true }); }
function watch(label, got, note) { cur.watch.push({ label, got, note }); }
async function kpis(c, who, want) {
  const s = await stats(c, who);
  const map = { students: "students", classes: "batches", courses: "courses", teachers: "teachers", invites: "pendingInvites" };
  for (const [k, v] of Object.entries(want)) check(`${who} Overview ${k}`, s[map[k]], v);
}

async function test(id, title, fn) {
  if (ONLY && !ONLY.has(id[0])) return;
  cur = { id, title, checks: [], watch: [] };
  const t0 = Date.now();
  try { await fn(); } catch (e) { cur.error = e.message; }
  cur.ms = Date.now() - t0;
  cur.status = cur.error ? "error" : cur.checks.every((x) => x.ok) ? "pass" : "fail";
  results.push(cur);
  const failed = cur.checks.filter((x) => !x.ok);
  console.log(`${cur.status === "pass" ? "PASS" : cur.status.toUpperCase().padEnd(4)}  ${id}  ${title}${cur.error ? `  — ${cur.error}` : ""}`);
  failed.forEach((x) => console.log(`        ✗ ${x.label}: got ${JSON.stringify(x.got)}, want ${JSON.stringify(x.want)}`));
  cur.watch.forEach((w) => console.log(`        ~ ${w.label}: ${JSON.stringify(w.got)} (${w.note})`));
}

/* ---------------- build helpers ---------------- */

async function buildA(c) {
  ok(await act.setHod(c, "CSE", "H"), "set CSE HOD H");
  ok(await act.createClass(c, "H", "CSE-A", "A"), "create CSE-A");
  ok(await act.addSubject(c, "H", "CSE-A", "CS201", "T2"), "add CS201");
  ok(await act.addSubject(c, "H", "CSE-A", "CS203", "T3"), "add CS203");
  ok(await act.setAdvisor(c, "H", "CSE-A", "F"), "FA = F");
  ok(await act.addSubject(c, "F", "CSE-A", "CS205", "T2"), "FA adds CS205");
  ok(await act.addSubject(c, "F", "CSE-A", "CS207", "F"), "FA adds CS207");
}
async function buildB(c) {
  ok(await act.createClass(c, "H", "CSE-B", "B"), "create CSE-B");
  ok(await act.addSubject(c, "H", "CSE-B", "CS301", "T3"), "add CS301");
  ok(await act.setAdvisor(c, "H", "CSE-B", "T2"), "CSE-B FA = T2");
}
async function freshAtB() { const c = await seed(); await buildA(c); await buildB(c); return c; }

async function seedDoc(c, who, cls, code) {
  const r = await room(c, who, cls, code);
  if (!r) throw new Error(`no classroom for ${who} ${cls} ${code}`);
  const f = await UserFile.create({ userId: c.uid(who), fileName: `${code}-notes.pdf`, s3Key: `qa/${c.tag}/${code}`, fileSize: 1, workspaceId: c.iid });
  await ClassDocAssignment.create({ teacherId: c.uid(who), fileId: String(f._id), groupId: String(r._id), sections: [] });
  return { file: String(f._id), room: String(r._id) };
}
async function seedVivas(c) {
  const plan = [["CSE-A", "CS201", "T2", "A"], ["CSE-A", "CS203", "T3", "A"], ["CSE-A", "CS205", "T2", "A"], ["CSE-A", "CS207", "F", "A"], ["CSE-B", "CS301", "T3", "B"]];
  for (const [cls, code, who, g] of plan) {
    await api(c, who, "GET", "/teacher/batches"); // makes sure the classroom exists
    const { file } = await seedDoc(c, who, cls, code);
    for (const s of c.students[g].slice(0, 3)) {
      await EvaluationSession.create({ userId: `qa-${s.email}`, userEmail: s.email, fileId: file, status: "completed", totalScore: 7, maxScore: 10, completedAt: new Date() });
    }
  }
}

/* ---------------- cases ---------------- */

async function sectionAB() {
  const c = await seed();
  await test("A01", "Owner makes H the CSE HOD", async () => {
    ok(await act.setHod(c, "CSE", "H"), "set HOD");
    check("H role", await role(c, "H"), "hod");
    await kpis(c, "H", { classes: 0, students: 18, courses: 0, teachers: 4 });
    check("H departments list", ((await api(c, "H", "GET", "/admin/departments")).body?.departments || []).map((d) => d.name), ["CSE"]);
    check("H ECE detail status", (await api(c, "H", "GET", `/admin/departments/${c.dept.ECE}/detail`)).status, 403);
    check("F role (no role yet)", await role(c, "F"), 403);
  });
  await test("A02", "HOD creates class CSE-A (department locked)", async () => {
    const r = await act.createClass(c, "H", "CSE-A", "A", "ECE");
    check("create status", r.status, 201);
    check("saved department", r.body?.batch?.departmentId, c.dept.CSE);
    await kpis(c, "H", { classes: 1, students: 18 });
  });
  await test("A03", "HOD adds courses; out-of-department teachers refused", async () => {
    ok(await act.addSubject(c, "H", "CSE-A", "CS201", "T2"), "CS201");
    ok(await act.addSubject(c, "H", "CSE-A", "CS203", "T3"), "CS203");
    await kpis(c, "H", { courses: 2 });
    check("T2 cards", (await cards(c, "T2")).subjects, ["CSE-A·CS201"]);
    check("T3 cards", (await cards(c, "T3")).subjects, ["CSE-A·CS203"]);
    check("T2 CS201 roster", (await room(c, "T2", "CSE-A", "CS201"))?.members?.length, 10);
    check("CS209 with T4 (ECE)", (await act.addSubject(c, "H", "CSE-A", "CS209", "T4")).status, 400);
    check("CS209 with T5 (no dept)", (await act.addSubject(c, "H", "CSE-A", "CS209", "T5")).status, 400);
  });
  await test("A04", "HOD picks F as Faculty Advisor", async () => {
    ok(await act.setAdvisor(c, "H", "CSE-A", "F"), "advisor");
    check("F role", await role(c, "F"), "faculty_advisor");
    await kpis(c, "F", { students: 10, classes: 1, courses: 2, teachers: 3, invites: 0 });
    check("F departments", (await api(c, "F", "GET", "/admin/departments")).status, 403);
    check("F can edit courses", (await api(c, "F", "GET", `/admin/batches/${c.classes["CSE-A"]}/assignable-teachers`)).body?.canEdit, true);
    check("F portal cards", await cards(c, "F"), { fa: ["CSE-A"], subjects: [] });
    check("F FA view subjects", ((await faView(c, "F", "CSE-A")).body?.subjects || []).map((s) => s.subjectCode), ["CS201", "CS203"]);
  });
  await test("A05", "FA adds a course for a department teacher", async () => {
    check("add CS205 (T2)", (await act.addSubject(c, "F", "CSE-A", "CS205", "T2")).status, 200);
    await kpis(c, "F", { courses: 3 });
    await kpis(c, "H", { courses: 3 });
    check("T2 cards", (await cards(c, "T2")).subjects, ["CSE-A·CS201", "CSE-A·CS205"]);
    check("F FA view subjects", ((await faView(c, "F", "CSE-A")).body?.subjects || []).length, 3);
  });
  await test("A06", "FA adds a course they teach", async () => {
    check("add CS207 (F)", (await act.addSubject(c, "F", "CSE-A", "CS207", "F")).status, 200);
    check("F portal cards", await cards(c, "F"), { fa: ["CSE-A"], subjects: ["CSE-A·CS207"] });
    await kpis(c, "F", { students: 10, teachers: 3 });
  });
  await test("A07", "What an FA still can't do", async () => {
    const pick = (await api(c, "F", "GET", `/admin/batches/${c.classes["CSE-A"]}/assignable-teachers`)).body?.teachers || [];
    check("dropdown teachers", pick.map((t) => t.email), ["H", "F", "T2", "T3"].map((k) => c.email(k)));
    const r = await act.addSubject(c, "F", "CSE-A", "CS209", "T4");
    check("CS209 with T4", r.status, 400);
    checkTrue("T4 message mentions class department", /class's department/.test(r.body?.message || ""), r.body?.message);
    check("rename class", (await api(c, "F", "PATCH", `/admin/batches/${c.classes["CSE-A"]}`, { name: "X" })).status, 403);
    check("change advisor", (await api(c, "F", "PATCH", `/admin/batches/${c.classes["CSE-A"]}`, { advisorId: c.uid("T2") })).status, 403);
    ok(await act.createClass(c, "O", "TMP", "A", "CSE"), "temp class");
    check("course change on a class F doesn't advise", (await act.addSubject(c, "F", "TMP", "CS299", "F")).status, 404);
    check("delete class", (await api(c, "F", "DELETE", `/admin/batches/${c.classes["CSE-A"]}`)).status, 403);
    ok(await api(c, "O", "DELETE", `/admin/batches/${c.classes.TMP}`), "delete temp");
  });
  await test("A08", "HOD has every FA power; edits keep cards and docs", async () => {
    const before = await room(c, "T2", "CSE-A", "CS201");
    const doc = await seedDoc(c, "T2", "CSE-A", "CS201");
    check("F edits CS201 hours", (await act.editSubject(c, "F", "CSE-A", "CS201", { hoursPerWeek: 4 })).status, 200);
    check("H edits CS201 credits", (await act.editSubject(c, "H", "CSE-A", "CS201", { credits: 3 })).status, 200);
    check("H edits CS207 hours (FA-made)", (await act.editSubject(c, "H", "CSE-A", "CS207", { hoursPerWeek: 2 })).status, 200);
    const after = await room(c, "T2", "CSE-A", "CS201");
    check("CS201 classroom id kept", String(after?._id), String(before?._id));
    check("doc still in that classroom", await ClassDocAssignment.countDocuments({ fileId: doc.file, groupId: String(after?._id) }), 1);
    const subj = (await act.subjects(c, "O", "CSE-A")).find((s) => s.subjectCode === "CS201");
    const course = (await api(c, "O", "GET", `/admin/batches/${c.classes["CSE-A"]}/courses/${subj?._id}`)).body?.course;
    check("CS201 row teacher", course?.teacherName, c.users.T2.name);
  });

  if (ONLY && !ONLY.has("A")) await buildA(c); // Suggested by Claude: B continues from A's end state, so build it when A is skipped
  if (ONLY && !ONLY.has("B")) return;
  await buildB(c);
  await test("B09", "FA becomes HOD (still FA)", async () => {
    ok(await act.setHod(c, "CSE", "F"), "HOD → F");
    check("F role", await role(c, "F"), "hod");
    check("H role", await role(c, "H"), 403);
    await kpis(c, "F", { classes: 2, students: 18, courses: 5, teachers: 4 });
    check("F portal cards", await cards(c, "F"), { fa: ["CSE-A"], subjects: ["CSE-A·CS207"] });
  });
  await test("B10", "HOD removed → clean drop back to FA", async () => {
    ok(await act.setHod(c, "CSE", null), "clear HOD");
    check("F role", await role(c, "F"), "faculty_advisor");
    await kpis(c, "F", { classes: 1, students: 10, courses: 4, teachers: 3 });
    check("F departments", (await api(c, "F", "GET", "/admin/departments")).status, 403);
    check("F join code", (await api(c, "F", "GET", "/admin/join-code")).status, 403);
  });
  await test("B11", "HOD of one department, FA in another", async () => {
    ok(await act.setHod(c, "ECE", "F"), "ECE HOD → F");
    check("F role", await role(c, "F"), "hod");
    await kpis(c, "F", { classes: 0, students: 6, teachers: 2 });
    watch("F opens CSE-A in Admin", (await api(c, "F", "GET", `/admin/batches/${c.classes["CSE-A"]}`)).status, "gap: advised class hidden while HOD elsewhere");
    check("F portal FA card", (await cards(c, "F")).fa, ["CSE-A"]);
  });
  await test("B12", "Every admin role removed, subject stays", async () => {
    ok(await act.setHod(c, "ECE", null), "clear ECE HOD");
    check("F role after HOD cleared", await role(c, "F"), "faculty_advisor");
    ok(await act.setAdvisor(c, "O", "CSE-A", null), "clear advisor");
    check("F role after advisor cleared", await role(c, "F"), 403);
    check("F portal cards", await cards(c, "F"), { fa: [], subjects: ["CSE-A·CS207"] });
  });
  await test("B13", "FA moves from one teacher to another", async () => {
    ok(await act.setAdvisor(c, "O", "CSE-A", "F"), "CSE-A FA = F");
    ok(await act.setAdvisor(c, "O", "CSE-B", "F"), "CSE-B FA = F");
    check("F role", await role(c, "F"), "faculty_advisor");
    await kpis(c, "F", { classes: 2, students: 18, courses: 5, teachers: 3 });
    check("T2 role", await role(c, "T2"), 403);
    check("T2 portal cards", await cards(c, "T2"), { fa: [], subjects: ["CSE-A·CS201", "CSE-A·CS205"] });
  });
  await test("B14", "HOD handed over", async () => {
    ok(await act.setHod(c, "CSE", "H"), "HOD → H");
    check("H role", await role(c, "H"), "hod");
    ok(await act.setHod(c, "CSE", "T3"), "HOD → T3");
    check("H role after handover", await role(c, "H"), 403);
    check("T3 role", await role(c, "T3"), "hod");
    await kpis(c, "T3", { classes: 2, students: 18 });
    check("T3 portal cards", (await cards(c, "T3")).subjects, ["CSE-A·CS203", "CSE-B·CS301"]);
  });
  await test("B15", "HOD of two departments, then one taken away", async () => {
    ok(await act.setHod(c, "ECE", "T3"), "ECE HOD → T3");
    await kpis(c, "T3", { classes: 2, students: 24, teachers: 5 });
    check("T3 departments", ((await api(c, "T3", "GET", "/admin/departments")).body?.departments || []).map((d) => d.name), ["CSE", "ECE"]);
    check("T3 join codes", ((await api(c, "T3", "GET", "/admin/join-code")).body?.departments || []).length, 2);
    ok(await act.setHod(c, "CSE", null), "clear CSE HOD");
    check("T3 role", await role(c, "T3"), "hod");
    // F was ECE HOD in B11: the backend moved F's department to ECE and it stayed there (see gaps)
    const fRow = ((await api(c, "O", "GET", "/admin/teachers")).body?.teachers || []).find((t) => t.userId === c.uid("F"));
    watch("F's department after B11", fRow?.departmentId === c.dept.ECE ? "ECE" : fRow?.departmentId, "gap: HOD posting moved F's home department");
    await kpis(c, "T3", { classes: 0, students: 6, teachers: 3 }); // T3, T4 + F (tagged ECE in B11)
  });
  await test("B16", "Manual Admin role beats auto HOD", async () => {
    const adminRole = await AdminRole.findOne({ institutionId: c.iid, key: "admin" }).lean();
    const m = await AdminMember.findOne({ institutionId: c.iid, email: c.email("T3") }).lean();
    if (!adminRole || !m) throw new Error("admin role or T3 membership missing");
    ok(await api(c, "O", "PATCH", `/admin/members/${m._id}`, { roleId: String(adminRole._id) }), "make admin");
    check("T3 role", await role(c, "T3"), "admin");
    await kpis(c, "T3", { classes: 2, students: 24, teachers: 6 });
    check("T3 roles page", (await api(c, "T3", "GET", "/admin/roles")).status, 403);
    ok(await api(c, "O", "DELETE", `/admin/members/${m._id}`), "remove admin");
    check("T3 role after removal", await role(c, "T3"), "hod");
  });
  await test("B17", "Owner can't become HOD", async () => {
    check("set Owner as HOD", (await act.setHod(c, "CSE", "O")).status, 400);
    check("O role", await role(c, "O"), "owner");
  });
  await test("B18", "FA + subject teacher removed from the institution", async () => {
    ok(await api(c, "O", "DELETE", `/admin/teachers/${c.uid("F")}`), "remove F");
    check("F role", await role(c, "F"), 403);
    const a = (await api(c, "O", "GET", `/admin/batches/${c.classes["CSE-A"]}`)).body?.batch;
    const b = (await api(c, "O", "GET", `/admin/batches/${c.classes["CSE-B"]}`)).body?.batch;
    check("CSE-A advisor", a?.advisorId ?? null, null);
    check("CSE-B advisor", b?.advisorId ?? null, null);
    check("CS207 teacher", (a?.subjects || []).find((s) => s.subjectCode === "CS207")?.teacherId, "");
    check("F active classrooms", await StudentGroup.countDocuments({ ownerId: c.uid("F"), workspaceId: c.iid, archived: { $ne: true }, batchId: { $ne: null } }).setOptions({ allWorkspaces: true }), 0);
    check("F portal institution", (await api(c, "F", "GET", "/teacher/batches")).body?.institution ?? null, null);
    check("T3 role", await role(c, "T3"), "hod");
  });
}

async function sectionC() {
  await test("C19", "Subject moved to another teacher", async () => {
    const c = await freshAtB();
    await api(c, "T2", "GET", "/teacher/batches");
    const doc = await seedDoc(c, "T2", "CSE-A", "CS201");
    ok(await act.editSubject(c, "H", "CSE-A", "CS201", { teacherId: c.uid("T3") }), "move CS201");
    check("T2 cards", (await cards(c, "T2")).subjects, ["CSE-A·CS205"]);
    check("T3 cards", (await cards(c, "T3")).subjects, ["CSE-A·CS201", "CSE-A·CS203", "CSE-B·CS301"]);
    const s = ((await faView(c, "F", "CSE-A")).body?.subjects || []).find((x) => x.subjectCode === "CS201");
    check("FA view CS201 teacher", s?.teacherId, c.uid("T3"));
    checkTrue("T2's old CS201 classroom archived", await room(c, "T2", "CSE-A", "CS201", true));
    const nr = await room(c, "T3", "CSE-A", "CS201");
    check("T3 new CS201 roster", nr?.members?.length, 10);
    watch("docs in T3's new CS201 classroom", await ClassDocAssignment.countDocuments({ groupId: String(nr?._id) }), `gap: doc stays in old classroom ${doc.room}`);
  });
  await test("C20", "Subject deleted", async () => {
    const c = await freshAtB();
    ok(await act.removeSubject(c, "H", "CSE-A", "CS203"), "remove CS203");
    check("T3 cards", (await cards(c, "T3")).subjects, ["CSE-B·CS301"]);
    await kpis(c, "H", { courses: 4 });
    await kpis(c, "F", { courses: 3 });
    check("FA view subjects", ((await faView(c, "F", "CSE-A")).body?.subjects || []).length, 3);
  });
  await test("C21", "Subject with no teacher survives other edits", async () => {
    const c = await freshAtB();
    ok(await act.addSubject(c, "H", "CSE-A", "CS211", null), "add CS211");
    ok(await act.editSubject(c, "H", "CSE-A", "CS201", { teacherId: c.uid("T3") }), "edit another");
    const s = ((await faView(c, "F", "CSE-A")).body?.subjects || []).find((x) => x.subjectCode === "CS211");
    checkTrue("CS211 still listed", !!s, s);
    check("CS211 teacher", s?.teacherId ?? "", "");
    const b = await Batch.findById(c.classes["CSE-A"]).lean();
    const sid = String((b.subjects || []).find((x) => x.subjectCode === "CS211")?._id);
    check("classrooms for CS211", await StudentGroup.countDocuments({ batchId: c.classes["CSE-A"], subjectId: sid }).setOptions({ allWorkspaces: true }), 0);
  });
  await test("C22", "Class archived, then restored", async () => {
    const c = await freshAtB();
    ok(await api(c, "H", "PATCH", `/admin/batches/${c.classes["CSE-B"]}`, { archived: true }), "archive");
    check("T2 role (archived)", await role(c, "T2"), 403);
    check("T3 cards (archived)", (await cards(c, "T3")).subjects, ["CSE-A·CS203"]);
    await kpis(c, "H", { classes: 1 });
    ok(await api(c, "H", "PATCH", `/admin/batches/${c.classes["CSE-B"]}`, { archived: false }), "restore");
    check("T2 role (restored)", await role(c, "T2"), "faculty_advisor");
    check("T3 cards (restored)", (await cards(c, "T3")).subjects, ["CSE-A·CS203", "CSE-B·CS301"]);
    await kpis(c, "H", { classes: 2 });
  });
  await test("C23", "Class moved to another department", async () => {
    const c = await freshAtB();
    ok(await act.setHod(c, "ECE", "T4"), "ECE HOD T4");
    ok(await api(c, "O", "PATCH", `/admin/batches/${c.classes["CSE-B"]}`, { departmentId: c.dept.ECE }), "move CSE-B");
    check("H classes", await adminBatchNames(c, "H"), ["CSE-A"]);
    check("T4 classes", await adminBatchNames(c, "T4"), ["CSE-B"]);
    check("T2 role", await role(c, "T2"), "faculty_advisor");
    await kpis(c, "T2", { classes: 1, students: 8 });
    watch("H Overview students", (await stats(c, "H")).students, "gap: students keep old directory department (was 18)");
  });
  await test("C24", "Class deleted", async () => {
    const c = await freshAtB();
    ok(await api(c, "O", "DELETE", `/admin/batches/${c.classes["CSE-B"]}`), "delete CSE-B");
    check("T2 role", await role(c, "T2"), 403);
    check("T2 portal cards", await cards(c, "T2"), { fa: [], subjects: ["CSE-A·CS201", "CSE-A·CS205"] });
    check("T3 cards", (await cards(c, "T3")).subjects, ["CSE-A·CS203"]);
    await kpis(c, "H", { classes: 1 });
  });
  await test("C25", "Department deleted under its HOD", async () => {
    const c = await freshAtB();
    ok(await api(c, "O", "DELETE", `/admin/departments/${c.dept.CSE}`), "delete CSE");
    check("H role", await role(c, "H"), 403);
    check("F role", await role(c, "F"), "faculty_advisor");
    check("CSE-A department", (await api(c, "O", "GET", `/admin/batches/${c.classes["CSE-A"]}`)).body?.batch?.departmentId ?? null, null);
    check("T2 cards", (await cards(c, "T2")).subjects, ["CSE-A·CS201", "CSE-A·CS205"]);
  });
}

async function sectionD() {
  await test("D26", "Subject teacher sees only their subjects", async () => {
    const c = await freshAtB(); await seedVivas(c);
    check("T3 portal cards", await cards(c, "T3"), { fa: [], subjects: ["CSE-A·CS203", "CSE-B·CS301"] });
    const st = (await api(c, "T3", "GET", "/teacher/students?all=1")).body?.students || [];
    check("T3 Students count", st.length, 18);
    check("T3 whole-class view", (await faView(c, "T3", "CSE-A")).status, 403);
  });
  await test("D27", "FA's own numbers come from their subjects", async () => {
    const c = await freshAtB(); await seedVivas(c);
    const st = (await api(c, "T2", "GET", "/teacher/students?all=1")).body?.students || [];
    const a = new Set(c.students.A.map((s) => s.email));
    check("T2 Students count", st.length, 10);
    checkTrue("T2 Students are all CSE-A", st.every((s) => a.has(s.email)), st.map((s) => s.email).filter((e) => !a.has(e)));
    const v = await faView(c, "T2", "CSE-B");
    check("CSE-B FA card status", v.status, 200);
    check("CSE-B FA card students", (v.body?.students || []).length, 8);
    check("CSE-B subjects", (v.body?.subjects || []).map((s) => s.subjectCode), ["CS301"]);
    const s = (v.body?.subjects || [])[0];
    check("CS301 teacher", s?.teacherId, c.uid("T3"));
    checkTrue("CS301 has viva results", (s?.vivas || 0) > 0, s?.vivas);
  });
  await test("D28", "FA card: one student across every subject", async () => {
    const c = await freshAtB(); await seedVivas(c);
    const e = c.students.A[0].email;
    const r = await api(c, "F", "GET", `/teacher/batches/${c.classes["CSE-A"]}/students/${encodeURIComponent(e)}`);
    check("F status", r.status, 200);
    check("F sees subjects", (r.body?.subjects || []).map((s) => s.subjectCode), ["CS201", "CS203", "CS205", "CS207"]);
    check("F sees one result per subject", (r.body?.sessions || []).filter((s) => s.subjectId).length, 4);
    check("T2 same URL", (await api(c, "T2", "GET", `/teacher/batches/${c.classes["CSE-A"]}/students/${encodeURIComponent(e)}`)).status, 403);
  });
  await test("D29", "Results follow the subject when its teacher changes", async () => {
    const c = await freshAtB(); await seedVivas(c);
    const before = ((await faView(c, "F", "CSE-A")).body?.subjects || []).find((s) => s.subjectCode === "CS201");
    ok(await act.editSubject(c, "H", "CSE-A", "CS201", { teacherId: c.uid("T3") }), "move CS201");
    check("T2 cards", (await cards(c, "T2")).subjects, ["CSE-A·CS205"]);
    checkTrue("T3 has CS201 card", (await cards(c, "T3")).subjects.includes("CSE-A·CS201"));
    const after = ((await faView(c, "F", "CSE-A")).body?.subjects || []).find((s) => s.subjectCode === "CS201");
    check("FA view CS201 vivas kept", after?.vivas, before?.vivas);
    check("FA view CS201 teacher", after?.teacherId, c.uid("T3"));
  });
  await test("D30", "Roster follows the class", async () => {
    const c = await freshAtB();
    await api(c, "T2", "GET", "/teacher/batches"); await api(c, "T3", "GET", "/teacher/batches"); await api(c, "F", "GET", "/teacher/batches");
    const s1 = { name: "S1 New", email: `s1new.${c.tag}@synexis.test` };
    ok(await api(c, "O", "PATCH", `/admin/groups/${c.g.A}`, { addMembers: [s1] }), "add S1");
    const rooms = async (cls) => StudentGroup.find({ batchId: c.classes[cls], kind: { $ne: "group" }, archived: { $ne: true } }).setOptions({ allWorkspaces: true }).lean();
    const roomsA = await rooms("CSE-A");
    check("CSE-A classrooms", roomsA.length, 4);
    checkTrue("S1 in every CSE-A card", roomsA.every((r) => r.members.some((m) => m.email === s1.email)), roomsA.map((r) => r.name));
    checkTrue("S1 in no CSE-B card", (await rooms("CSE-B")).every((r) => !r.members.some((m) => m.email === s1.email)));
    check("F FA card students", ((await faView(c, "F", "CSE-A")).body?.students || []).length, 11);
    await kpis(c, "F", { students: 11 });
    ok(await api(c, "O", "PATCH", `/admin/groups/${c.g.A}`, { removeEmails: [s1.email] }), "remove S1");
    checkTrue("S1 left every CSE-A card", (await rooms("CSE-A")).every((r) => !r.members.some((m) => m.email === s1.email)));
    await kpis(c, "F", { students: 10 });
  });
}

/* ---------------- main ---------------- */

async function main() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) throw new Error("MONGODB_URI and JWT_SECRET must be set (run from Backend/)");
  // Try the given URL, then 127.0.0.1 (Node on Windows may resolve localhost to IPv6 ::1)
  const tryPing = async (base) => {
    try { await fetch(base.replace(/\/api$/, "") + "/", { signal: AbortSignal.timeout(5000) }); return null; }
    catch (e) { return `${e.cause?.code || e.cause?.message || e.message}`; }
  };
  let why = await tryPing(BASE);
  if (why && BASE.includes("localhost")) {
    const alt = BASE.replace("localhost", "127.0.0.1");
    const why2 = await tryPing(alt);
    if (!why2) { console.log(`(localhost failed with ${why}; using ${alt})`); BASE = alt; why = null; }
    else why = `${why}; 127.0.0.1: ${why2}`;
  }
  if (why) throw new Error(`Backend not reachable at ${BASE} (${why}). Is the server running in another terminal?`);
  await mongoose.connect(process.env.MONGODB_URI);
  console.log(`Synexis role-flow tests → ${BASE}\n`);
  try {
    if (!ONLY || ONLY.has("A") || ONLY.has("B")) await sectionAB();
    if (!ONLY || ONLY.has("C")) await sectionC();
    if (!ONLY || ONLY.has("D")) await sectionD();
  } finally {
    const keep = KEEP ? contexts.at(-1) : null;
    for (const c of contexts) if (c !== keep) await cleanup(c).catch((e) => console.log("cleanup failed:", c.tag, e.message));
    if (keep) console.log(`\nKept QA institution "Synexis QA ${keep.tag}" (${keep.iid}).`);
  }
  const n = (s) => results.filter((r) => r.status === s).length;
  console.log(`\n${n("pass")} passed, ${n("fail")} failed, ${n("error")} errors (of ${results.length})`);
  fs.writeFileSync(path.join(HERE, "roleFlowResults.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 2));
  const md = [`# Role-flow results ${new Date().toISOString()}`, "", `${n("pass")} pass · ${n("fail")} fail · ${n("error")} error`, "", "| Case | Result | Details |", "| --- | --- | --- |",
    ...results.map((r) => `| ${r.id} ${r.title} | ${r.status} | ${[r.error, ...r.checks.filter((x) => !x.ok).map((x) => `${x.label}: got ${JSON.stringify(x.got)}, want ${JSON.stringify(x.want)}`), ...r.watch.map((w) => `watch ${w.label}: ${JSON.stringify(w.got)}`)].filter(Boolean).join("<br>").replace(/\|/g, "/")} |`)];
  fs.writeFileSync(path.join(HERE, "roleFlowResults.md"), md.join("\n"));
  await mongoose.disconnect();
  process.exit(n("pass") === results.length ? 0 : 1);
}

main().catch(async (e) => {
  console.error("Test run failed:", e.message);
  for (const c of contexts) await cleanup(c).catch(() => {});
  process.exit(2);
});
