import User from "../models/user.js";
import { Institution } from "../models/institution.js";
import { AdminRole, Batch, InstitutionSettings, InstitutionStudent, TEACHER_ROLES } from "../models/adminConfig.js";
import { currentWorkspace } from "./workspaceContext.js";

/**
 * Teacher policy: institution teachers are limited by their teacher role;
 * independent teachers (and institution owners) can do everything.
 * Cached 60s per user; call invalidateTeacherPolicy() after role changes.
 */
const cache = new Map();
const TTL = 60_000;
export const invalidateTeacherPolicy = (userId) => {
  if (!userId) return cache.clear();
  for (const k of cache.keys()) if (k.startsWith(`${userId}|`)) cache.delete(k);
};

export async function seedTeacherRoles(institutionId) {
  const have = await AdminRole.find({ institutionId, scope: "teacher" }).select("_id key name").lean();
  const keys = new Set(have.map((r) => r.key));
  const missing = TEACHER_ROLES.filter((r) => !keys.has(r.key));
  if (missing.length)
    await AdminRole.insertMany(missing.map((r) => ({ ...r, institutionId, system: true, scope: "teacher" })), { ordered: false }).catch(() => {});
  for (const k of ["restricted_teacher", "hod_teacher"]) {
    const oldRole = have.find((r) => r.key === k);
    if (oldRole) {
      await Institution.updateOne(
        { _id: institutionId },
        { $set: { "teachers.$[t].roleId": null } },
        { arrayFilters: [{ "t.roleId": String(oldRole._id) }] }
      ).catch(() => {});
      await AdminRole.deleteOne({ _id: oldRole._id, institutionId, scope: "teacher" }).catch(() => {});
    }
  }
  await AdminRole.updateOne(
    { institutionId, scope: "teacher", key: "teacher", system: true },
    { $addToSet: { permissions: "classrooms.create" }, $set: { description: "Creates classrooms and groups; students join classrooms through groups." } }
  ).catch(() => {});
}

/**
 * Policy for the teacher in a workspace (defaults to the request's current workspace).
 * Personal workspace → independent (everything allowed, Synexis branding).
 */
export async function getTeacherPolicy(userId, ws = currentWorkspace()) {
  const uid = String(userId);
  const key = `${uid}|${ws || "personal"}`;
  const hit = cache.get(key);
  if (hit && hit.at > Date.now() - TTL) return hit.value;

  let value = { independent: true, workspace: "personal", institution: null, role: null, permissions: null, branding: null };
  if (ws) {
    const [inst, advisedBatches] = await Promise.all([
      Institution.findById(ws).select("name teachers admins").lean(),
      Batch.find({ institutionId: ws, archived: false, advisorId: uid }).select("_id").lean(),
    ]);
    const isAdvisor = advisedBatches.length > 0;
    const member = inst?.teachers.find((t) => t.userId === uid);
    if (inst && member) {
      await seedTeacherRoles(inst._id);
      const role =
        (member.roleId && (await AdminRole.findOne({ _id: member.roleId, institutionId: inst._id, scope: "teacher" }).lean())) ||
        (isAdvisor && (await AdminRole.findOne({ institutionId: inst._id, scope: "teacher", key: "faculty_advisor_teacher" }).lean())) ||
        (await AdminRole.findOne({ institutionId: inst._id, scope: "teacher", key: "teacher" }).lean());
      const settings = await InstitutionSettings.findOne({ institutionId: inst._id }).select("branding").lean();
      value = {
        independent: false,
        workspace: String(inst._id),
        institution: { _id: String(inst._id), name: inst.name },
        role: role ? { _id: String(role._id), name: role.name } : null,
        permissions: role?.permissions || [],
        branding: settings?.branding || null,
      };
    } else if (inst && inst.admins.includes(uid)) {
      const settings = await InstitutionSettings.findOne({ institutionId: inst._id }).select("branding").lean();
      value = { independent: true, workspace: String(inst._id), institution: { _id: String(inst._id), name: inst.name }, role: { _id: "owner", name: "Owner" }, permissions: null, branding: settings?.branding || null };
    }
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}

export const teacherCan = (policy, perm) => policy.independent || policy.permissions.includes(perm);

/** Emails not in the institution student list (empty for independent teachers or with students.external). */
export async function externalEmails(policy, emails) {
  if (teacherCan(policy, "students.external") || !emails.length) return [];
  const found = await InstitutionStudent.find({ institutionId: policy.institution._id, email: { $in: emails } }).select("email").lean();
  const ok = new Set(found.map((s) => s.email));
  return emails.filter((e) => !ok.has(e));
}
