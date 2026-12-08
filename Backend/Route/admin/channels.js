import express from "express";
import { Batch, AdminChannel, AdminMessage,
} from "../../models/adminConfig.js";
import {
  fail, wrap, isId, can, batchScope, resolveBatchScope,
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
