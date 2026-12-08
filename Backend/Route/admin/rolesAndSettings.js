import express from "express";
import mongoose from "mongoose";
import User from "../../models/user.js";
import StudentGroup from "../../models/studentGroup.js";
import { Institution, TeacherInvite } from "../../models/institution.js";
import {
  PERMISSIONS, SYSTEM_ROLES, DEFAULT_TEMPLATES,
  AdminRole, AdminMember, Batch, Department, InstitutionSettings, AdminChannel, AdminMessage, InstitutionStudent, instOwner,
  JoinRequest, BatchAnnouncement, TEACHER_PERMISSIONS, TeacherCode, AdminAiChat,
} from "../../models/adminConfig.js";
import ClassDocAssignment from "../../models/classDocAssignment.js";
import { invalidateUserCache, requireRole } from "../../middleware/requireRole.js";
import { hashToken, newToken, INVITE_TTL_DAYS } from "../../services/inviteService.js";
import { sendTeacherInviteEmail } from "../../services/emailService.js";
import { getTeacherPolicy, invalidateTeacherPolicy, seedTeacherRoles } from "../../services/teacherPolicy.js";
import { computeUsage, rangeFrom } from "../../services/usageService.js";
import { currentWorkspace, invalidateWorkspaceCache } from "../../services/workspaceContext.js";
import { syncAssignedClassrooms, subjectOfFiles } from "../../services/assignedClasses.js";
import EvaluationSession from "../../evaluation/evaluationSession.js";
import ChatSession from "../../models/chatSession.js";
import UserFile from "../../models/userFile.js";
import { model as aiModel } from "../chat/chatbotGraph.js";
import { lfConfig } from "../../services/langfuse.js";
import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";
import VivaAssignment from "../../evaluation/vivaAssignment.js";
import { Homework, HomeworkSubmission } from "../../models/homework.js";
import { tenant, batchFilter, institutionTeacherIds, canSeeStudent, canSeeTeacher } from "../../services/adminScope.js";
import {
  fail, wrap, isId, EMAIL_RE, ensureSeed, adminContext, can, batchScope, instClassroomsQuery,
  scopedTeacherSet, cleanStudents, addToDirectory, scopedGroupIds, hodScopeData, resolveBatchScope,
  teacherSet, validGroupIds, withGroups, pct, mean, batchEmails, batchPerformance, subjectBreakdown,
  syncInstitutionalRoles,
} from "./shared.js";

const router = express.Router();

/* ---------------- Roles & admin access (RBAC) ---------------- */

const scopeOf = (req) => (req.query.scope === "teacher" || req.body?.scope === "teacher" ? "teacher" : "admin");
const scopeQ = (scope) => (scope === "teacher" ? "teacher" : { $ne: "teacher" });

router.get("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const scope = scopeOf(req);
  const iid = req.admin.institutionId;
  await syncInstitutionalRoles(iid);
  const roles = await AdminRole.find({ institutionId: iid, scope: scopeQ(scope) }).sort({ system: -1, name: 1 }).lean();
  let byRole = {};
  if (scope === "teacher") {
    const inst = await Institution.findById(iid).select("teachers").lean();
    const def = roles.find((r) => r.key === "teacher");
    (inst?.teachers || []).forEach((t) => { const k = t.roleId || (def ? String(def._id) : ""); byRole[k] = (byRole[k] || 0) + 1; });
  } else {
    const counts = await AdminMember.aggregate([{ $match: { institutionId: iid } }, { $group: { _id: "$roleId", n: { $sum: 1 } } }]);
    byRole = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  }
  res.json({
    success: true,
    roles: roles.map((r) => ({ ...r, members: byRole[String(r._id)] || 0 })),
    permissions: scope === "teacher" ? TEACHER_PERMISSIONS : PERMISSIONS,
  });
}));

const cleanPerms = (p = [], scope = "admin") => [...new Set(p)].filter((x) => (scope === "teacher" ? TEACHER_PERMISSIONS : PERMISSIONS).includes(x));

router.post("/admin/roles", can("roles.manage"), wrap(async (req, res) => {
  const { name, description = "", permissions = [] } = req.body || {};
  if (!String(name || "").trim()) return fail(res, 400, "Name is required");
  const key = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
  const scope = scopeOf(req);
  const role = await AdminRole.create({ institutionId: req.admin.institutionId, key, name, description, scope, permissions: cleanPerms(permissions, scope) });
  res.status(201).json({ success: true, role });
}));

