import User from "../models/user.js";

/**
 * Loads the current user from the DB (tokens issued before roles existed have
 * no role claim) and allows the request only for the given roles.
 * Sets req.dbUser for downstream handlers.
 */
// Short in-memory cache so teacher routes don't hit Mongo for the user on every call.
// Per-process and 60s TTL: role/institution changes show up within a minute.
const USER_TTL_MS = 60_000;
const userCache = new Map(); // userId -> { user, at }
export const invalidateUserCache = (userId) => userCache.delete(String(userId));

async function loadUser(userId) {
  const key = String(userId || "");
  const hit = userCache.get(key);
  if (hit && Date.now() - hit.at < USER_TTL_MS) return hit.user;
  const user = await User.findById(userId).lean();
  if (user) {
    if (userCache.size > 10_000) userCache.clear(); // simple bound
    userCache.set(key, { user, at: Date.now() });
  }
  return user;
}

export const requireRole = (...roles) => async (req, res, next) => {
  try {
    const user = await loadUser(req.user?.userId);
    if (!user) return res.status(401).json({ success: false, message: "User not found" });
    if (!roles.includes(user.role)) {
      return res.status(403).json({ success: false, message: "You don't have access to this action" });
    }
    req.dbUser = user;
    next();
  } catch (err) {
    console.error("requireRole error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
