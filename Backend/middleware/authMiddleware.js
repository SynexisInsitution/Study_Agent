import { propagateAttributes } from "@langfuse/tracing";
import jwt from "jsonwebtoken";

export const verifyToken = (req, res, next) => {

  try {

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: "No token provided"
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Invalid token format"
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = decoded;

    // Langfuse: every LLM / embedding trace created while handling this request (including
    // background work it starts, e.g. section parsing) is attached to this user, so the
    // Langfuse "Users" page shows per-teacher / per-student usage and cost.
    const lfUser = decoded.email || (decoded.userId ? String(decoded.userId) : null);
    if (!lfUser) return next();
    propagateAttributes(
      { userId: lfUser, tags: decoded.role ? [decoded.role] : [], metadata: { appUserId: String(decoded.userId || "") } },
      () => next()
    );

  } catch (error) {

    console.error("JWT error:", error.message);

    res.status(401).json({
      success: false,
      message: "Invalid or expired token"
    });

  }

};