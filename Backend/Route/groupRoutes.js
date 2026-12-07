import express from "express";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { syncDocAccess } from "./teacherDocRoutes.js";
import { notify, actorName } from "../services/notify.js";
import mongoose from "mongoose";
import StudentGroup from "../models/studentGroup.js";
import { pageParams, pageMeta } from "../middleware/paginate.js";
import Notification from "../models/notification.js";
import { ROUNDS_ENABLED } from "../services/features.js";
import { getTeacherPolicy, teacherCan, externalEmails } from "../services/teacherPolicy.js";
import { Batch, Department, instOwner } from "../models/adminConfig.js";
import { Institution } from "../models/institution.js";
import { currentWorkspace } from "../services/workspaceContext.js";

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_MEMBERS = 2000;

/**
 * Normalise + validate an incoming members array.
 * Returns { members, invalid } — duplicates (by email) are dropped silently,
 * invalid emails are reported back so the client can highlight them.
 */
function cleanMembers(raw) {
  if (!Array.isArray(raw)) return { members: [], invalid: [] };
  const seen = new Set();
  const members = [];
  const invalid = [];
  raw.forEach((m, i) => {
    const email = String(m?.email ?? "").trim().toLowerCase();
    const name = String(m?.name ?? "").trim().slice(0, 120);
    if (!email && !name) return; // blank row
    if (!EMAIL_RE.test(email)) { invalid.push({ row: i + 1, email, name }); return; }
    if (seen.has(email)) return;
    seen.add(email);
    members.push({ name, email });
  });
  return { members, invalid };
}

const isId = (id) => mongoose.Types.ObjectId.isValid(id);

// Institution teachers are limited by their teacher role (Admin → Roles & access → Teacher roles).
const DENY = {
  "classrooms.create": "Your institution doesn't allow you to create classrooms",
  "classrooms.delete": "Your institution doesn't allow you to delete classrooms",
  "groups.manage": "Your institution doesn't allow you to manage groups",
  "classrooms.direct": "Add students to a group and link the group to this classroom",
};
async function policyCheck(req, res, perms = [], newEmails = []) {
  const policy = await getTeacherPolicy(req.user.userId);
  const missing = perms.find((p) => !teacherCan(policy, p));
  if (missing) { res.status(403).json({ success: false, message: DENY[missing], permission: missing }); return false; }
  const ext = await externalEmails(policy, newEmails);
  if (ext.length) {
    res.status(403).json({ success: false, message: `${ext.length} email(s) aren't in your institution's student list`, external: ext, permission: "students.external" });
    return false;
  }
  return true;
}

async function hodBatchQuery(userId) {
  const ws = currentWorkspace();
  if (!ws) return null;
  const uid = String(userId);
  const [depts, inst] = await Promise.all([
    Department.find({ institutionId: ws, hodId: uid }).select("_id").lean(),
    Institution.findById(ws).select("admins").lean(),
  ]);
  const isAdmin = (inst?.admins || []).map(String).includes(uid);
  if (isAdmin) return { ownerId: instOwner(ws), kind: "group" };
  const hodDeptIds = depts.map((d) => String(d._id));
  const teachingClasses = await Batch.find({
    institutionId: ws,
    archived: false,
    $or: [
      { teacherIds: uid },
      { advisorId: uid },
      { "subjects.teacherId": uid },
      ...(hodDeptIds.length ? [{ departmentId: { $in: hodDeptIds } }] : []),
    ],
  }).select("groupIds").lean();
  const teachingGroupIds = [...new Set(teachingClasses.flatMap((b) => (b.groupIds || []).filter(isId).map((id) => new mongoose.Types.ObjectId(id))))];
  const orClauses = [];
  if (hodDeptIds.length) orClauses.push({ departmentId: { $in: hodDeptIds } });
  if (teachingGroupIds.length) orClauses.push({ _id: { $in: teachingGroupIds } });
  if (!orClauses.length) return null;
  return {
    ownerId: instOwner(ws),
    kind: "group",
    $or: orClauses,
  };
}

