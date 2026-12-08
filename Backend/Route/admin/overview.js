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

/* ---------------- Me / overview ---------------- */

router.get("/admin/me", wrap(async (req, res) => {
  const { institution, role } = req.admin;
  const settings = await InstitutionSettings.findOne({ institutionId: institution._id }).select("branding").lean();
  res.json({
    success: true,
    user: { _id: req.dbUser._id, name: req.dbUser.name, email: req.dbUser.email, profilePicture: req.dbUser.profilePicture },
    institution: { _id: institution._id, name: institution.name },
    role: { _id: role._id, key: role.key, name: role.name },
    permissions: role.permissions,
    branding: settings?.branding || null,
  });
}));

router.get("/admin/overview", can("dashboard.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const bFilter = hodScope ? hodScope.batchFilter : batchScope(req);
  const [batches, allowedTeachers] = await Promise.all([
    Batch.find({ ...bFilter, archived: false }).select("-students").lean(),
    req.admin.isAdvisorOnly || req.admin.isHodOnly ? scopedTeacherSet(req) : null,
  ]);
  const faGroupIds = req.admin.isAdvisorOnly ? [...new Set(batches.flatMap((b) => (b.groupIds || []).map(String)))] : null;
  const [students, groups, pendingInvites, adminCount] = await Promise.all([
    req.admin.isAdvisorOnly
      ? (faGroupIds.length
          ? StudentGroup.find({ _id: { $in: faGroupIds } }).select("members.email").lean().then((gs) => new Set(gs.flatMap((g) => (g.members || []).map((m) => m.email))).size)
          : Promise.resolve(0))
      : hodScope
        ? InstitutionStudent.countDocuments({
            institutionId: institution._id,
            $or: [
              { departmentId: { $in: hodScope.dids } },
              ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
            ],
          })
        : InstitutionStudent.countDocuments({ institutionId: institution._id }),
    req.admin.isAdvisorOnly
      ? Promise.resolve(faGroupIds.length)
      : hodScope
        ? Promise.resolve(hodScope.groupIds.length)
        : StudentGroup.countDocuments({ ownerId: instOwner(institution._id), kind: "group" }),
    req.admin.perms.has("teachers.manage")
      ? TeacherInvite.countDocuments({ institutionId: institution._id, status: "pending" })
      : Promise.resolve(0),
    AdminMember.countDocuments({ institutionId: institution._id }),
  ]);
  res.json({
    success: true,
    stats: {
      teachers: allowedTeachers ? allowedTeachers.size : institution.teachers.length,
      students,
      groups,
      batches: batches.length,
      pendingInvites,
      admins: adminCount + institution.admins.length,
      batchesWithoutAdvisor: batches.filter((b) => !b.advisorId).length,
    },
    recentBatches: batches.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, groups: b.groupIds.length, teachers: b.teacherIds.length, advisorId: b.advisorId })),
  });
}));


export default router;
