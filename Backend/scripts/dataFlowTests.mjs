/**
 * Suggested by Claude: Synexis data-flow tests — 100 continuous cases, 4–5 views checked per case.
 *
 *   cd Backend && node scripts/dataFlowTests.mjs              # run all 100, then delete the test data
 *   node scripts/dataFlowTests.mjs --keep                      # keep the QA institution afterwards
 *   node scripts/dataFlowTests.mjs --stop-on-fail              # stop at the first failing case
 *   (test DB only — settings in Backend/.env.test, no dev server needed) node scripts/dataFlowTests.mjs
 *
 * How it works: one QA institution is built up through the real API, step by step. The script keeps its own
 * model of what exists (departments, teachers, students, groups, classes, courses, advisors, HODs) and, after
 * every action, computes what each view SHOULD show from the spec's rules, then compares it with the API:
 *   Owner overview · Department card · Department detail · HOD view · FA view · role badge · class detail ·
 *   Teacher Portal cards · classroom rosters · teachers list row · Admin lists
 * The run is continuous: case N starts from the state case N-1 left.
 * Output: console + scripts/dataFlowResults.{json,md}. Cleanup deletes only rows of the QA institution / QA users.
 */
import "dotenv/config";
import { startTestApi, TEST_DB } from "./testDb.mjs"; // Suggested by Claude: test DB only
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import {
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, InstitutionStudent,
  JoinRequest, BatchAnnouncement, TeacherCode, AdminAiChat, instOwner,
} from "../models/adminConfig.js";

let BASE = ""; // Suggested by Claude: set by startTestApi() (own API on the test DB)
const KEEP = process.argv.includes("--keep");
const STOP = process.argv.includes("--stop-on-fail");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ======================= setup ======================= */

const TEACHERS = ["T01", "T02", "T03", "T04", "T05", "T06", "T07", "T08", "T09", "T10"];
const OUTSIDERS = ["X1", "X2", "X3"];
const C = { users: {}, tok: {} }; // context
let stuN = 0;
const newStudents = (n, p = "s") => Array.from({ length: n }, () => { stuN++; return { name: `Student ${stuN}`, email: `${p}${stuN}.${C.tag}@synexis.test` }; });

async function seed() {
  C.tag = "df" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  for (const k of ["O", ...TEACHERS, ...OUTSIDERS]) {
    C.users[k] = await User.create({ googleId: `qa-${C.tag}-${k}`, name: `QA ${k}`, email: `${k.toLowerCase()}.${C.tag}@synexis.test`, role: k === "O" ? "institution_admin" : "teacher" });
  }
  const inst = await Institution.create({
    name: `Synexis QA ${C.tag}`, ownerId: String(C.users.O._id), admins: [String(C.users.O._id)],
    teachers: TEACHERS.map((k) => ({ userId: String(C.users[k]._id), name: C.users[k].name, email: C.users[k].email, departmentId: null })),
  });
  C.iid = String(inst._id);
  await User.updateMany({ _id: { $in: ["O", ...TEACHERS].map((k) => C.users[k]._id) } }, { institutionId: inst._id });
  for (const k in C.users) C.tok[k] = jwt.sign({ userId: C.users[k]._id, email: C.users[k].email, role: C.users[k].role }, process.env.JWT_SECRET, { expiresIn: "3h" });
  TEACHERS.forEach((k) => (W.teachers[k] = { inInst: true, dept: null }));
  OUTSIDERS.forEach((k) => (W.teachers[k] = { inInst: false, dept: null }));
}
const uid = (k) => String(C.users[k]._id);
const keyOfUid = (id) => Object.keys(C.users).find((k) => uid(k) === String(id)) || String(id);

const mustHave = (Model, f) => { if (!Model.schema.path(f)) throw new Error(`cleanup guard: ${Model.modelName}.${f} missing`); };
async function cleanup() {
  if (!C.iid) return;
  const iid = new mongoose.Types.ObjectId(C.iid);
  const uids = Object.values(C.users).map((u) => String(u._id));
  for (const M of [Batch, Department, InstitutionStudent, AdminMember, AdminRole, InstitutionSettings, JoinRequest, TeacherInvite, BatchAnnouncement, AdminChannel, AdminAiChat]) {
    mustHave(M, "institutionId"); await M.deleteMany({ institutionId: iid });
  }
  mustHave(StudentGroup, "ownerId"); mustHave(UserFile, "userId"); mustHave(ClassDocAssignment, "teacherId"); mustHave(TeacherCode, "userId");
  await StudentGroup.deleteMany({ $or: [{ ownerId: instOwner(C.iid) }, { ownerId: { $in: uids } }] }).setOptions({ allWorkspaces: true });
  await UserFile.deleteMany({ userId: { $in: uids } }).setOptions({ allWorkspaces: true });
  await ClassDocAssignment.deleteMany({ teacherId: { $in: uids } });
  await TeacherCode.deleteMany({ userId: { $in: uids } });
  await JoinRequest.deleteMany({ userId: { $in: uids } });
  await Institution.deleteOne({ _id: iid });
  await User.deleteMany({ _id: { $in: uids } });
}

/* ======================= HTTP ======================= */

