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

/* ---------------- Chat ---------------- */

router.get("/admin/channels", can("chat.use"), wrap(async (req, res) => {
  const iid = req.admin.institutionId;
  if (!(await AdminChannel.exists({ institutionId: iid, kind: "staff" })))
    await AdminChannel.create({ institutionId: iid, name: "Staff room", kind: "staff" });
  const q = { institutionId: iid };
  if (req.admin.isAdvisorOnly || req.admin.isHodOnly) {
    const mine = await Batch.find(await resolveBatchScope(req)).select("_id").lean();
    q.$or = [{ kind: "staff" }, { batchId: { $in: mine.map((b) => b._id) } }];
  }
  const channels = await AdminChannel.find(q).sort({ lastMessageAt: -1, createdAt: 1 }).lean();
  res.json({ success: true, channels });
}));

router.post("/admin/channels", can("chat.use"), wrap(async (req, res) => {
  const { name, batchId } = req.body || {};
  if (batchId) {
    if (!isId(batchId)) return fail(res, 400, "Bad batch");
    const batch = await Batch.findOne({ ...(await resolveBatchScope(req)), _id: batchId }).lean();
    if (!batch) return fail(res, 404, "Batch not found");
    const ch = await AdminChannel.findOneAndUpdate(
      { institutionId: req.admin.institutionId, batchId },
      { $setOnInsert: { name: batch.name, kind: "batch" } },
      { returnDocument: "after", upsert: true }
    );
    return res.json({ success: true, channel: ch });
  }
  if (!String(name || "").trim()) return fail(res, 400, "Name required");
  const ch = await AdminChannel.create({ institutionId: req.admin.institutionId, name, kind: "staff" });
  res.status(201).json({ success: true, channel: ch });
}));

async function loadChannel(req, res) {
  if (!isId(req.params.id)) return fail(res, 400, "Bad id"), null;
  const ch = await AdminChannel.findOne({ _id: req.params.id, institutionId: req.admin.institutionId }).lean();
  if (!ch) return fail(res, 404, "Channel not found"), null;
  if (req.admin.isAdvisorOnly && ch.kind === "batch" && !(await Batch.exists({ ...batchScope(req), _id: ch.batchId })))
    return fail(res, 403, "No access"), null;
  return ch;
}

router.get("/admin/channels/:id/messages", can("chat.use"), wrap(async (req, res) => {
  const ch = await loadChannel(req, res);
  if (!ch) return;
  const q = { channelId: ch._id };
  if (req.query.after && !isNaN(Date.parse(req.query.after))) q.createdAt = { $gt: new Date(req.query.after) };
  const messages = await AdminMessage.find(q).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, messages: messages.reverse() });
}));

router.post("/admin/channels/:id/messages", can("chat.use"), wrap(async (req, res) => {
  const ch = await loadChannel(req, res);
  if (!ch) return;
  const text = String(req.body?.text || "").trim();
  if (!text) return fail(res, 400, "Message is empty");
  const msg = await AdminMessage.create({ channelId: ch._id, senderId: String(req.dbUser._id), senderName: req.dbUser.name, text: text.slice(0, 4000) });
  AdminChannel.updateOne({ _id: ch._id }, { lastMessageAt: msg.createdAt }).catch(() => {});
  res.status(201).json({ success: true, message: msg });
}));


export default router;
