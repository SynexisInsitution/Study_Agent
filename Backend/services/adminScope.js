import StudentGroup from "../models/studentGroup.js";
import { Batch, InstitutionStudent, instOwner } from "../models/adminConfig.js";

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
      ? { ...tenant(req), departmentId: { $in: req.admin.hodDeptIds || [] } }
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
  if (!institutionTeacherIds(req).includes(String(userId))) return false;
  if (!req.admin.isAdvisorOnly) return true;
  const batches = await advisorBatches(req);
  return String(userId) === String(req.dbUser._id) || batches.some((b) => b.teacherIds.includes(String(userId)));
}