async function api(who, method, url, body) {
  for (let i = 0; i < 4; i++) {
    // Suggested by Claude: a dropped connection (backend restarting) is retried, not reported as a failure
    let r;
    try {
      r = await fetch(BASE + url, {
      method,
      headers: { Authorization: `Bearer ${C.tok[who]}`, "Content-Type": "application/json", "X-Workspace": C.iid, "X-Institution-Id": C.iid, "Cache-Control": "no-cache" },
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

const W = { depts: {}, teachers: {}, dir: new Map(), groups: {}, classes: {} };
const liveDepts = () => Object.keys(W.depts).filter((k) => !W.depts[k].deleted);
const liveGroups = () => Object.keys(W.groups).filter((k) => !W.groups[k].deleted);
const liveClasses = () => Object.keys(W.classes).filter((k) => !W.classes[k].deleted);
const activeClasses = () => liveClasses().filter((k) => !W.classes[k].archived);
const inInst = (p) => !!W.teachers[p]?.inInst;
const membersOf = (gks) => new Set(gks.flatMap((g) => (W.groups[g] && !W.groups[g].deleted ? [...W.groups[g].members] : [])));
const classStudents = (ck) => membersOf(W.classes[ck].groups);
const subjTeachers = (ck) => W.classes[ck].subjects.map((s) => s.teacher).filter(Boolean);
const hodDepts = (p) => liveDepts().filter((d) => W.depts[d].hod === p);
const deptGroups = (dks) => liveGroups().filter((g) => dks.includes(W.groups[g].dept));
const linkedClasses = (dks) => activeClasses().filter((ck) => {
  const c = W.classes[ck];
  return dks.includes(c.dept) || (!c.dept && c.groups.some((g) => W.groups[g] && !W.groups[g].deleted && dks.includes(W.groups[g].dept)));
});
const inDeptTeachers = (dks) => Object.keys(W.teachers).filter((t) => inInst(t) && dks.includes(W.teachers[t].dept));

const exp = {
  role(p) {
    if (p === "O") return "owner";
    if (!inInst(p)) return 403;
    if (hodDepts(p).length) return "hod";
    if (activeClasses().some((ck) => W.classes[ck].advisor === p)) return "faculty_advisor";
    return 403;
  },
  owner: () => ({
    students: W.dir.size, classes: activeClasses().length, groups: liveGroups().length,
    courses: activeClasses().reduce((n, ck) => n + W.classes[ck].subjects.length, 0),
    teachers: Object.keys(W.teachers).filter(inInst).length,
  }),
  dept(dk) {
    const classes = linkedClasses([dk]);
    const dg = deptGroups([dk]);
    const students = new Set([...[...W.dir].filter(([, v]) => v.dept === dk).map(([e]) => e), ...membersOf(dg), ...membersOf(classes.flatMap((ck) => W.classes[ck].groups))]);
    const teachers = Object.keys(W.teachers).filter((t) => inInst(t) && (W.teachers[t].dept === dk || W.depts[dk].hod === t));
    return { classes: classes.length, batches: dg.length, teachers: teachers.length, students: students.size };
  },
  hod(p) {
    const dids = hodDepts(p);
    // Suggested by Claude: HOD = department classes + classes they advise in any department
    const classes = [...new Set([...linkedClasses(dids), ...activeClasses().filter((ck) => W.classes[ck].advisor === p)])];
    const gids = new Set([...deptGroups(dids), ...classes.flatMap((ck) => W.classes[ck].groups.filter((g) => !W.groups[g]?.deleted))]);
    const emails = membersOf([...gids]);
    const students = [...W.dir].filter(([e, v]) => dids.includes(v.dept) || emails.has(e)).length;
    const teachers = new Set([p, ...inDeptTeachers(dids), ...dids.map((d) => W.depts[d].hod).filter(Boolean),
      ...classes.flatMap((ck) => [W.classes[ck].advisor, ...subjTeachers(ck)].filter(Boolean))]);
    return { role: "hod", classes: classes.length, students, groups: gids.size, courses: classes.reduce((n, ck) => n + W.classes[ck].subjects.length, 0), teachers: teachers.size };
  },
  fa(p) {
    const classes = activeClasses().filter((ck) => W.classes[ck].advisor === p);
    const gids = new Set(classes.flatMap((ck) => W.classes[ck].groups.filter((g) => !W.groups[g]?.deleted)));
    const emails = membersOf([...gids]);
    const teachers = new Set([p, ...classes.flatMap((ck) => subjTeachers(ck))]);
    return { role: "faculty_advisor", classes: classes.length, students: [...emails].filter((e) => W.dir.has(e)).length, groups: gids.size, courses: classes.reduce((n, ck) => n + W.classes[ck].subjects.length, 0), teachers: teachers.size };
  },
  cls(ck) {
    const c = W.classes[ck];
    return { students: classStudents(ck).size, groups: c.groups.filter((g) => !W.groups[g]?.deleted).length, courses: c.subjects.length, advisor: c.advisor || null, department: c.dept || null, archived: !!c.archived };
  },
  cards(p) {
    if (!inInst(p)) return { fa: [], subjects: [] };
    const act = activeClasses();
    return {
      fa: act.filter((ck) => W.classes[ck].advisor === p).map((ck) => W.classes[ck].name).sort(),
      subjects: act.flatMap((ck) => W.classes[ck].subjects.filter((s) => s.teacher === p).map((s) => `${W.classes[ck].name}·${s.code}`)).sort(),
    };
  },
  rosters(ck) {
    const c = W.classes[ck];
    if (c.deleted || c.archived) return {};
    const n = classStudents(ck).size;
    return Object.fromEntries(c.subjects.filter((s) => s.teacher && inInst(s.teacher)).map((s) => [s.code, n]));
  },
  teacherRow(p) {
    if (!inInst(p)) return null;
    const act = activeClasses();
    return { department: W.teachers[p].dept || null, teaches: act.filter((ck) => subjTeachers(ck).includes(p)).length, advises: act.filter((ck) => W.classes[ck].advisor === p).length };
  },
  lists: () => ({
    students: W.dir.size, groups: liveGroups().length,
    classes: activeClasses().map((ck) => W.classes[ck].name).sort(), departments: liveDepts().map((d) => W.depts[d].name).sort(),
  }),
};

/* ======================= views (what the API shows) ======================= */

const deptId = (dk) => (dk ? W.depts[dk].id : null);
const deptKeyOfId = (id) => (id ? Object.keys(W.depts).find((k) => W.depts[k].id === String(id)) || `?${id}` : null);
const role = async (p) => { const r = await api(p, "GET", "/admin/me"); return r.status === 200 ? r.body.role.key : r.status; };
async function overview(p) {
  const s = (await api(p, "GET", "/admin/overview")).body?.stats || {};
  return { students: s.students, classes: s.batches, groups: s.groups, courses: s.courses, teachers: s.teachers };
}

const V = {
  owner: () => ({ label: "Owner overview", got: () => overview("O"), want: exp.owner }),
  dept: (dk) => ({
    label: `Dept card ${dk}`,
    got: async () => {
      const d = ((await api("O", "GET", "/admin/departments")).body?.departments || []).find((x) => String(x._id) === W.depts[dk].id);
      return d ? { classes: d.classCount, batches: d.batchCount, teachers: d.teacherCount, students: d.studentCount } : null;
    },
    want: () => (W.depts[dk].deleted ? null : exp.dept(dk)),
  }),
  deptDetail: (dk) => ({
    label: `Dept detail ${dk}`,
    got: async () => {
      const r = await api("O", "GET", `/admin/departments/${W.depts[dk].id}/detail`);
      if (r.status !== 200) return r.status;
      return { classes: r.body.classes.length, batches: r.body.batches.length, teachers: r.body.teachers.length, students: r.body.students.length };
    },
    want: () => (W.depts[dk].deleted ? 404 : exp.dept(dk)),
  }),
  hod: (p) => ({ label: `${p} HOD view`, got: async () => ({ role: await role(p), ...(await overview(p)) }), want: () => exp.hod(p) }),
  fa: (p) => ({ label: `${p} FA view`, got: async () => ({ role: await role(p), ...(await overview(p)) }), want: () => exp.fa(p) }),
  role: (p) => ({ label: `${p} role`, got: () => role(p), want: () => exp.role(p) }),
  cls: (ck) => ({
    label: `Class ${ck}`,
    got: async () => {
      const r = await api("O", "GET", `/admin/batches/${W.classes[ck].id}`);
      if (r.status !== 200) return r.status;
      const b = r.body.batch;
      return { students: b.studentCount, groups: b.groups.length, courses: (b.subjects || []).length, advisor: b.advisorId ? keyOfUid(b.advisorId) : null, department: deptKeyOfId(b.departmentId), archived: !!b.archived };
    },
    want: () => (W.classes[ck].deleted ? 404 : exp.cls(ck)),
  }),
  cards: (p) => ({
    label: `${p} portal cards`,
    got: async () => {
      const bs = (await api(p, "GET", "/teacher/batches")).body?.batches || [];
      return { fa: bs.filter((b) => b.isAdvisor).map((b) => b.name).sort(), subjects: bs.flatMap((b) => (b.teaching || []).filter((t) => t.subjectId).map((t) => `${b.name}·${t.subjectCode}`)).sort() };
    },
    want: () => exp.cards(p),
  }),
  rosters: (ck) => ({
    label: `Rosters ${ck}`,
    got: async () => {
      const b = await Batch.findById(W.classes[ck].id).lean();
      if (!b || b.archived) return {};
      const code = new Map((b.subjects || []).map((s) => [String(s._id), s.subjectCode]));
      const rooms = await StudentGroup.find({ batchId: W.classes[ck].id, kind: { $ne: "group" }, archived: { $ne: true } }).setOptions({ allWorkspaces: true }).lean();
      return Object.fromEntries(rooms.filter((r) => code.has(String(r.subjectId))).map((r) => [code.get(String(r.subjectId)), r.members.length]));
    },
    want: () => exp.rosters(ck),
  }),
  teacher: (p) => ({
    label: `Teachers list ${p}`,
    got: async () => {
      const t = ((await api("O", "GET", "/admin/teachers")).body?.teachers || []).find((x) => x.userId === uid(p));
      return t ? { department: deptKeyOfId(t.departmentId), teaches: t.batches.length, advises: t.advises.length } : null;
    },
    want: () => exp.teacherRow(p),
  }),
  lists: () => ({
    label: "Admin lists",
    got: async () => ({
      students: (await api("O", "GET", "/admin/students")).body?.total,
      groups: ((await api("O", "GET", "/admin/groups")).body?.groups || []).length,
      classes: ((await api("O", "GET", "/admin/batches")).body?.batches || []).map((b) => b.name).sort(),
      departments: ((await api("O", "GET", "/admin/departments")).body?.departments || []).map((d) => d.name).sort(),
    }),
    want: exp.lists,
  }),
  status: (label, r, want) => ({ label, got: async () => r.status, want: () => want }),
};

/* ======================= actions (API call + model update) ======================= */

const strip = (s) => ({ ...(s._id ? { _id: s._id } : {}), teacherId: s.teacherId || "", subject: s.subject, subjectCode: s.subjectCode || "", credits: s.credits ?? null, hoursPerWeek: s.hoursPerWeek ?? null, startDate: s.startDate || null, endDate: s.endDate || null });
async function getSubjects(by, ck) { return (await api(by, "GET", `/admin/batches/${W.classes[ck].id}`)).body?.batch?.subjects || []; }
async function putSubjects(by, ck, rows) { return api(by, "PATCH", `/admin/batches/${W.classes[ck].id}`, { subjects: rows.map(strip) }); }

const A = {
  async createDept(dk) {
    const r = ok(await api("O", "POST", "/admin/departments", { name: dk, code: dk }), `create dept ${dk}`);
    W.depts[dk] = { id: String(r.body.department._id), name: dk, hod: null, deleted: false };
  },
  async setHod(dk, p) {
    ok(await api("O", "PATCH", `/admin/departments/${W.depts[dk].id}`, { hodId: p ? uid(p) : null }), `HOD ${dk}=${p}`);
    W.depts[dk].hod = p || null;
    if (p) W.teachers[p].dept = dk; // backend tags the HOD to the department
  },
  async setTeacherDept(p, dk) {
    ok(await api("O", "PATCH", `/admin/teachers/${uid(p)}/department`, { departmentId: deptId(dk) }), `dept of ${p}`);
    W.teachers[p].dept = dk || null;
  },
  async createGroup(gk, dk, n) {
    const members = newStudents(n);
    const r = ok(await api("O", "POST", "/admin/groups", { name: gk, departmentId: deptId(dk), members }), `create group ${gk}`);
    W.groups[gk] = { id: String(r.body.group._id), dept: dk || null, members: new Set(members.map((m) => m.email)), deleted: false };
    members.forEach((m) => W.dir.set(m.email, { dept: dk || W.dir.get(m.email)?.dept || null }));
    if (dk) members.forEach((m) => (W.dir.get(m.email).dept = dk));
    return members.map((m) => m.email);
  },
  async addMembers(gk, emailsOrN) {
    const list = typeof emailsOrN === "number" ? newStudents(emailsOrN) : emailsOrN.map((e) => ({ name: "", email: e }));
    ok(await api("O", "PATCH", `/admin/groups/${W.groups[gk].id}`, { addMembers: list }), `add to ${gk}`);
    list.forEach((m) => { W.groups[gk].members.add(m.email); if (!W.dir.has(m.email)) W.dir.set(m.email, { dept: null }); });
    return list.map((m) => m.email);
  },
  async removeMembers(gk, emails) {
    ok(await api("O", "PATCH", `/admin/groups/${W.groups[gk].id}`, { removeEmails: emails }), `remove from ${gk}`);
    emails.forEach((e) => W.groups[gk].members.delete(e));
  },
  async deleteGroup(gk) {
    ok(await api("O", "DELETE", `/admin/groups/${W.groups[gk].id}`), `delete ${gk}`);
    W.groups[gk].deleted = true;
    Object.values(W.classes).forEach((c) => (c.groups = c.groups.filter((g) => g !== gk)));
  },
  async addStudents(n) {
    const list = newStudents(n);
    ok(await api("O", "POST", "/admin/students", { students: list }), "add students");
    list.forEach((m) => W.dir.set(m.email, { dept: null }));
    return list.map((m) => m.email);
  },
  async removeStudents(emails) {
    ok(await api("O", "POST", "/admin/students/remove", { emails }), "remove students");
    emails.forEach((e) => { W.dir.delete(e); Object.values(W.groups).forEach((g) => g.members.delete(e)); });
  },
  async createClass(ck, by, dk, gks) {
    const r = ok(await api(by, "POST", "/admin/batches", { name: ck, departmentId: deptId(dk), groupIds: gks.map((g) => W.groups[g].id) }), `create class ${ck}`);
    const dept = by === "O" ? dk || null : hodDepts(by)[0];
    W.classes[ck] = { id: String(r.body.batch._id), name: ck, dept, groups: [...gks], subjects: [], advisor: null, archived: false, deleted: false };
  },
  async setGroups(ck, gks) {
    ok(await api("O", "PATCH", `/admin/batches/${W.classes[ck].id}`, { groupIds: gks.map((g) => W.groups[g].id) }), `groups of ${ck}`);
    W.classes[ck].groups = [...gks];
  },
  async setAdvisor(ck, p, by = "O") {
    ok(await api(by, "PATCH", `/admin/batches/${W.classes[ck].id}`, { advisorId: p ? uid(p) : null }), `advisor ${ck}=${p}`);
    W.classes[ck].advisor = p || null;
  },
  async addSubject(ck, code, p, by = "O", expectStatus = 200) {
    const cur = await getSubjects(by, ck);
    const r = await putSubjects(by, ck, [...cur, { subject: code, subjectCode: code, teacherId: p ? uid(p) : "" }]);
    if (r.status !== expectStatus) throw new Error(`add ${code} on ${ck} by ${by}: HTTP ${r.status} (want ${expectStatus}) ${r.body?.message || ""}`);
    if (r.status === 200) W.classes[ck].subjects.push({ code, teacher: p || "" });
    return r;
  },
  async setSubjectTeacher(ck, code, p, by = "O") {
    const cur = await getSubjects(by, ck);
    ok(await putSubjects(by, ck, cur.map((s) => (s.subjectCode === code ? { ...s, teacherId: p ? uid(p) : "" } : s))), `teacher of ${code}`);
    W.classes[ck].subjects.find((s) => s.code === code).teacher = p || "";
  },
  async removeSubject(ck, code, by = "O") {
    const cur = await getSubjects(by, ck);
    ok(await putSubjects(by, ck, cur.filter((s) => s.subjectCode !== code)), `remove ${code}`);
    W.classes[ck].subjects = W.classes[ck].subjects.filter((s) => s.code !== code);
  },
  async clearSubjects(ck) {
    ok(await putSubjects("O", ck, []), `clear subjects ${ck}`);
    W.classes[ck].subjects = [];
  },
  async archive(ck, on, by = "O") {
    ok(await api(by, "PATCH", `/admin/batches/${W.classes[ck].id}`, { archived: on }), `archive ${ck}=${on}`);
    W.classes[ck].archived = on;
  },
  async moveClass(ck, dk) {
    ok(await api("O", "PATCH", `/admin/batches/${W.classes[ck].id}`, { departmentId: deptId(dk) }), `move ${ck}`);
    const from = W.classes[ck].dept || null, to = dk || null;
    W.classes[ck].dept = to;
    if (from === to) return;
    // Suggested by Claude: mirrors moveClassData — groups + students move with the class,
    // unless the group is also in another active class of the old department
    const shared = new Set(activeClasses().filter((o) => o !== ck && (W.classes[o].dept || null) === from).flatMap((o) => W.classes[o].groups));
    const movable = W.classes[ck].groups.filter((g) => W.groups[g] && !W.groups[g].deleted && (W.groups[g].dept || null) === from && !shared.has(g));
    const sharedEmails = membersOf([...shared]);
    movable.forEach((g) => (W.groups[g].dept = to));
    for (const e of membersOf(movable)) if (!sharedEmails.has(e) && W.dir.has(e) && (W.dir.get(e).dept || null) === from) W.dir.get(e).dept = to;
  },
  async deleteClass(ck) {
    ok(await api("O", "DELETE", `/admin/batches/${W.classes[ck].id}`), `delete ${ck}`);
    W.classes[ck].deleted = true;
  },
  async join(p, dk) {
    const jc = (await api("O", "GET", "/admin/join-code")).body;
    const code = dk ? (jc.departments || []).find((d) => String(d._id) === W.depts[dk].id)?.joinCode : jc.joinCode;
    if (!code) throw new Error(`no join code for ${dk || "institution"}`);
    ok(await api(p, "POST", "/join", { code }), `${p} joins`);
    W.teachers[p] = { inInst: true, dept: dk || null };
  },
  async removeTeacher(p) {
    ok(await api("O", "DELETE", `/admin/teachers/${uid(p)}`), `remove ${p}`);
    W.teachers[p] = { inInst: false, dept: null };
    Object.values(W.classes).forEach((c) => {
      if (c.advisor === p) c.advisor = null;
      c.subjects.forEach((s) => { if (s.teacher === p) s.teacher = ""; });
    });
    Object.values(W.depts).forEach((d) => { if (d.hod === p) d.hod = null; });
  },
  async deleteDept(dk) {
    ok(await api("O", "DELETE", `/admin/departments/${W.depts[dk].id}`), `delete dept ${dk}`);
    W.depts[dk].deleted = true; W.depts[dk].hod = null;
    Object.values(W.teachers).forEach((t) => { if (t.dept === dk) t.dept = null; });
    W.dir.forEach((v) => { if (v.dept === dk) v.dept = null; });
    Object.values(W.groups).forEach((g) => { if (g.dept === dk) g.dept = null; });
    Object.values(W.classes).forEach((c) => { if (c.dept === dk) c.dept = null; });
  },
};

/* ======================= runner ======================= */

const results = [];
const norm = (v) => JSON.stringify(v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
const diff = (got, want) => {
  if (!got || !want || typeof got !== "object" || typeof want !== "object") return `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`;
  return Object.keys({ ...got, ...want }).filter((k) => norm(got[k]) !== norm(want[k])).map((k) => `${k}: got ${JSON.stringify(got[k])}, want ${JSON.stringify(want[k])}`).join("; ");
};
let stopped = false;

async function step(id, title, action, views) {
  if (stopped) return;
  const cur = { id, title, checks: [] };
  const t0 = Date.now();
  try {
    // Suggested by Claude: only an explicit { views } return adds checks (actions may return data such as emails)
    const out = await action();
    const extra = out && Array.isArray(out.views) ? out.views : [];
    for (const v of [...extra, ...views]) {
      const got = await v.got();
      const want = v.want();
      cur.checks.push({ label: v.label, ok: norm(got) === norm(want), detail: norm(got) === norm(want) ? "" : diff(got, want), got, want });
    }
  } catch (e) { cur.error = e.message; }
  cur.ms = Date.now() - t0;
  cur.status = cur.error ? "error" : cur.checks.every((c) => c.ok) ? "pass" : "fail";
  results.push(cur);
  console.log(`${cur.status === "pass" ? "PASS " : cur.status === "fail" ? "FAIL " : "ERROR"} ${id}  ${title}  [${cur.checks.filter((c) => c.ok).length}/${cur.checks.length}]${cur.error ? `  — ${cur.error}` : ""}`);
  cur.checks.filter((c) => !c.ok).forEach((c) => console.log(`        ✗ ${c.label}: ${c.detail}`));
  if (STOP && cur.status !== "pass") stopped = true;
}

/* ======================= the 100 cases ======================= */

async function cases() {
  let g1, g3;
  /* ---- 1. Departments & teachers ---- */
  await step("D001", "Create department CSE", () => A.createDept("CSE"), [V.owner(), V.dept("CSE"), V.deptDetail("CSE"), V.lists()]);
  await step("D002", "Create department ECE", () => A.createDept("ECE"), [V.dept("ECE"), V.dept("CSE"), V.deptDetail("ECE"), V.lists()]);
  await step("D003", "T01 joins CSE", () => A.setTeacherDept("T01", "CSE"), [V.dept("CSE"), V.deptDetail("CSE"), V.teacher("T01"), V.owner()]);
  await step("D004", "T02, T03, T04 join CSE", async () => { for (const t of ["T02", "T03", "T04"]) await A.setTeacherDept(t, "CSE"); }, [V.dept("CSE"), V.deptDetail("CSE"), V.dept("ECE"), V.teacher("T03"), V.owner()]);
  await step("D005", "T05, T06 join ECE", async () => { await A.setTeacherDept("T05", "ECE"); await A.setTeacherDept("T06", "ECE"); }, [V.dept("ECE"), V.deptDetail("ECE"), V.dept("CSE"), V.teacher("T05")]);
  await step("D006", "T01 becomes CSE HOD", () => A.setHod("CSE", "T01"), [V.role("T01"), V.hod("T01"), V.dept("CSE"), V.role("T02")]);
  await step("D007", "T05 becomes ECE HOD", () => A.setHod("ECE", "T05"), [V.role("T05"), V.hod("T05"), V.dept("ECE"), V.hod("T01")]);
  await step("D008", "ECE HOD handed to T07 (no dept → tagged ECE)", () => A.setHod("ECE", "T07"), [V.role("T05"), V.role("T07"), V.hod("T07"), V.dept("ECE"), V.teacher("T07")]);
  await step("D009", "ECE HOD handed back to T05", () => A.setHod("ECE", "T05"), [V.role("T07"), V.hod("T05"), V.dept("ECE"), V.teacher("T07")]);
  await step("D010", "Group G-CSE-1 (10 students, CSE)", async () => { g1 = await A.createGroup("G-CSE-1", "CSE", 10); }, [V.owner(), V.dept("CSE"), V.hod("T01"), V.lists()]);
  await step("D011", "Group G-CSE-2 (8 students, CSE)", () => A.createGroup("G-CSE-2", "CSE", 8), [V.owner(), V.dept("CSE"), V.deptDetail("CSE"), V.hod("T01")]);
  await step("D012", "Group G-ECE-1 (6 students, ECE)", () => A.createGroup("G-ECE-1", "ECE", 6), [V.owner(), V.dept("ECE"), V.hod("T05"), V.dept("CSE")]);

  /* ---- 2. Classes, courses, advisors ---- */
  await step("D013", "HOD T01 creates CSE-A with G-CSE-1", () => A.createClass("CSE-A", "T01", "ECE", ["G-CSE-1"]), [V.hod("T01"), V.dept("CSE"), V.owner(), V.cls("CSE-A"), V.deptDetail("CSE")]);
  await step("D014", "HOD T01 creates CSE-B with G-CSE-2", () => A.createClass("CSE-B", "T01", null, ["G-CSE-2"]), [V.hod("T01"), V.dept("CSE"), V.owner(), V.cls("CSE-B")]);
  await step("D015", "Owner creates ECE-A with G-ECE-1", () => A.createClass("ECE-A", "O", "ECE", ["G-ECE-1"]), [V.owner(), V.dept("ECE"), V.hod("T05"), V.cls("ECE-A"), V.hod("T01")]);
  await step("D016", "HOD adds CS201 (T02) on CSE-A", () => A.addSubject("CSE-A", "CS201", "T02", "T01"), [V.owner(), V.hod("T01"), V.cards("T02"), V.rosters("CSE-A"), V.cls("CSE-A")]);
  await step("D017", "HOD adds CS203 (T03) on CSE-A", () => A.addSubject("CSE-A", "CS203", "T03", "T01"), [V.owner(), V.hod("T01"), V.cards("T03"), V.rosters("CSE-A"), V.dept("CSE")]);
  await step("D018", "HOD adds CS301 (T04) on CSE-B", () => A.addSubject("CSE-B", "CS301", "T04", "T01"), [V.owner(), V.hod("T01"), V.cards("T04"), V.rosters("CSE-B"), V.teacher("T04")]);
  await step("D019", "Owner adds EC101 (T06) on ECE-A", () => A.addSubject("ECE-A", "EC101", "T06"), [V.owner(), V.hod("T05"), V.cards("T06"), V.rosters("ECE-A")]);
  await step("D020", "HOD sets CSE-A advisor = T02", () => A.setAdvisor("CSE-A", "T02", "T01"), [V.role("T02"), V.fa("T02"), V.cards("T02"), V.hod("T01"), V.cls("CSE-A")]);
  await step("D021", "FA T02 adds CS205 (T03)", () => A.addSubject("CSE-A", "CS205", "T03", "T02"), [V.fa("T02"), V.hod("T01"), V.owner(), V.cards("T03"), V.rosters("CSE-A")]);
  await step("D022", "FA T02 adds CS207 taught by self", () => A.addSubject("CSE-A", "CS207", "T02", "T02"), [V.fa("T02"), V.cards("T02"), V.rosters("CSE-A"), V.owner()]);
  await step("D023", "HOD sets CSE-B advisor = T04", () => A.setAdvisor("CSE-B", "T04", "T01"), [V.role("T04"), V.fa("T04"), V.cards("T04"), V.hod("T01")]);
  await step("D024", "Owner sets ECE-A advisor = T06", () => A.setAdvisor("ECE-A", "T06"), [V.role("T06"), V.fa("T06"), V.hod("T05"), V.cards("T06")]);
  await step("D025", "3 students added to G-CSE-1", () => A.addMembers("G-CSE-1", 3), [V.owner(), V.cls("CSE-A"), V.fa("T02"), V.dept("CSE"), V.rosters("CSE-A")]);
  await step("D026", "2 original students taken out of G-CSE-1", () => A.removeMembers("G-CSE-1", g1.slice(0, 2)), [V.cls("CSE-A"), V.fa("T02"), V.rosters("CSE-A"), V.owner(), V.dept("CSE")]);
  await step("D027", "Group G-CSE-3 (5 students, CSE) not in any class", async () => { g3 = await A.createGroup("G-CSE-3", "CSE", 5); }, [V.dept("CSE"), V.hod("T01"), V.owner(), V.cls("CSE-B")]);
  await step("D028", "G-CSE-3 attached to CSE-B", () => A.setGroups("CSE-B", ["G-CSE-2", "G-CSE-3"]), [V.cls("CSE-B"), V.fa("T04"), V.rosters("CSE-B"), V.hod("T01"), V.cards("T04")]);
  await step("D029", "Class OPEN-1 (no department) with G-CSE-3", () => A.createClass("OPEN-1", "O", null, ["G-CSE-3"]), [V.owner(), V.dept("CSE"), V.hod("T01"), V.deptDetail("CSE"), V.cls("OPEN-1")]);
  await step("D030", "Owner adds MA101 (T07, ECE) on OPEN-1", () => A.addSubject("OPEN-1", "MA101", "T07"), [V.owner(), V.hod("T01"), V.cards("T07"), V.rosters("OPEN-1"), V.hod("T05")]);

  /* ---- 3. Role transitions ---- */
  await step("D031", "FA T02 made ECE HOD (tagged ECE)", () => A.setHod("ECE", "T02"), [V.role("T02"), V.role("T05"), V.hod("T02"), V.dept("CSE"), V.dept("ECE")]);
  await step("D032", "ECE HOD back to T05 → T02 drops to FA", () => A.setHod("ECE", "T05"), [V.fa("T02"), V.role("T05"), V.dept("ECE"), V.dept("CSE"), V.teacher("T02")]);
  await step("D033", "T02's department set back to CSE", () => A.setTeacherDept("T02", "CSE"), [V.dept("CSE"), V.dept("ECE"), V.hod("T01"), V.fa("T02"), V.hod("T05")]);
  await step("D034", "CSE HOD handed from T01 to T03", () => A.setHod("CSE", "T03"), [V.role("T01"), V.hod("T03"), V.dept("CSE"), V.cards("T03")]);
  await step("D035", "T01 becomes advisor of OPEN-1", () => A.setAdvisor("OPEN-1", "T01"), [V.fa("T01"), V.cards("T01"), V.hod("T03"), V.cls("OPEN-1")]);
  await step("D036", "CSE HOD back to T01 (HOD beats FA)", () => A.setHod("CSE", "T01"), [V.hod("T01"), V.role("T03"), V.cards("T01"), V.dept("CSE")]);
  await step("D037", "CSE HOD cleared → T01 drops to FA", () => A.setHod("CSE", null), [V.fa("T01"), V.role("T03"), V.dept("CSE"), V.deptDetail("CSE")]);
  await step("D038", "CSE HOD = T01 again", () => A.setHod("CSE", "T01"), [V.hod("T01"), V.dept("CSE"), V.role("T02"), V.fa("T02")]);
  await step("D039", "T01 also ECE HOD (two departments)", () => A.setHod("ECE", "T01"), [V.hod("T01"), V.role("T05"), V.dept("CSE"), V.dept("ECE"), V.teacher("T01")]);
  await step("D040", "ECE HOD cleared (T01 keeps CSE)", () => A.setHod("ECE", null), [V.hod("T01"), V.role("T05"), V.dept("ECE"), V.dept("CSE")]);
  await step("D041", "ECE HOD = T05", () => A.setHod("ECE", "T05"), [V.hod("T05"), V.dept("ECE"), V.hod("T01"), V.role("T06")]);
  await step("D042", "T01's department set back to CSE", () => A.setTeacherDept("T01", "CSE"), [V.dept("CSE"), V.dept("ECE"), V.hod("T01"), V.hod("T05"), V.teacher("T01")]);
  await step("D043", "CSE-B archived", () => A.archive("CSE-B", true), [V.role("T04"), V.owner(), V.hod("T01"), V.cards("T04"), V.dept("CSE")]);
  await step("D044", "CSE-B restored", () => A.archive("CSE-B", false), [V.fa("T04"), V.owner(), V.hod("T01"), V.cards("T04"), V.rosters("CSE-B")]);
  await step("D045", "CSE-B moved to ECE", () => A.moveClass("CSE-B", "ECE"), [V.hod("T01"), V.hod("T05"), V.dept("CSE"), V.dept("ECE"), V.fa("T04")]);
  await step("D046", "CSE-B moved back to CSE", () => A.moveClass("CSE-B", "CSE"), [V.hod("T01"), V.hod("T05"), V.dept("CSE"), V.cls("CSE-B")]);
  await step("D047", "CS201 moved from T02 to T08 (no dept)", () => A.setSubjectTeacher("CSE-A", "CS201", "T08"), [V.cards("T02"), V.cards("T08"), V.hod("T01"), V.rosters("CSE-A"), V.fa("T02")]);
  await step("D048", "CS203 removed from CSE-A", () => A.removeSubject("CSE-A", "CS203"), [V.owner(), V.fa("T02"), V.cards("T03"), V.hod("T01"), V.rosters("CSE-A")]);
  await step("D049", "CS209 added with no teacher", () => A.addSubject("CSE-A", "CS209", null), [V.owner(), V.fa("T02"), V.rosters("CSE-A"), V.cls("CSE-A")]);
  await step("D050", "CS209 given to T03", () => A.setSubjectTeacher("CSE-A", "CS209", "T03"), [V.cards("T03"), V.rosters("CSE-A"), V.fa("T02"), V.teacher("T03")]);

  /* ---- 4. Students moving ---- */
  let loose;
  await step("D051", "4 students added to the directory only", async () => { loose = await A.addStudents(4); }, [V.owner(), V.dept("CSE"), V.hod("T01"), V.lists(), V.fa("T02")]);
  await step("D052", "2 of them join G-ECE-1", () => A.addMembers("G-ECE-1", loose.slice(0, 2)), [V.dept("ECE"), V.hod("T05"), V.cls("ECE-A"), V.fa("T06"), V.rosters("ECE-A")]);
  await step("D053", "A G-CSE-1 student removed from the institution", () => A.removeStudents([g1[5]]), [V.owner(), V.cls("CSE-A"), V.fa("T02"), V.dept("CSE"), V.rosters("CSE-A")]);
  await step("D054", "A G-CSE-3 student (in CSE-B and OPEN-1) removed", () => A.removeStudents([g3[0]]), [V.cls("CSE-B"), V.cls("OPEN-1"), V.fa("T04"), V.rosters("CSE-B"), V.rosters("OPEN-1")]);
  await step("D055", "Group G-ECE-2 (4, ECE) attached to ECE-A", async () => { await A.createGroup("G-ECE-2", "ECE", 4); await A.setGroups("ECE-A", ["G-ECE-1", "G-ECE-2"]); }, [V.cls("ECE-A"), V.fa("T06"), V.dept("ECE"), V.hod("T05"), V.rosters("ECE-A")]);
  await step("D056", "G-ECE-1 detached from ECE-A", () => A.setGroups("ECE-A", ["G-ECE-2"]), [V.cls("ECE-A"), V.fa("T06"), V.rosters("ECE-A"), V.dept("ECE"), V.hod("T05")]);
  await step("D057", "A student moves G-CSE-2 → G-CSE-1", async () => { const e = [...W.groups["G-CSE-2"].members][0]; await A.removeMembers("G-CSE-2", [e]); await A.addMembers("G-CSE-1", [e]); }, [V.cls("CSE-A"), V.cls("CSE-B"), V.rosters("CSE-A"), V.rosters("CSE-B"), V.fa("T04")]);
  await step("D058", "G-ECE-1 deleted", () => A.deleteGroup("G-ECE-1"), [V.owner(), V.dept("ECE"), V.hod("T05"), V.deptDetail("ECE"), V.lists()]);
  await step("D059", "One new student in both G-CSE-1 and G-ECE-2", async () => { const [e] = await A.addMembers("G-CSE-1", 1); await A.addMembers("G-ECE-2", [e]); }, [V.owner(), V.cls("CSE-A"), V.cls("ECE-A"), V.dept("CSE"), V.dept("ECE")]);
  await step("D060", "Class CSE-C with G-CSE-1 + G-CSE-2 (overlap counted once)", () => A.createClass("CSE-C", "T01", null, ["G-CSE-1", "G-CSE-2"]), [V.cls("CSE-C"), V.owner(), V.hod("T01"), V.dept("CSE")]);
  await step("D061", "CS401 (T09, no dept) on CSE-C by Owner", () => A.addSubject("CSE-C", "CS401", "T09"), [V.cards("T09"), V.rosters("CSE-C"), V.hod("T01"), V.owner()]);
  await step("D062", "CSE-C advisor = T03", () => A.setAdvisor("CSE-C", "T03"), [V.fa("T03"), V.cards("T03"), V.hod("T01"), V.cls("CSE-C")]);
  await step("D063", "CSE-C archived", () => A.archive("CSE-C", true), [V.role("T03"), V.cards("T09"), V.owner(), V.hod("T01"), V.cards("T03")]);
  await step("D064", "CSE-C deleted", () => A.deleteClass("CSE-C"), [V.owner(), V.dept("CSE"), V.role("T03"), V.lists()]);
  await step("D065", "3 students added to G-CSE-2", () => A.addMembers("G-CSE-2", 3), [V.cls("CSE-B"), V.fa("T04"), V.hod("T01"), V.dept("CSE"), V.rosters("CSE-B")]);

  /* ---- 5. Teachers joining and leaving ---- */
  await step("D066", "X1 joins with the CSE department code", () => A.join("X1", "CSE"), [V.owner(), V.dept("CSE"), V.hod("T01"), V.teacher("X1")]);
  await step("D067", "X2 joins with the institution code", () => A.join("X2", null), [V.owner(), V.dept("CSE"), V.teacher("X2"), V.hod("T01")]);
  await step("D068", "X3 joins with the ECE department code", () => A.join("X3", "ECE"), [V.owner(), V.dept("ECE"), V.hod("T05"), V.teacher("X3")]);
  await step("D069", "HOD gives X1 CS211 on CSE-A", () => A.addSubject("CSE-A", "CS211", "X1", "T01"), [V.cards("X1"), V.fa("T02"), V.rosters("CSE-A"), V.owner(), V.teacher("X1")]);
  await step("D070", "HOD can't give X2 (no dept) a course", () => A.addSubject("CSE-A", "CS213", "X2", "T01", 400), [V.owner(), V.cards("X2"), V.fa("T02"), V.hod("T01")]);
  await step("D071", "X2 tagged CSE, then HOD gives CS213", async () => { await A.setTeacherDept("X2", "CSE"); await A.addSubject("CSE-A", "CS213", "X2", "T01"); }, [V.cards("X2"), V.dept("CSE"), V.hod("T01"), V.rosters("CSE-A")]);
  await step("D072", "FA T02 can't give X3 (ECE) a course", () => A.addSubject("CSE-A", "CS215", "X3", "T02", 400), [V.fa("T02"), V.cards("X3"), V.owner(), V.cls("CSE-A")]);
  await step("D073", "FA T02 gives T04 (CSE) CS215", () => A.addSubject("CSE-A", "CS215", "T04", "T02"), [V.cards("T04"), V.fa("T02"), V.fa("T04"), V.rosters("CSE-A"), V.owner()]);
  await step("D074", "X1 removed from the institution", () => A.removeTeacher("X1"), [V.owner(), V.dept("CSE"), V.cls("CSE-A"), V.cards("X1"), V.hod("T01")]);
  await step("D075", "T04 removed (FA of CSE-B, two courses)", () => A.removeTeacher("T04"), [V.role("T04"), V.cls("CSE-B"), V.owner(), V.hod("T01"), V.rosters("CSE-A")]);
  await step("D076", "T05 removed (ECE HOD)", () => A.removeTeacher("T05"), [V.role("T05"), V.dept("ECE"), V.deptDetail("ECE"), V.owner()]);
  await step("D077", "T06 (FA of ECE-A) becomes ECE HOD", () => A.setHod("ECE", "T06"), [V.hod("T06"), V.dept("ECE"), V.cards("T06"), V.cls("ECE-A")]);
  await step("D078", "T06 removed", () => A.removeTeacher("T06"), [V.role("T06"), V.cls("ECE-A"), V.dept("ECE"), V.owner(), V.rosters("ECE-A")]);
  await step("D079", "X3 becomes ECE HOD", () => A.setHod("ECE", "X3"), [V.hod("X3"), V.dept("ECE"), V.deptDetail("ECE"), V.teacher("X3")]);
  await step("D080", "HOD X3 makes self advisor of ECE-A", () => A.setAdvisor("ECE-A", "X3", "X3"), [V.hod("X3"), V.cards("X3"), V.cls("ECE-A"), V.teacher("X3")]);

  /* ---- 6. Departments restructured ---- */
  await step("D081", "Create department MECH", () => A.createDept("MECH"), [V.owner(), V.dept("MECH"), V.deptDetail("MECH"), V.lists()]);
  await step("D082", "T07 moves ECE → MECH", () => A.setTeacherDept("T07", "MECH"), [V.dept("ECE"), V.dept("MECH"), V.hod("T01"), V.hod("X3"), V.teacher("T07")]);
  await step("D083", "T07 becomes MECH HOD", () => A.setHod("MECH", "T07"), [V.hod("T07"), V.dept("MECH"), V.cards("T07"), V.role("T08")]);
  await step("D084", "Group G-MECH-1 (7, MECH)", () => A.createGroup("G-MECH-1", "MECH", 7), [V.hod("T07"), V.dept("MECH"), V.owner(), V.deptDetail("MECH")]);
  await step("D085", "HOD T07 creates MECH-A with G-MECH-1", () => A.createClass("MECH-A", "T07", null, ["G-MECH-1"]), [V.hod("T07"), V.dept("MECH"), V.owner(), V.cls("MECH-A")]);
  await step("D086", "HOD T07 adds ME101 taught by self", () => A.addSubject("MECH-A", "ME101", "T07", "T07"), [V.cards("T07"), V.hod("T07"), V.owner(), V.rosters("MECH-A")]);
  await step("D087", "HOD T07 can't give T08 (no dept) a course", () => A.addSubject("MECH-A", "ME103", "T08", "T07", 400), [V.hod("T07"), V.cards("T08"), V.cls("MECH-A"), V.owner()]);
  await step("D088", "OPEN-1 moved into MECH", () => A.moveClass("OPEN-1", "MECH"), [V.hod("T01"), V.hod("T07"), V.dept("CSE"), V.dept("MECH"), V.cls("OPEN-1")]);
  await step("D089", "Department ECE deleted", () => A.deleteDept("ECE"), [V.role("X3"), V.cls("ECE-A"), V.lists(), V.teacher("X3"), V.owner()]);
  await step("D090", "ECE-A moved into CSE", () => A.moveClass("ECE-A", "CSE"), [V.hod("T01"), V.dept("CSE"), V.fa("X3"), V.cls("ECE-A")]);
  await step("D091", "Department MECH deleted", () => A.deleteDept("MECH"), [V.role("T07"), V.cls("OPEN-1"), V.hod("T01"), V.dept("CSE"), V.lists()]);
  await step("D092", "ECE-A archived", () => A.archive("ECE-A", true), [V.role("X3"), V.owner(), V.hod("T01"), V.cards("X3")]);

  /* ---- 7. Wind-down ---- */
  await step("D093", "ECE-A restored", () => A.archive("ECE-A", false), [V.fa("X3"), V.hod("T01"), V.owner(), V.rosters("ECE-A")]);
  await step("D094", "MECH-A deleted", () => A.deleteClass("MECH-A"), [V.owner(), V.cards("T07"), V.lists(), V.cls("MECH-A")]);
  await step("D095", "G-MECH-1 deleted", () => A.deleteGroup("G-MECH-1"), [V.owner(), V.lists(), V.hod("T01"), V.dept("CSE")]);
  await step("D096", "All courses removed from CSE-B", () => A.clearSubjects("CSE-B"), [V.owner(), V.hod("T01"), V.cls("CSE-B"), V.rosters("CSE-B")]);
  await step("D097", "T02 removed (FA of CSE-A, teaches CS207)", () => A.removeTeacher("T02"), [V.role("T02"), V.cls("CSE-A"), V.cards("T02"), V.hod("T01"), V.owner()]);
  await step("D098", "CSE HOD cleared → T01 is FA of OPEN-1 only", () => A.setHod("CSE", null), [V.fa("T01"), V.dept("CSE"), V.deptDetail("CSE"), V.cards("T01")]);
  await step("D099", "T01 removed", () => A.removeTeacher("T01"), [V.role("T01"), V.cls("OPEN-1"), V.dept("CSE"), V.owner(), V.teacher("T01")]);
  await step("D100", "Final sweep: every class, roster and list", () => ({ views: [
    ...activeClasses().map((ck) => V.cls(ck)), ...activeClasses().map((ck) => V.rosters(ck)),
  ] }), [V.owner(), V.dept("CSE"), V.deptDetail("CSE"), V.lists()]);
}

/* ======================= main ======================= */

async function main() {
  // Suggested by Claude: own API instance on the TEST database (never the dev server / real DB)
  const testApi = await startTestApi();
  BASE = testApi.base;
  console.log(`Synexis data-flow tests → test DB "${TEST_DB}" (API ${BASE})\n`);
  try {
    await seed();
    await cases();
  } finally {
    if (KEEP) console.log(`\nKept QA institution "Synexis QA ${C.tag}" (${C.iid}).`);
    else await cleanup().catch((e) => console.log("cleanup failed:", e.message));
  }
  const n = (s) => results.filter((r) => r.status === s).length;
  const checks = results.flatMap((r) => r.checks);
  console.log(`\n${n("pass")} passed, ${n("fail")} failed, ${n("error")} errors (of ${results.length} cases, ${checks.filter((c) => c.ok).length}/${checks.length} checks)`);
  fs.writeFileSync(path.join(HERE, "dataFlowResults.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 2));
  fs.writeFileSync(path.join(HERE, "dataFlowResults.md"), [
    `# Data-flow results ${new Date().toISOString()}`, "", `${n("pass")} pass · ${n("fail")} fail · ${n("error")} error`, "",
    "| Case | Result | Checks | Failed views |", "| --- | --- | --- | --- |",
    ...results.map((r) => `| ${r.id} ${r.title} | ${r.status} | ${r.checks.filter((c) => c.ok).length}/${r.checks.length} | ${[r.error, ...r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.detail}`)].filter(Boolean).join("<br>").replace(/\|/g, "/")} |`),
  ].join("\n"));
  await mongoose.disconnect();
  process.exit(n("pass") === results.length ? 0 : 1);
}

main().catch(async (e) => { console.error("Test run failed:", e.message); await cleanup().catch(() => {}); process.exit(2); });