// GET /api/groups — all groups I own (summary, no member list)
router.get("/groups", async (req, res) => {
  try {
    const ownerId = String(req.user.userId);
    const isGroup = req.query.kind === "group";
    const hodQ = isGroup ? await hodBatchQuery(ownerId) : null;
    const match = {
      ...(hodQ ? { $or: [{ ownerId }, hodQ] } : { ownerId }),
      archived: req.query.archived === "true" ? true : { $ne: true },
      kind: isGroup ? "group" : { $ne: "group" },
    };
    // ?round=2 → only classrooms that are Round 2 of some pipeline; ?round=1 includes plain classes
    const round = Number(req.query.round);
    if (Number.isInteger(round) && round > 0) Object.assign(match, round === 1 ? { $or: [{ round: 1 }, { round: { $exists: false } }, { round: null }] } : { round });
    // Paged list (classroom cards): later rounds live inside their Round 1 class, so hide them.
    // The full list (no ?page, used by assign pickers) still includes them.
    // Rounds OFF → Round 2+ classes are hidden everywhere (cards, sidebar, pickers).
    else if (!ROUNDS_ENABLED && match.kind !== "group") Object.assign(match, { $or: [{ round: { $lte: 1 } }, { round: { $exists: false } }, { round: null }] });
    else if (ROUNDS_ENABLED && req.query.page && req.query.includeRounds !== "true" && match.kind !== "group") Object.assign(match, { $or: [{ round: { $lte: 1 } }, { round: { $exists: false } }, { round: null }] });
    // Paged classroom cards: institution-assigned classes are shown in their own section
    if (req.query.page && match.kind !== "group") match.batchId = null;
    const q = String(req.query.q || "").trim();
    const project = {
      $project: {
        name: 1, description: 1, createdAt: 1, updatedAt: 1, archived: 1, archivedAt: 1, kind: 1, linkedGroups: 1,
        pipelineId: 1, round: 1,
        memberCount: { $size: "$members" },
      },
    };
    const p = pageParams(req);
    if (!p) {
      // no ?page → full list (pickers, sidebar)
      const groups = await StudentGroup.aggregate([{ $match: match }, { $sort: { updatedAt: -1 } }, project]);
      return res.json({ success: true, groups });
    }
    // ?page=N[&limit=20][&q=search] → one page from the DB + totals
    const filtered = q ? { ...match, name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } } : match;
    const [out] = await StudentGroup.aggregate([
      { $match: filtered },
      { $facet: {
        items: [{ $sort: { updatedAt: -1 } }, { $skip: p.skip }, { $limit: p.limit }, project],
        count: [{ $count: "n" }],
      } },
    ]);
    const [all] = await StudentGroup.aggregate([{ $match: match }, { $group: { _id: null, classrooms: { $sum: 1 }, students: { $sum: { $size: "$members" } } } }]);
    // docs assigned to each classroom on this page (card shows the first + "+N")
    const gIds = out.items.map((g) => String(g._id));
    const assigns = gIds.length ? await ClassDocAssignment.find({ groupId: { $in: gIds } }).select("groupId fileId").lean() : [];
    const files = assigns.length ? await UserFile.find({ _id: { $in: [...new Set(assigns.map((a) => a.fileId))] } }).select("fileName").lean() : [];
    const fName = Object.fromEntries(files.map((f) => [String(f._id), f.fileName]));
    for (const g of out.items) {
      g.docs = assigns.filter((a) => a.groupId === String(g._id) && fName[a.fileId]).map((a) => ({ _id: a.fileId, fileName: fName[a.fileId] }));
    }
    if (ROUNDS_ENABLED) { // round pipeline info for cards
    // Round pipelines: Round 1 cards list the later rounds formed from them
    const pipeIds = [...new Set(out.items.map((g) => g.pipelineId).filter(Boolean))];
    if (pipeIds.length) {
      const later = await StudentGroup.find({ ownerId, pipelineId: { $in: pipeIds }, round: { $gt: 1 }, archived: { $ne: true } })
        .select("name round pipelineId members.email").sort({ round: 1 }).lean();
      for (const g of out.items) {
        if (!g.pipelineId) continue;
        const rounds = later.filter((x) => x.pipelineId === g.pipelineId && x.round > (g.round || 1));
        g.nextRounds = rounds.map((x) => ({ _id: String(x._id), name: x.name, round: x.round, students: x.members.length }));
        g.totalRounds = Math.max(g.round || 1, ...rounds.map((x) => x.round));
      }
    }
    }
    res.json({
      success: true,
      groups: out.items,
      pagination: pageMeta(p, out.count[0]?.n || 0),
      totals: { classrooms: all?.classrooms || 0, students: all?.students || 0 },
    });
  } catch (err) {
    console.error("GET /groups error:", err);
    res.status(500).json({ success: false, message: "Failed to load groups" });
  }
});

