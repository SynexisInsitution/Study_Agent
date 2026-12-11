import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createTestEnv } from "./testEnv.js";

import User from "../models/user.js";
import { Institution } from "../models/institution.js";
import {
  Department,
  Batch,
  InstitutionStudent,
  AdminMember,
  AdminRole,
  JoinRequest,
  instOwner,
} from "../models/adminConfig.js";
import StudentGroup from "../models/studentGroup.js";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import VivaAssignment from "../evaluation/vivaAssignment.js";
import EvaluationSession from "../evaluation/evaluationSession.js";
import { Homework, HomeworkSubmission } from "../models/homework.js";
import { invalidateWorkspaceCache } from "../services/workspaceContext.js";

const NO_CACHE = { "Cache-Control": "no-cache" };

describe("A-to-Z Admin / HOD / FA / Teacher / Student / Viva Data Sync", () => {
  let env;

  before(async () => {
    env = await createTestEnv();
  });

  after(async () => {
    await env.close();
  });

  beforeEach(async () => {
    await env.resetDb();
  });

  async function seedBaseInstitution() {
    const owner = await User.create({
      name: "Admin Owner",
      email: "owner@inst.edu",
      role: "institution_admin",
      googleId: "g-owner",
    });
    const hodTeacher = await User.create({
      name: "Dr. HOD",
      email: "hod@inst.edu",
      role: "teacher",
      googleId: "g-hod",
    });
    const teacherA = await User.create({
      name: "Prof. Alice",
      email: "alice@inst.edu",
      role: "teacher",
      googleId: "g-alice",
    });
    const teacherB = await User.create({
      name: "Prof. Bob",
      email: "bob@inst.edu",
      role: "teacher",
      googleId: "g-bob",
    });
    const student1 = await User.create({
      name: "Student One",
      email: "s1@inst.edu",
      role: "student",
      googleId: "g-s1",
    });
    const student2 = await User.create({
      name: "Student Two",
      email: "s2@inst.edu",
      role: "student",
      googleId: "g-s2",
    });

    const inst = await Institution.create({
      name: "Test Institute",
      ownerId: String(owner._id),
      admins: [String(owner._id)],
      teachers: [
        { userId: String(hodTeacher._id), email: hodTeacher.email, name: hodTeacher.name, joinedAt: new Date() },
        { userId: String(teacherA._id), email: teacherA.email, name: teacherA.name, joinedAt: new Date() },
        { userId: String(teacherB._id), email: teacherB.email, name: teacherB.name, joinedAt: new Date() },
      ],
    });
    owner.institutionId = inst._id;
    await owner.save();

    [owner, hodTeacher, teacherA, teacherB, student1, student2].forEach((u) =>
      invalidateWorkspaceCache(String(u._id))
    );

    return { owner, hodTeacher, teacherA, teacherB, student1, student2, inst, iid: String(inst._id) };
  }

  async function createClassWithSubjects(owner, iid, { subjects = [], ...body }) {
    const res = await env.api("/admin/batches", {
      method: "POST",
      user: owner,
      workspace: iid,
      body,
    });
    assert.equal(res.status, 201);
    const batchId = String(res.data.batch._id);
    if (!subjects.length) return res.data.batch;
    const patch = await env.api(`/admin/batches/${batchId}`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { subjects },
    });
    assert.equal(patch.status, 200);
    return patch.data.batch;
  }

  it("1. Department & HOD: creation, role sync, HOD-scoped overview, and department deletion cleanup", async () => {
    const { owner, hodTeacher, teacherA, teacherB, inst, iid } = await seedBaseInstitution();

    // Create CSE department with Dr. HOD
    const cseRes = await env.api("/admin/departments", {
      method: "POST",
      user: owner,
      workspace: iid,
      body: { name: "Computer Science", code: "CSE", durationYears: 4, hodId: String(hodTeacher._id) },
    });
    assert.equal(cseRes.status, 201);
    const cseId = String(cseRes.data.department._id);

    // Create ECE department with no HOD yet
    const eceRes = await env.api("/admin/departments", {
      method: "POST",
      user: owner,
      workspace: iid,
      body: { name: "Electronics", code: "ECE", durationYears: 4 },
    });
    assert.equal(eceRes.status, 201);
    const eceId = String(eceRes.data.department._id);

    // Assign teacherA to CSE, teacherB to ECE
    await env.api(`/admin/teachers/${teacherA._id}/department`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { departmentId: cseId },
    });
    await env.api(`/admin/teachers/${teacherB._id}/department`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { departmentId: eceId },
    });

    // Verify HOD got AdminMember + teachers[].departmentId synced
    const updatedInst = await Institution.findById(iid).lean();
    const hodEntry = updatedInst.teachers.find((t) => t.userId === String(hodTeacher._id));
    assert.equal(String(hodEntry.departmentId), cseId);

    const hodRole = await AdminRole.findOne({ institutionId: iid, key: "hod" }).lean();
    assert.ok(hodRole);
    const hodMember = await AdminMember.findOne({ institutionId: iid, userId: String(hodTeacher._id), roleId: hodRole._id }).lean();
    assert.ok(hodMember, "HOD should receive AdminMember for hod role");

    // Seed 1 student in CSE and 1 in ECE
    await InstitutionStudent.create([
      { institutionId: iid, email: "cse1@inst.edu", name: "CSE Student", departmentId: cseId, status: "active" },
      { institutionId: iid, email: "ece1@inst.edu", name: "ECE Student", departmentId: eceId, status: "active" },
    ]);

    // Owner overview sees all 3 teachers and 2 students
    const ownerOv = await env.api("/admin/overview", { user: owner, workspace: iid });
    assert.equal(ownerOv.status, 200);
    assert.equal(ownerOv.data.stats.teachers, 3);
    assert.equal(ownerOv.data.stats.students, 2);

    // HOD overview sees ONLY CSE teachers (hodTeacher + teacherA = 2) and ONLY CSE students (1)
    const hodOv = await env.api("/admin/overview", { user: hodTeacher, workspace: iid });
    assert.equal(hodOv.status, 200);
    assert.equal(hodOv.data.stats.teachers, 2);
    assert.equal(hodOv.data.stats.students, 1);

    // Delete CSE department -> clears departmentId on teachers, students, groups, batches & removes HOD role
    const delDept = await env.api(`/admin/departments/${cseId}`, {
      method: "DELETE",
      user: owner,
      workspace: iid,
    });
    assert.equal(delDept.status, 200);

    const cseStu = await InstitutionStudent.findOne({ institutionId: iid, email: "cse1@inst.edu" }).lean();
    assert.equal(cseStu.departmentId, null);
    const afterInst = await Institution.findById(iid).lean();
    assert.equal(afterInst.teachers.find((t) => t.userId === String(teacherA._id)).departmentId, null);
  });

  it("2. Groups, Students & Join Requests: syncs to Teacher Classrooms, Teacher Overview, and Student Overview", async () => {
    const { owner, teacherA, student1, student2, iid } = await seedBaseInstitution();

    const dept = await Department.create({ institutionId: iid, name: "AI & DS", code: "AIDS" });

    // Create group with student1
    const grpRes = await env.api("/admin/groups", {
      method: "POST",
      user: owner,
      workspace: iid,
      body: {
        name: "AIDS-2026",
        departmentId: String(dept._id),
        year: 2,
        members: [{ email: student1.email, name: student1.name, rollNo: "R01" }],
      },
    });
    assert.equal(grpRes.status, 201);
    const groupId = String(grpRes.data.group._id);

    // Create batch/class with 1 subject taught by teacherA linked to groupId
    const batch = await createClassWithSubjects(owner, iid, {
      name: "AIDS Sem 4",
      code: "AIDS-S4",
      departmentId: String(dept._id),
      groupIds: [groupId],
      subjects: [{ subject: "Machine Learning", subjectCode: "ML401", teacherId: String(teacherA._id) }],
    });
    const batchId = String(batch._id);

    // Verify Teacher Overview reflects the new classroom + 1 student
    const tOv1 = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv1.status, 200);
    assert.equal(tOv1.data.classrooms.length, 1);
    assert.equal(tOv1.data.classrooms[0].students, 1);
    assert.equal(tOv1.data.kpis.students, 1);

    // Verify Student1 Overview sees the classroom
    const s1Ov1 = await env.api("/student/overview", { user: student1, workspace: iid, headers: NO_CACHE });
    assert.equal(s1Ov1.status, 200);
    assert.equal(s1Ov1.data.classrooms.length, 1);

    // Add student2 to the group via PATCH /admin/groups/:id
    const patchGrp = await env.api(`/admin/groups/${groupId}`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { addMembers: [{ email: student2.email, name: student2.name, rollNo: "R02" }] },
    });
    assert.equal(patchGrp.status, 200);

    // Teacher Overview & Student2 Overview immediately reflect student2
    const tOv2 = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv2.data.classrooms[0].students, 2);
    const s2Ov = await env.api("/student/overview", { user: student2, workspace: iid, headers: NO_CACHE });
    assert.equal(s2Ov.data.classrooms.length, 1);

    // Approve a pending JoinRequest for student3 -> adds to InstitutionStudent, group, dept, and classroom
    const jr = await JoinRequest.create({
      institutionId: iid,
      userId: "u-s3",
      email: "s3@inst.edu",
      name: "Student Three",
      role: "student",
      status: "pending",
    });
    const jrRes = await env.api("/admin/join-requests/decide", {
      method: "POST",
      user: owner,
      workspace: iid,
      body: { ids: [String(jr._id)], decision: "approve", groupId },
    });
    assert.equal(jrRes.status, 200);

    const s3Dir = await InstitutionStudent.findOne({ institutionId: iid, email: "s3@inst.edu" }).lean();
    assert.equal(String(s3Dir.departmentId), String(dept._id));

    const tOv3 = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv3.data.classrooms[0].students, 3);

    // Remove student2 via POST /admin/students/remove -> removes from directory, group, and classroom
    const rmRes = await env.api("/admin/students/remove", {
      method: "POST",
      user: owner,
      workspace: iid,
      body: { emails: [student2.email] },
    });
    assert.equal(rmRes.status, 200);

    const tOv4 = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv4.data.classrooms[0].students, 2);
    const s2OvAfter = await env.api("/student/overview", { user: student2, workspace: iid, headers: NO_CACHE });
    assert.equal(s2OvAfter.data.classrooms.length, 0);

    // Delete group -> pulls from Batch.groupIds and resyncs teacher classroom to 0 students
    const delGrp = await env.api(`/admin/groups/${groupId}`, {
      method: "DELETE",
      user: owner,
      workspace: iid,
    });
    assert.equal(delGrp.status, 200);
    const batchAfter = await Batch.findById(batchId).lean();
    assert.equal(batchAfter.groupIds.length, 0);
    const tOv5 = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv5.data.classrooms[0].students, 0);
  });

  it("3. Classes, Subjects, Teachers & Advisors: swaps archive old classroom, sync FA role & scope, detach teacher", async () => {
    const { owner, teacherA, teacherB, student1, iid } = await seedBaseInstitution();

    const grp = await StudentGroup.create({
      ownerId: instOwner(iid),
      kind: "group",
      name: "Batch-A",
      members: [{ email: student1.email, name: student1.name }],
    });

    const batch = await createClassWithSubjects(owner, iid, {
      name: "CS-101",
      advisorId: String(teacherA._id),
      groupIds: [String(grp._id)],
      subjects: [{ subject: "Algorithms", teacherId: String(teacherA._id) }],
    });
    const batchId = String(batch._id);
    const subjId = String(batch.subjects[0]._id);

    // teacherA is FA -> can access /admin/overview scoped to CS-101
    const faOv = await env.api("/admin/overview", { user: teacherA, workspace: iid });
    assert.equal(faOv.status, 200);
    assert.equal(faOv.data.stats.batches, 1);

    // Reassign subject to teacherB and advisor to teacherB via PATCH /admin/batches/:id
    const patchBatch = await env.api(`/admin/batches/${batchId}`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: {
        advisorId: String(teacherB._id),
        subjects: [{ _id: subjId, subject: "Algorithms", teacherId: String(teacherB._id) }],
      },
    });
    assert.equal(patchBatch.status, 200);

    // teacherA's classroom should now be archived, teacherB's should be active
    const tAOv = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tAOv.data.classrooms.length, 0);
    const tBOv = await env.api("/teacher/overview", { user: teacherB, workspace: iid, headers: NO_CACHE });
    assert.equal(tBOv.data.classrooms.length, 1);

    // teacherA should no longer have FA admin access; teacherB should
    const faAAfter = await env.api("/admin/overview", { user: teacherA, workspace: iid });
    assert.equal(faAAfter.status, 403);
    const faBAfter = await env.api("/admin/overview", { user: teacherB, workspace: iid });
    assert.equal(faBAfter.status, 200);

    // Detach teacherB -> removes from institution & archives classroom
    const detachRes = await env.api(`/admin/teachers/${teacherB._id}`, {
      method: "DELETE",
      user: owner,
      workspace: iid,
    });
    assert.equal(detachRes.status, 200);
    const instAfter = await Institution.findById(iid).lean();
    assert.equal(instAfter.teachers.some((t) => t.userId === String(teacherB._id)), false);
  });

  it("4. Viva, Homework, Docs & Overview Sync: updates Student, Teacher, and Admin views together", async () => {
    const { owner, teacherA, student1, iid } = await seedBaseInstitution();

    const grp = await StudentGroup.create({
      ownerId: instOwner(iid),
      kind: "group",
      name: "Viva-Group",
      members: [{ email: student1.email, name: student1.name }],
    });
    await InstitutionStudent.create({
      institutionId: iid,
      email: student1.email,
      name: student1.name,
      status: "active",
    });

    const batch = await createClassWithSubjects(owner, iid, {
      name: "DSA Class",
      groupIds: [String(grp._id)],
      subjects: [{ subject: "Data Structures", teacherId: String(teacherA._id) }],
    });
    const batchId = String(batch._id);

    // Find teacherA's synced classroom
    const classroom = await StudentGroup.findOne({ ownerId: String(teacherA._id), batchId, archived: { $ne: true } }).lean();
    assert.ok(classroom);
    const classId = String(classroom._id);

    // Teacher uploads doc + assigns to classroom + creates VivaAssignment + Homework
    const file = await UserFile.create({
      userId: String(teacherA._id),
      workspaceId: iid,
      fileName: "Trees.pdf",
      s3Key: "test/trees.pdf",
      fileSize: 1024,
      assignedTo: [student1.email],
    });
    await ClassDocAssignment.create({
      groupId: classId,
      fileId: String(file._id),
      teacherId: String(teacherA._id),
      assignedBy: String(teacherA._id),
    });
    const viva = await VivaAssignment.create({
      ownerId: String(teacherA._id),
      workspaceId: iid,
      fileId: String(file._id),
      title: "Trees Viva",
      sectionTitle: "Binary Trees",
      count: 2,
      difficulty: "medium",
      groupIds: [classId],
      studentEmails: [student1.email],
    });
    const hw = await Homework.create({
      ownerId: String(teacherA._id),
      workspaceId: iid,
      title: "Tree Traversal HW",
      maxMarks: 100,
      groupIds: [classId],
      studentEmails: [student1.email],
    });

    // Before completion: Student Overview shows 1 pending viva + 1 pending homework, Student Docs shows Trees.pdf
    const sOvBefore = await env.api("/student/overview", { user: student1, workspace: iid, headers: NO_CACHE });
    assert.equal(sOvBefore.status, 200);
    assert.equal(sOvBefore.data.assignments.length, 2);
    assert.equal(sOvBefore.data.assignments.find((a) => a.kind === "viva").status, "pending");
    assert.equal(sOvBefore.data.assignments.find((a) => a.kind === "homework").status, "pending");

    const sDocs = await env.api("/student/docs", { user: student1, workspace: iid, headers: NO_CACHE });
    assert.equal(sDocs.status, 200);
    assert.ok(sDocs.data.docs.some((d) => d.fileName === "Trees.pdf"));

    // Student completes Viva (16/20 = 80%) and submits Homework (90/100 graded)
    const completedAt = new Date();
    await EvaluationSession.create({
      userId: String(student1._id),
      userEmail: student1.email,
      workspaceId: iid,
      assignmentId: String(viva._id),
      fileId: String(file._id),
      status: "completed",
      totalScore: 16,
      maxScore: 20,
      completedAt,
      questions: [
        { topicTitle: "BST", parentTopic: "Binary Trees", question: "Q1", score: 8, answeredAt: completedAt },
        { topicTitle: "AVL", parentTopic: "Binary Trees", question: "Q2", score: 8, answeredAt: completedAt },
      ],
    });
    await HomeworkSubmission.create({
      homeworkId: String(hw._id),
      email: student1.email,
      userId: String(student1._id),
      text: "My solution",
      marks: 90,
      submittedAt: completedAt,
      gradedAt: completedAt,
    });

    // 1) Student Overview reflects completed viva (80%) & graded homework (90%)
    const sOvAfter = await env.api("/student/overview", { user: student1, workspace: iid, headers: NO_CACHE });
    const vivaRow = sOvAfter.data.assignments.find((a) => a.kind === "viva");
    const hwRow = sOvAfter.data.assignments.find((a) => a.kind === "homework");
    assert.equal(vivaRow.status, "completed");
    assert.equal(vivaRow.pct, 80);
    assert.equal(hwRow.status, "graded");
    assert.equal(hwRow.pct, 90);

    // 2) Student Results reflects completed viva
    const sResults = await env.api("/student/results", { user: student1, workspace: iid });
    assert.equal(sResults.status, 200);
    assert.equal(sResults.data.vivas.length, 1);
    assert.equal(sResults.data.vivas[0].pct, 80);

    // 3) Teacher Overview reflects viva score, completion=100%, daily engagement > 0, and topics
    const tOv = await env.api("/teacher/overview", { user: teacherA, workspace: iid, headers: NO_CACHE });
    assert.equal(tOv.status, 200);
    assert.equal(tOv.data.classrooms[0].avgScore, 80);
    assert.equal(tOv.data.classrooms[0].completion, 100);
    assert.equal(tOv.data.topStudents[0].vivas, 1);
    assert.equal(tOv.data.topStudents[0].avgScore, 80);
    const todayEng = tOv.data.daily[tOv.data.daily.length - 1];
    assert.equal(todayEng.vivas, 1);

    // 4) Admin Student Detail reflects viva & homework stats
    const aStu = await env.api(`/admin/students/${encodeURIComponent(student1.email)}/detail`, {
      user: owner,
      workspace: iid,
    });
    assert.equal(aStu.status, 200);
    assert.equal(aStu.data.stats.vivasCompleted, 1);
    assert.equal(aStu.data.stats.vivaAvg, 80);
    assert.equal(aStu.data.stats.homeworkSubmitted, 1);

    // 5) Admin Batch Performance reflects viva avg 80%
    const aBatchPerf = await env.api(`/admin/batches/${batchId}/performance`, {
      user: owner,
      workspace: iid,
    });
    assert.equal(aBatchPerf.status, 200);
    assert.equal(aBatchPerf.data.summary.avg, 80);
    assert.equal(aBatchPerf.data.summary.vivas, 1);
  });

  it("5. Fixed Sync Edge Cases: teacher batch removal, student rename, teacher dept change, and HOD scoped removal", async () => {
    const { owner, hodTeacher, teacherA, student1, iid } = await seedBaseInstitution();

    const dept1 = await Department.create({ institutionId: iid, name: "Dept 1", hodId: String(hodTeacher._id) });
    const dept2 = await Department.create({ institutionId: iid, name: "Dept 2" });
    await Institution.updateOne(
      { _id: iid, "teachers.userId": String(hodTeacher._id) },
      { $set: { "teachers.$.departmentId": String(dept1._id) } }
    );
    const grp = await StudentGroup.create({
      ownerId: instOwner(iid),
      kind: "group",
      name: "Gap-Group",
      departmentId: String(dept1._id),
      members: [{ email: student1.email, name: "Old Name" }],
    });
    const grp2 = await StudentGroup.create({
      ownerId: instOwner(iid),
      kind: "group",
      name: "Other-Dept-Group",
      departmentId: String(dept2._id),
      members: [{ email: student1.email, name: "Old Name" }],
    });
    await InstitutionStudent.create({
      institutionId: iid,
      email: student1.email,
      name: "Old Name",
      departmentId: String(dept1._id),
      status: "active",
    });

    await createClassWithSubjects(owner, iid, {
      name: "Gap Class",
      departmentId: String(dept1._id),
      advisorId: String(teacherA._id),
      groupIds: [String(grp._id)],
      subjects: [{ subject: "Physics", teacherId: String(teacherA._id) }],
    });

    // Fix A: PUT /admin/teachers/:userId/batches with [] clears teacherIds, advisorId, subjects[].teacherId, archives classroom, and syncs FA role
    await env.api(`/admin/teachers/${teacherA._id}/batches`, {
      method: "PUT",
      user: owner,
      workspace: iid,
      body: { batchIds: [] },
    });
    const activeClassroomStillThere = await StudentGroup.findOne({ ownerId: String(teacherA._id), archived: { $ne: true } }).lean();
    assert.equal(activeClassroomStillThere, null, "Classroom should be archived when teacher is removed from all batches");
    const faRole = await AdminRole.findOne({ institutionId: iid, key: "faculty_advisor" }).lean();
    const faMember = faRole ? await AdminMember.findOne({ institutionId: iid, userId: String(teacherA._id), roleId: faRole._id }).lean() : null;
    assert.equal(faMember, null, "FA AdminMember should be cleared when advisorId is cleared");

    // Fix B: PATCH /admin/students/:email updates InstitutionStudent.name AND StudentGroup.members[].name
    await env.api(`/admin/students/${encodeURIComponent(student1.email)}`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { name: "New Name" },
    });
    const grpAfter = await StudentGroup.findById(grp._id).lean();
    assert.equal(grpAfter.members[0].name, "New Name", "StudentGroup.members[].name should sync with PATCH /admin/students/:email");

    // Fix D: HOD removing student1 from Dept 1 pulls from Dept 1 group, but preserves InstitutionStudent since student1 is still in Dept 2 group
    const hodRm = await env.api("/admin/students/remove", {
      method: "POST",
      user: hodTeacher,
      workspace: iid,
      body: { emails: [student1.email] },
    });
    assert.equal(hodRm.status, 200);
    const grp1AfterRm = await StudentGroup.findById(grp._id).lean();
    const grp2AfterRm = await StudentGroup.findById(grp2._id).lean();
    const dirAfterRm = await InstitutionStudent.findOne({ institutionId: iid, email: student1.email }).lean();
    assert.equal(grp1AfterRm.members.length, 0, "Removed from HOD's department group");
    assert.equal(grp2AfterRm.members.length, 1, "Kept in other department's group");
    assert.ok(dirAfterRm, "InstitutionStudent preserved while student remains in another department's group");

    // Fix C: PATCH /admin/teachers/:userId/department clears previous Department.hodId & syncs HOD role
    await env.api(`/admin/teachers/${hodTeacher._id}/department`, {
      method: "PATCH",
      user: owner,
      workspace: iid,
      body: { departmentId: String(dept2._id) },
    });
    const dept1After = await Department.findById(dept1._id).lean();
    assert.equal(dept1After.hodId, null, "Previous Department.hodId should be cleared when teacher moves departments");
  });
});
