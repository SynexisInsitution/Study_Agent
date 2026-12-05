import Notification from "../models/notification.js";
import User from "../models/user.js";
import StudentGroup from "../models/studentGroup.js";
import { currentWorkspace } from "./workspaceContext.js";

// A class notification belongs to the class's workspace; anything else to the sender's current one
async function workspaceFor(payload) {
  if (payload.workspaceId !== undefined) return payload.workspaceId;
  const gid = payload?.data?.groupId;
  if (gid) {
    const g = await StudentGroup.findById(gid).select("workspaceId").lean().catch(() => null);
    if (g) return g.workspaceId ?? null;
  }
  return currentWorkspace();
}

/** Create one notification per email (best effort, never throws). */
export async function notify(emails, payload) {
  try {
    const list = [...new Set((emails || []).map((e) => String(e).toLowerCase().trim()).filter(Boolean))];
    if (!list.length) return;
    const workspaceId = await workspaceFor(payload);
    await Notification.insertMany(list.map((email) => ({ email, ...payload, workspaceId })), { ordered: false });
  } catch (e) {
    console.error("notify failed:", e.message);
  }
}

export async function actorName(userId) {
  try { return (await User.findById(userId).select("name").lean())?.name || "Your teacher"; } catch { return "Your teacher"; }
}