router.patch("/admin/roles/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const role = await AdminRole.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!role) return fail(res, 404, "Role not found");
  if (role.key === "owner") return fail(res, 400, "The Owner role can't be changed");
  const { name, description, permissions } = req.body || {};
  if (name !== undefined && !role.system) role.name = name;
  if (description !== undefined) role.description = description;
  if (permissions !== undefined) role.permissions = cleanPerms(permissions, role.scope);
  await role.save();
  if (role.scope === "teacher") invalidateTeacherPolicy();
  res.json({ success: true, role });
}));

router.delete("/admin/roles/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  const role = await AdminRole.findOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  if (!role) return fail(res, 404, "Role not found");
  if (role.system) return fail(res, 400, "Built-in roles can't be deleted");
  if (await AdminMember.exists({ roleId: role._id })) return fail(res, 400, "Move members off this role first");
  if (role.scope === "teacher") {
    await Institution.updateOne({ _id: req.admin.institutionId }, { $set: { "teachers.$[t].roleId": null } }, { arrayFilters: [{ "t.roleId": String(role._id) }] });
    invalidateTeacherPolicy();
  }
  await role.deleteOne();
  res.json({ success: true });
}));

router.get("/admin/members", can("roles.manage"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  await syncInstitutionalRoles(iid);
  const [members, owners] = await Promise.all([
    AdminMember.find({ institutionId: iid }).populate("roleId", "name key").sort({ createdAt: -1 }).lean(),
    User.find({ _id: { $in: req.admin.institution.admins } }).select("name email profilePicture").lean(),
  ]);
  res.json({ success: true, members, owners });
}));

router.post("/admin/members", can("roles.manage"), wrap(async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const { roleId } = req.body || {};
  if (!EMAIL_RE.test(email)) return fail(res, 400, "Valid email required");
  if (!isId(roleId) || !(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId, scope: { $ne: "teacher" } })))
    return fail(res, 400, "Pick a role");
  const existing = await User.findOne({ email }).select("_id").lean();
  const member = await AdminMember.create({
    institutionId: req.admin.institutionId, email, roleId, userId: existing ? String(existing._id) : null,
    addedBy: String(req.dbUser._id),
  });
  res.status(201).json({ success: true, member });
}));

router.patch("/admin/members/:id", can("roles.manage"), wrap(async (req, res) => {
  const { roleId } = req.body || {};
  if (!isId(req.params.id) || !isId(roleId)) return fail(res, 400, "Bad id");
  if (!(await AdminRole.exists({ _id: roleId, institutionId: req.admin.institutionId, scope: { $ne: "teacher" } }))) return fail(res, 400, "Unknown role");
  await AdminMember.updateOne({ _id: req.params.id, institutionId: req.admin.institutionId }, { roleId });
  res.json({ success: true });
}));

router.delete("/admin/members/:id", can("roles.manage"), wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id");
  await AdminMember.deleteOne({ _id: req.params.id, institutionId: req.admin.institutionId });
  res.json({ success: true });
}));

/* ---------------- Settings: branding / email / templates / integrations ---------------- */

const SECTION_PERM = { branding: "branding.manage", email: "email.manage", templates: "email.manage", integrations: "integrations.manage" };

router.get("/admin/settings", wrap(async (req, res) => {
  const s = await InstitutionSettings.findOne({ institutionId: req.admin.institutionId }).lean();
  const out = {};
  for (const [k, perm] of Object.entries(SECTION_PERM)) if (req.admin.perms.has(perm)) out[k] = s?.[k];
  res.json({ success: true, settings: out });
}));

router.patch("/admin/settings/:section", wrap(async (req, res) => {
  const { section } = req.params;
  const perm = SECTION_PERM[section];
  if (!perm) return fail(res, 404, "Unknown section");
  if (!req.admin.perms.has(perm)) return fail(res, 403, "Your role can't do this");
  const body = req.body || {};
  let update;
  if (section === "templates") {
    if (!Array.isArray(body.templates)) return fail(res, 400, "templates array required");
    const keys = new Set();
    update = {
      templates: body.templates.filter((t) => t?.key && !keys.has(String(t.key)) && keys.add(String(t.key))).map((t) => ({
        key: String(t.key), name: String(t.name || t.key), subject: String(t.subject || ""),
        html: String(t.html || ""), enabled: t.enabled !== false,
      })),
    };
  } else {
    const allowed = Object.keys(InstitutionSettings.schema.path(section)?.schema?.paths || InstitutionSettings.schema.obj[section] || {});
    update = {};
    for (const [k, v] of Object.entries(body)) if (allowed.includes(k)) update[`${section}.${k}`] = v;
  }
  const s = await InstitutionSettings.findOneAndUpdate(
    { institutionId: req.admin.institutionId }, { $set: update }, { returnDocument: "after", upsert: true }
  ).lean();
  res.json({ success: true, [section]: s[section] });
}));


export default router;
