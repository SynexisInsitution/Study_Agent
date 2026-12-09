import User from "../models/user.js";
import { Institution } from "../models/institution.js";
import { invalidateUserCache } from "../middleware/requireRole.js";
import { invalidateTeacherPolicy } from "./teacherPolicy.js";
import { invalidateWorkspaceCache } from "./workspaceContext.js";

/**
 * Suggested by Claude: one place that adds a teacher to an institution.
 * Used by invite accept (email link + notification bell), join codes and join-request approval.
 * - Adds { userId, name, email, departmentId } to institution.teachers if missing.
 * - If already a member with no department, fills in departmentId.
 * - First institution becomes the user's default; caches are cleared.
 */
export async function addTeacherToInstitution(institutionId, user, departmentId = null) {
  const uid = String(user._id);
  const dep = departmentId ? String(departmentId) : null;
  const pushed = await Institution.updateOne(
    { _id: institutionId, "teachers.userId": { $ne: uid } },
    { $push: { teachers: { userId: uid, name: user.name || "", email: user.email, departmentId: dep, joinedAt: new Date() } } }
  );
  if (!pushed.modifiedCount && dep) {
    await Institution.updateOne(
      { _id: institutionId, teachers: { $elemMatch: { userId: uid, departmentId: null } } },
      { $set: { "teachers.$.departmentId": dep } }
    );
  }
  if (!user.institutionId) await User.updateOne({ _id: user._id }, { institutionId });
  invalidateUserCache(uid);
  invalidateTeacherPolicy(uid);
  invalidateWorkspaceCache(uid);
  return { added: !!pushed.modifiedCount };
}