// GET /api/groups/:groupId — one group with members
router.get("/groups/:groupId", async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!isId(groupId)) return res.status(400).json({ success: false, message: "Invalid group id" });
    const uid = String(req.user.userId);
    const hodQ = await hodBatchQuery(uid);
    const group = await StudentGroup.findOne({
      _id: groupId,
      $or: [{ ownerId: uid }, ...(hodQ ? [hodQ] : [])],
    }).lean();
    if (!group) return res.status(404).json({ success: false, message: "Group not found" });
    res.json({ success: true, group });
  } catch (err) {
    console.error("GET /groups/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to load group" });
  }
});

// POST /api/groups — create { name, description?, members: [{ name, email }] }
router.post("/groups", async (req, res) => {
  try {
    const name = String(req.body?.name ?? "").trim();
    if (!name) return res.status(400).json({ success: false, message: "Group name is required" });

    const { members, invalid } = cleanMembers(req.body?.members);
    if (invalid.length) {
      return res.status(400).json({ success: false, message: "Some emails are invalid", invalid });
    }
    if (members.length > MAX_MEMBERS) {
      return res.status(400).json({ success: false, message: `A group can have at most ${MAX_MEMBERS} members` });
    }

    const kind = req.body?.kind === "group" ? "group" : "classroom";
    const perms = kind === "group" ? ["groups.manage"] : ["classrooms.create", ...(members.length ? ["classrooms.direct"] : [])];
    if (!(await policyCheck(req, res, perms, members.map((m) => m.email)))) return;

    let batchId = null;
    let workspaceId = null;
    if (kind !== "group") {
      const ws = currentWorkspace();
      if (ws) {
        const uid = String(req.user.userId);
        const deptId = String(req.body?.departmentId || "").trim();
        const [dept, inst] = await Promise.all([
          deptId && isId(deptId)
            ? Department.findOne({ _id: deptId, institutionId: ws }).lean()
            : Department.findOne({ institutionId: ws, hodId: uid }).lean(),
          Institution.findById(ws).select("admins").lean(),
        ]);
        const allowed = dept && (String(dept.hodId || "") === uid || (inst?.admins || []).map(String).includes(uid));
        if (allowed) {
          const batch = await Batch.create({
            institutionId: ws,
            name,
            description: String(req.body?.description ?? "").trim(),
            departmentId: String(dept._id),
            advisorId: uid,
            teacherIds: [uid],
            groupIds: [],
          });
          batchId = String(batch._id);
          workspaceId = String(ws);
        }
      }
    }

    const group = await StudentGroup.create({
      ownerId: String(req.user.userId),
      name,
      description: String(req.body?.description ?? "").trim(),
      members,
      kind: req.body?.kind === "group" ? "group" : "classroom",
      ...(batchId ? { batchId, workspaceId } : {}),
    });
    if (members.length && group.kind !== "group") {
      const by = await actorName(req.user.userId);
      await notify(members.map((m) => m.email), {
        type: "class_invite", status: "pending", actorName: by,
        title: `${by} invited you to join ${name}`, body: String(req.body?.description || "").trim(),
        link: "/student", data: { groupId: String(group._id), groupName: name },
      });
    }
    res.status(201).json({ success: true, group });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, message: "You already have a group with this name" });
    }
    console.error("POST /groups error:", err);
    res.status(500).json({ success: false, message: "Failed to create group" });
  }
});

// PATCH /api/groups/:groupId — update any of { name, description, members }
// `members`, when sent, REPLACES the full list.
router.patch("/groups/:groupId", async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!isId(groupId)) return res.status(400).json({ success: false, message: "Invalid group id" });

    const uid = String(req.user.userId);
    const hodQ = await hodBatchQuery(uid);
    const groupMatch = { _id: groupId, $or: [{ ownerId: uid }, ...(hodQ ? [hodQ] : [])] };

    const mirror = await StudentGroup.findOne(groupMatch).select("batchId").lean();
    if (mirror?.batchId && (req.body?.name !== undefined || req.body?.members !== undefined || req.body?.archived !== undefined || req.body?.linkedGroups !== undefined))
      return res.status(403).json({ success: false, message: "This class is managed by your institution" });
    const update = {};
    if (req.body?.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ success: false, message: "Group name cannot be empty" });
      update.name = name;
    }
    if (req.body?.description !== undefined) update.description = String(req.body.description).trim();
    if (req.body?.archived !== undefined) {
      update.archived = !!req.body.archived;
      update.archivedAt = req.body.archived ? new Date() : null;
    }
    if (req.body?.members !== undefined) {
      const { members, invalid } = cleanMembers(req.body.members);
      if (invalid.length) {
        return res.status(400).json({ success: false, message: "Some emails are invalid", invalid });
      }
      if (members.length > MAX_MEMBERS) {
        return res.status(400).json({ success: false, message: `A group can have at most ${MAX_MEMBERS} members` });
      }
      update.members = members;
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({ success: false, message: "Nothing to update" });
    }

    const current = await StudentGroup.findOne(groupMatch).select("members kind").lean();
    if (!current) return res.status(404).json({ success: false, message: "Group not found" });
    const had = new Set(current.members.map((m) => m.email));
    const added = (update.members || []).map((m) => m.email).filter((e) => !had.has(e));
    const perms = current.kind === "group" ? ["groups.manage"] : added.length ? ["classrooms.direct"] : [];
    if (!(await policyCheck(req, res, perms, added))) return;

    const before = update.members ? current : null;
    const group = await StudentGroup.findOneAndUpdate(
      groupMatch,
      { $set: update },
      { returnDocument: "after", runValidators: true }
    ).lean();
    if (!group) return res.status(404).json({ success: false, message: "Group not found" });

    if (before) {
      if (group.kind === "group") await propagateGroup(group, before.members, req.user.userId);
      else await afterRosterChange(group, before.members, req.user.userId);
    }
    res.json({ success: true, group });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, message: "You already have a group with this name" });
    }
    console.error("PATCH /groups/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to update group" });
  }
});

