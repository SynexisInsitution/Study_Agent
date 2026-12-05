import express from "express";
import jwt from "jsonwebtoken";
import User from "../../models/user.js";
import StudentGroup from "../../models/studentGroup.js";
import { Institution } from "../../models/institution.js";
import { OAuth2Client } from "google-auth-library";
import { verifyToken } from "../../middleware/authMiddleware.js";
import { invalidateUserCache } from "../../middleware/requireRole.js";
import { acceptInvite, findValidInvite } from "../../services/inviteService.js";
import { InstitutionStudent } from "../../models/adminConfig.js";

const router = express.Router();

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const SELF_SERVE_ROLES = ["student", "teacher", "institution"];

const signToken = (user) =>
  jwt.sign(
    { userId: user._id, email: user.email, role: user.role || null },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

const authResponse = (user, extra = {}) => ({
  success: true,
  token: signToken(user),
  user,
  needsRole: !user.role,
  ...extra,
});

// POST /api/auth — Google sign-in. Optional body.inviteToken joins an institution as a teacher.
router.post("/", async (req, res) => {
  try {
    const token = req.body?.token;
    const inviteToken = req.body?.inviteToken;

    if (!token) {
      return res.status(400).json({ success: false, message: "Google token missing" });
    }

    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (!payload) {
      return res.status(401).json({ success: false, message: "Invalid Google payload" });
    }

    const googleId = payload.sub;
    const email = payload.email;
    const name = payload.name;
    const profilePicture = payload.picture;

    let user = await User.findOne({ googleId });
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      user = await User.create({ googleId, email, name, profilePicture });
    }
    // Fill the Google name into classroom rosters that only had this student's email
    if (name && email) {
      StudentGroup.updateMany(
        { "members.email": String(email).toLowerCase() },
        { $set: { "members.$[m].name": name } },
        { arrayFilters: [{ "m.email": String(email).toLowerCase(), $or: [{ "m.name": "" }, { "m.name": null }, { "m.name": { $exists: false } }] }] }
      ).catch((e) => console.warn("[auth] roster name sync:", e.message));
    }

    // Institution student invitations become active once the student signs in
    if (email) {
      InstitutionStudent.updateMany(
        { email: String(email).toLowerCase(), status: "invited" },
        { $set: { status: "active", joinedAt: new Date() } }
      ).catch((e) => console.warn("[auth] institution student activate:", e.message));
    }

    let inviteError = null;
    if (inviteToken) {
      const result = await acceptInvite(inviteToken, user);
      if (result.ok) user = result.user;
      else inviteError = result.reason;
    }

    res.status(200).json(
      authResponse(user, {
        isNewUser,
        inviteError,
        message: isNewUser ? "New user registered successfully" : "Login successful",
      })
    );
  } catch (error) {
    console.error("Auth error:", error);
    res.status(401).json({ success: false, message: "Google authentication failed" });
  }
});

// POST /api/auth/role — pick a role once, right after first sign-in.
// body: { role: "student" | "teacher" | "institution", institutionName? }
router.post("/role", verifyToken, async (req, res) => {
  try {
    const { role, institutionName } = req.body || {};

    if (!SELF_SERVE_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid role" });
    }

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (user.role) {
      return res.status(409).json({ success: false, message: "Role already set" });
    }

    if (role === "institution") {
      const name = String(institutionName || "").trim();
      if (name.length < 2) {
        return res.status(400).json({ success: false, message: "Institution name is required" });
      }
      const institution = await Institution.create({
        name,
        ownerId: String(user._id),
        admins: [String(user._id)],
      });
      user.role = "institution_admin";
      user.institutionId = institution._id;
    } else {
      user.role = role;
    }

    await user.save();
    invalidateUserCache(user._id);
    res.status(200).json(authResponse(user));
  } catch (error) {
    console.error("Set role error:", error);
    res.status(500).json({ success: false, message: "Could not set role" });
  }
});

// GET /api/auth/invite/:token — public preview for the login page.
router.get("/invite/:token", async (req, res) => {
  try {
    const invite = await findValidInvite(req.params.token);
    if (!invite) return res.status(404).json({ success: false, message: "Invite is invalid or has expired" });
    const institution = await Institution.findById(invite.institutionId).select("name");
    res.json({ success: true, email: invite.email, institutionName: institution?.name || "" });
  } catch (error) {
    console.error("Invite preview error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

export default router;
