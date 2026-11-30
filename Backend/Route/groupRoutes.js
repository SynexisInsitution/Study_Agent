import express from "express";
import UserFile from "../models/userFile.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { syncDocAccess } from "./teacherDocRoutes.js";
import { notify, actorName } from "../services/notify.js";
import mongoose from "mongoose";
import StudentGroup from "../models/studentGroup.js";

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

// GET /api/groups — all groups I own (summary, no member list)
router.get("/groups", async (req, res) => {
  try {
    const ownerId = String(req.user.userId);
    const groups = await StudentGroup.aggregate([
      { $match: { ownerId, archived: req.query.archived === "true" ? true : { $ne: true } } },
      { $sort: { updatedAt: -1 } },
      {
        $project: {
          name: 1, description: 1, createdAt: 1, updatedAt: 1, archived: 1, archivedAt: 1,
          memberCount: { $size: "$members" },
        },
      },
    ]);
    res.json({ success: true, groups });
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
    const group = await StudentGroup.findOne({ _id: groupId, ownerId: String(req.user.userId) }).lean();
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

    const group = await StudentGroup.create({
      ownerId: String(req.user.userId),
      name,
      description: String(req.body?.description ?? "").trim(),
      members,
    });
    if (members.length) {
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

    const before = update.members ? await StudentGroup.findOne({ _id: groupId, ownerId: String(req.user.userId) }).select("members").lean() : null;
    const group = await StudentGroup.findOneAndUpdate(
      { _id: groupId, ownerId: String(req.user.userId) },
      { $set: update },
      { returnDocument: "after", runValidators: true }
    ).lean();
    if (!group) return res.status(404).json({ success: false, message: "Group not found" });

    // Invite new members, tell removed ones
    if (before) {
      const was = new Set(before.members.map((m) => m.email));
      const now = new Set(group.members.map((m) => m.email));
      const added = [...now].filter((e) => !was.has(e));
      const removed = [...was].filter((e) => !now.has(e));
      const by = (added.length || removed.length) ? await actorName(req.user.userId) : "";
      if (added.length) await notify(added, { type: "class_invite", status: "pending", actorName: by, title: `${by} invited you to join ${group.name}`, body: group.description || "", link: "/student", data: { groupId: String(group._id), groupName: group.name } });
      if (removed.length) await notify(removed, { type: "class_removed", actorName: by, title: `You were removed from ${group.name}`, link: "/student", data: { groupId: String(group._id), groupName: group.name } });
    }

    // Keep doc access in step with the roster for docs assigned to this class
    if (before) {
      const affected = [...new Set([...before.members, ...group.members].map((m) => m.email))];
      const assigns = await ClassDocAssignment.find({ groupId: String(group._id) }).select("fileId").lean();
      for (const a of assigns) {
        const file = await UserFile.findOne({ _id: a.fileId, userId: String(req.user.userId) });
        if (file) await syncDocAccess(file, String(req.user.userId), affected).catch((e) => console.error("doc sync:", e.message));
      }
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
    const deleted = await StudentGroup.findOneAndDelete({ _id: groupId, ownerId: String(req.user.userId) });
    if (!deleted) return res.status(404).json({ success: false, message: "Group not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /groups/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to delete group" });
  }
});

export default router;