// DELETE /api/groups/:groupId
router.delete("/groups/:groupId", async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!isId(groupId)) return res.status(400).json({ success: false, message: "Invalid group id" });
    const uid = String(req.user.userId);
    const hodQ = await hodBatchQuery(uid);
    const groupMatch = { _id: groupId, $or: [{ ownerId: uid }, ...(hodQ ? [hodQ] : [])] };
    const target = await StudentGroup.findOne(groupMatch).select("kind batchId").lean();
    if (!target) return res.status(404).json({ success: false, message: "Group not found" });
    if (target.batchId) return res.status(403).json({ success: false, message: "This class is managed by your institution" });
    if (!(await policyCheck(req, res, [target.kind === "group" ? "groups.manage" : "classrooms.delete"]))) return;
    const deleted = await StudentGroup.findOneAndDelete(groupMatch);
    if (!deleted) return res.status(404).json({ success: false, message: "Group not found" });
    await StudentGroup.updateMany({ linkedGroups: String(groupId) }, { $pull: { linkedGroups: String(groupId) } });
    // Classroom gone: drop invitations nobody answered (joined / declined history stays)
    await Notification.deleteMany({ type: "class_invite", status: "pending", "data.groupId": String(groupId) });
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /groups/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to delete group" });
  }
});

/** Classroom roster changed: invite new students, tell removed ones, resync doc access. */
async function afterRosterChange(group, beforeMembers, userId) {
  const was = new Set(beforeMembers.map((m) => m.email));
  const now = new Set(group.members.map((m) => m.email));
  const added = [...now].filter((e) => !was.has(e));
  const removed = [...was].filter((e) => !now.has(e));
  if (!added.length && !removed.length) return;
  // Removed before they answered: withdraw the pending invite instead of leaving it dangling
  if (removed.length) await Notification.deleteMany({ email: { $in: removed }, type: "class_invite", status: "pending", "data.groupId": String(group._id) });
  const by = await actorName(userId);
  if (added.length) await notify(added, { type: "class_invite", status: "pending", actorName: by, title: `${by} invited you to join ${group.name}`, body: group.description || "", link: "/student", data: { groupId: String(group._id), groupName: group.name } });
  if (removed.length) await notify(removed, { type: "class_removed", actorName: by, title: `You were removed from ${group.name}`, link: "/student", data: { groupId: String(group._id), groupName: group.name } });
  const affected = [...new Set([...added, ...removed])];
  const assigns = await ClassDocAssignment.find({ groupId: String(group._id) }).select("fileId").lean();
  // One query for all files (was one findOne per assignment), then sync in parallel
  const files = assigns.length ? await UserFile.find({ _id: { $in: assigns.map((a) => a.fileId) }, userId: String(userId) }) : [];
  await Promise.all(files.map((file) => syncDocAccess(file, String(userId), affected).catch((e) => console.error("doc sync:", e.message))));
}

/** A linked group changed: add its new members to linked classrooms; remove members that left
 *  unless another linked group still has them. */
