import User from "../models/user.js";
import { Institution } from "../models/institution.js";
import { AdminRole, Department, InstitutionSettings, InstitutionStudent, TEACHER_ROLES } from "../models/adminConfig.js";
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
  await AdminRole.updateOne(
    { institutionId, scope: "teacher", key: "teacher", system: true },
    { $pull: { permissions: "classrooms.create" }, $set: { description: "Manages groups and assigned classrooms; only HODs create new classrooms." } }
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

  let value = { independent: true, workspace: "personal", institution: null, role: null, permissions: null, branding: null, isHod: false, hodDepartments: [] };
  if (ws) {
    const [inst, hodDepts] = await Promise.all([
      Institution.findById(ws).select("name teachers admins").lean(),
      Department.find({ institutionId: ws, hodId: uid }).select("_id name code durationYears").lean(),
    ]);
    const hodDepartments = hodDepts.map((d) => ({ _id: String(d._id), name: d.name, code: d.code || "", durationYears: d.durationYears || 4 }));
    const isHod = hodDepartments.length > 0;
    const member = inst?.teachers.find((t) => t.userId === uid);
    if (inst && member) {
      await seedTeacherRoles(inst._id);
      const role =
        (member.roleId && (await AdminRole.findOne({ _id: member.roleId, institutionId: inst._id, scope: "teacher" }).lean())) ||
        (isHod && (await AdminRole.findOne({ institutionId: inst._id, scope: "teacher", key: "hod_teacher" }).lean())) ||
        (await AdminRole.findOne({ institutionId: inst._id, scope: "teacher", key: "teacher" }).lean());
      const settings = await InstitutionSettings.findOne({ institutionId: inst._id }).select("branding").lean();
      const basePerms = (role?.permissions || []).filter((p) => p !== "classrooms.create");
      const permissions = isHod ? [...new Set([...basePerms, "classrooms.create"])] : basePerms;
      value = {
        independent: false,
        workspace: String(inst._id),
        institution: { _id: String(inst._id), name: inst.name },
        role: role ? { _id: String(role._id), name: role.name } : null,
        permissions,
        branding: settings?.branding || null,
        isHod,
        hodDepartments,
      };
    } else if (inst && inst.admins.includes(uid)) {
      // institution owners/admins using the teacher app inside their own institution: full access
      const [settings, allDepts] = await Promise.all([
        InstitutionSettings.findOne({ institutionId: inst._id }).select("branding").lean(),
        Department.find({ institutionId: inst._id }).select("_id name code durationYears").lean(),
      ]);
      const adminDepts = allDepts.map((d) => ({ _id: String(d._id), name: d.name, code: d.code || "", durationYears: d.durationYears || 4 }));
      value = { independent: true, workspace: String(inst._id), institution: { _id: String(inst._id), name: inst.name }, role: { _id: "owner", name: "Owner" }, permissions: null, branding: settings?.branding || null, isHod: isHod || adminDepts.length > 0, hodDepartments: hodDepartments.length ? hodDepartments : adminDepts };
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
