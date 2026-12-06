import User from "../models/user.js";
import { Institution } from "../models/institution.js";
import { AdminRole, InstitutionSettings, InstitutionStudent, TEACHER_ROLES } from "../models/adminConfig.js";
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
  const have = await AdminRole.find({ institutionId, scope: "teacher" }).select("key name").lean();
  const keys = new Set(have.map((r) => r.key));
  const missing = TEACHER_ROLES.filter((r) => !keys.has(r.key));
  if (missing.length)
    await AdminRole.insertMany(missing.map((r) => ({ ...r, institutionId, system: true, scope: "teacher" })), { ordered: false }).catch(() => {});
  if (have.some((r) => r.key === "restricted_teacher" && r.name === "Restricted teacher")) {
    await AdminRole.updateOne({ institutionId, scope: "teacher", key: "restricted_teacher", name: "Restricted teacher" }, { $set: { name: "Subject teacher" } }).catch(() => {});
  }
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
    const inst = await Institution.findById(ws).select("name teachers admins").lean();
    const member = inst?.teachers.find((t) => t.userId === uid);
    if (inst && member) {
      await seedTeacherRoles(inst._id);
      const role =
        (member.roleId && (await AdminRole.findOne({ _id: member.roleId, institutionId: inst._id, scope: "teacher" }).lean())) ||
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
      // institution owners/admins using the teacher app inside their own institution: full access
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
