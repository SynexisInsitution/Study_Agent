import Notification from "../models/notification.js";
import User from "../models/user.js";

/** Create one notification per email (best effort, never throws). */
export async function notify(emails, payload) {
  try {
    const list = [...new Set((emails || []).map((e) => String(e).toLowerCase().trim()).filter(Boolean))];
    if (!list.length) return;
    await Notification.insertMany(list.map((email) => ({ email, ...payload })), { ordered: false });
  } catch (e) {
    console.error("notify failed:", e.message);
  }
}

export async function actorName(userId) {
  try { return (await User.findById(userId).select("name").lean())?.name || "Your teacher"; } catch { return "Your teacher"; }
}
