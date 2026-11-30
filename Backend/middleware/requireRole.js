import User from "../models/user.js";

/**
 * Loads the current user from the DB (tokens issued before roles existed have
 * no role claim) and allows the request only for the given roles.
 * Sets req.dbUser for downstream handlers.
 */
export const requireRole = (...roles) => async (req, res, next) => {
  try {
    const user = await User.findById(req.user?.userId);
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