async function propagateGroup(group, beforeMembers, userId) {
  const was = new Set(beforeMembers.map((m) => m.email));
  const now = new Map(group.members.map((m) => [m.email, m]));
  const added = [...now.keys()].filter((e) => !was.has(e));
  const removed = [...was].filter((e) => !now.has(e));
  if (!added.length && !removed.length) return;
  const classes = await StudentGroup.find({ ownerId: String(userId), kind: { $ne: "group" }, linkedGroups: String(group._id) });
  const otherIds = [...new Set(classes.flatMap((c) => c.linkedGroups.filter((g) => g !== String(group._id))))];
  const othersAll = otherIds.length ? await StudentGroup.find({ _id: { $in: otherIds } }).select("members").lean() : [];
  const membersById = new Map(othersAll.map((o) => [String(o._id), o.members.map((m) => m.email)]));
  for (const c of classes) {
    const keep = new Set(c.linkedGroups.filter((g) => g !== String(group._id)).flatMap((g) => membersById.get(g) || []));
    const prev = c.members.map((m) => ({ name: m.name, email: m.email }));
    const have = new Set(c.members.map((m) => m.email));
    c.members = [
      ...c.members.filter((m) => !removed.includes(m.email) || keep.has(m.email)),
      ...added.filter((e) => !have.has(e)).map((e) => ({ name: now.get(e).name, email: e })),
    ];
    await c.save();
    await afterRosterChange(c, prev, userId);
  }
}

// POST /api/groups/:groupId/link  body: { groupIds: string[] } — link groups into a classroom (adds members)
router.post("/groups/:groupId/link", async (req, res) => {
  try {
    const userId = String(req.user.userId);
    const c = isId(req.params.groupId) && await StudentGroup.findOne({ _id: req.params.groupId, ownerId: userId, kind: { $ne: "group" } });
    if (!c) return res.status(404).json({ success: false, message: "Classroom not found" });
    const ids = (req.body?.groupIds || []).filter(isId);
    const hodQ = await hodBatchQuery(userId);
    const groups = await StudentGroup.find({
      _id: { $in: ids },
      kind: "group",
      $or: [{ ownerId: userId }, ...(hodQ ? [hodQ] : [])],
    }).lean();
    if (!groups.length) return res.status(400).json({ success: false, message: "No groups to link" });
    const prev = c.members.map((m) => ({ name: m.name, email: m.email }));
    const have = new Set(c.members.map((m) => m.email));
    let added = 0;
    for (const g of groups) for (const m of g.members) if (!have.has(m.email)) { c.members.push({ name: m.name, email: m.email }); have.add(m.email); added++; }
    c.linkedGroups = [...new Set([...(c.linkedGroups || []), ...groups.map((g) => String(g._id))])];
    await c.save();
    if (c.batchId && isId(c.batchId)) {
      await Batch.updateOne({ _id: c.batchId }, { $set: { groupIds: c.linkedGroups } });
    }
    await afterRosterChange(c, prev, userId);
    res.json({ success: true, added, group: c });
  } catch (err) {
    console.error("POST /groups/:id/link error:", err);
    res.status(500).json({ success: false, message: "Failed to link groups" });
  }
});

// DELETE /api/groups/:groupId/link/:linkedId?removeMembers=1 — unlink a group from a classroom
router.delete("/groups/:groupId/link/:linkedId", async (req, res) => {
  try {
    const userId = String(req.user.userId);
    const c = isId(req.params.groupId) && await StudentGroup.findOne({ _id: req.params.groupId, ownerId: userId });
    if (!c) return res.status(404).json({ success: false, message: "Classroom not found" });
    c.linkedGroups = (c.linkedGroups || []).filter((g) => g !== req.params.linkedId);
    const prev = c.members.map((m) => ({ name: m.name, email: m.email }));
    if (req.query.removeMembers === "1") {
      const g = await StudentGroup.findById(req.params.linkedId).select("members").lean();
      const others = await StudentGroup.find({ _id: { $in: c.linkedGroups } }).select("members").lean();
      const keep = new Set(others.flatMap((o) => o.members.map((m) => m.email)));
      const drop = new Set((g?.members || []).map((m) => m.email).filter((e) => !keep.has(e)));
      c.members = c.members.filter((m) => !drop.has(m.email));
    }
    await c.save();
    await afterRosterChange(c, prev, userId);
    res.json({ success: true, group: c });
  } catch (err) {
    console.error("DELETE /groups/:id/link error:", err);
    res.status(500).json({ success: false, message: "Failed to unlink" });
  }
});

// GET /api/groups/:groupId/links — classrooms a group is linked into
router.get("/groups/:groupId/links", async (req, res) => {
  const classes = await StudentGroup.find({ ownerId: String(req.user.userId), linkedGroups: req.params.groupId }).select("name archived").lean();
  res.json({ success: true, classrooms: classes.map((c) => ({ _id: String(c._id), name: c.name, archived: !!c.archived })) });
});

export default router;
