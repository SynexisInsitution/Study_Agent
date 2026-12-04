import User from "../models/user.js";
import { userCache, remember } from "../services/cache.js";

/**
 * Loads the current user from the DB (tokens issued before roles existed have
 * no role claim) and allows the request only for the given roles.
 * Sets req.dbUser for downstream handlers.
 */
// Users are cached in the shared LRU (60s TTL) so teacher routes don't hit Mongo
// on every request. Role/institution changes call invalidateUserCache().
export const invalidateUserCache = (userId) => userCache.del(String(userId));
const loadUser = (userId) => remember(userCache, String(userId || ""), () => User.findById(userId).lean());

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
