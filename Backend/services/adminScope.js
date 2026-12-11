import StudentGroup from "../models/studentGroup.js";
import { Batch, Department, InstitutionStudent, instOwner } from "../models/adminConfig.js";

/**
 * Row-level access rules for the admin panel, in one place.
 *
 * MongoDB has no database-level RLS, so every admin query is filtered through
 * these helpers instead of trusting ids from the client:
 *   • tenant:  everything is limited to req.admin.institutionId
 *   • advisor: a Faculty Advisor only sees batches they advise, the groups in
 *              those batches, the students in those groups and the teachers of those batches
 * req.admin is set by adminContext in adminRoutes.js.
 */

export const tenant = (req) => ({ institutionId: req.admin.institutionId });

export const batchFilter = (req) =>
  req.admin.isAdvisorOnly
    ? { ...tenant(req), advisorId: String(req.dbUser._id) }
    : req.admin.isHodOnly
      // Suggested by Claude: HOD = their department's classes + any class they advise (any department).
      // $and (not $or) so callers can still add their own $or.
      ? { ...tenant(req), $and: [{ $or: [{ departmentId: { $in: req.admin.hodDeptIds || [] } }, { advisorId: String(req.dbUser._id) }] }] }
      : tenant(req);

export const institutionTeacherIds = (req) => req.admin.institution.teachers.map((t) => t.userId);

async function advisorBatches(req) {
  return Batch.find(batchFilter(req)).select("groupIds teacherIds").lean();
}

/** Can this admin user see the student with this email? */
export async function canSeeStudent(req, email) {
  if (req.admin.isAdvisorOnly) {
    const ids = (await advisorBatches(req)).flatMap((b) => b.groupIds);
    return !!(await StudentGroup.exists({ _id: { $in: ids }, "members.email": email }));
  }
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return false;
    if (await InstitutionStudent.exists({ ...tenant(req), email, departmentId: { $in: dids } })) return true;
    const ids = (await advisorBatches(req)).flatMap((b) => b.groupIds);
    return !!(await StudentGroup.exists({
      $or: [
        { ownerId: instOwner(req.admin.institutionId), kind: "group", departmentId: { $in: dids }, "members.email": email },
        ...(ids.length ? [{ _id: { $in: ids }, "members.email": email }] : []),
      ],
    }));
  }
  if (await InstitutionStudent.exists({ ...tenant(req), email })) return true;
  return !!(await StudentGroup.exists({
    $or: [{ ownerId: instOwner(req.admin.institutionId) }, { ownerId: { $in: institutionTeacherIds(req) }, workspaceId: String(req.admin.institutionId) }],
    "members.email": email,
  }));
}

/** Can this admin user see this teacher? */
export async function canSeeTeacher(req, userId) {
  const uid = String(userId);
  if (!institutionTeacherIds(req).includes(uid)) return false;
  if (uid === String(req.dbUser._id)) return true;
  if (req.admin.isAdvisorOnly) {
    const batches = await Batch.find(batchFilter(req)).select("advisorId teacherIds subjects.teacherId").lean();
    return batches.some((b) =>
      b.advisorId === uid ||
      (b.teacherIds || []).includes(uid) ||
      (b.subjects || []).some((s) => String(s.teacherId || "") === uid)
    );
  }
  if (req.admin.isHodOnly) {
    const dids = req.admin.hodDeptIds || [];
    if (!dids.length) return false;
    const t = req.admin.institution.teachers.find((x) => x.userId === uid);
    if (t?.departmentId && dids.includes(String(t.departmentId))) return true;
    // Suggested by Claude: teachers of a class this HOD advises (in any department)
    if (await Batch.exists({ ...tenant(req), archived: false, advisorId: String(req.dbUser._id), $or: [{ teacherIds: uid }, { "subjects.teacherId": uid }] })) return true;
    if (await Department.exists({ ...tenant(req), _id: { $in: dids }, hodId: uid })) return true;
    // Suggested by Claude: also count un-departmented classes linked to this department's groups (same as the class list)
    const deptGroupIds = (await StudentGroup.find({ ownerId: instOwner(req.admin.institutionId), kind: "group", departmentId: { $in: dids } }).select("_id").lean()).map((g) => String(g._id));
    return !!(await Batch.exists({
      ...tenant(req),
      archived: false,
      $and: [
        { $or: [{ departmentId: { $in: dids } }, ...(deptGroupIds.length ? [{ departmentId: { $in: [null, ""] }, groupIds: { $in: deptGroupIds } }] : [])] },
        { $or: [{ advisorId: uid }, { teacherIds: uid }, { "subjects.teacherId": uid }] },
      ],
    }));
  }
  return true;
}
