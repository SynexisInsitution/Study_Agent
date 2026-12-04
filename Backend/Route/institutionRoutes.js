import express from "express";
import User from "../models/user.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import { requireRole, invalidateUserCache } from "../middleware/requireRole.js";
import { hashToken, newToken, INVITE_TTL_DAYS } from "../services/inviteService.js";
import { sendTeacherInviteEmail } from "../services/emailService.js";

const router = express.Router();
const isAdmin = requireRole("institution_admin");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function loadAdminInstitution(req, res) {
  const institution = await Institution.findById(req.dbUser.institutionId);
  if (!institution || !institution.admins.includes(String(req.dbUser._id))) {
    res.status(404).json({ success: false, message: "Institution not found" });
    return null;
  }
  return institution;
}

// GET /api/institutions/me — institution, teachers and pending invites (admins + member teachers)
router.get("/institutions/me", requireRole("institution_admin", "teacher"), async (req, res) => {
  try {
    if (!req.dbUser.institutionId) return res.json({ success: true, institution: null });
    const institution = await Institution.findById(req.dbUser.institutionId).lean();
    if (!institution) return res.json({ success: true, institution: null });

    const isInstAdmin = institution.admins.includes(String(req.dbUser._id));
    const invites = isInstAdmin
      ? await TeacherInvite.find({ institutionId: institution._id, status: "pending" })
          .select("email expiresAt createdAt")
          .sort({ createdAt: -1 })
          .lean()
      : [];

    res.json({ success: true, institution, invites, isAdmin: isInstAdmin });
  } catch (err) {
    console.error("Get institution error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// POST /api/institutions/invites — body: { emails: string[] }
router.post("/institutions/invites", isAdmin, async (req, res) => {
  try {
    const institution = await loadAdminInstitution(req, res);
    if (!institution) return;

    const emails = [...new Set((req.body?.emails || []).map((e) => String(e).trim().toLowerCase()))].filter((e) =>
      EMAIL_RE.test(e)
    );
    if (!emails.length) return res.status(400).json({ success: false, message: "No valid emails" });
    if (emails.length > 100) return res.status(400).json({ success: false, message: "Max 100 invites at once" });

    const memberEmails = new Set(institution.teachers.map((t) => t.email));
    // Each email is independent, so run them in parallel (max 100)
    const results = await Promise.all(emails.map(async (email) => {
      if (memberEmails.has(email)) {
        return { email, status: "already_member" };
      }
      // Replace any older pending invite for this email
      await TeacherInvite.updateMany(
        { institutionId: institution._id, email, status: "pending" },
        { status: "revoked" }
      );
      const raw = newToken();
      await TeacherInvite.create({
        institutionId: institution._id,
        email,
        tokenHash: hashToken(raw),
        invitedBy: String(req.dbUser._id),
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
      });
      const mail = await sendTeacherInviteEmail(email, req.dbUser.name, institution.name, raw);
      return { email, status: mail.success ? "sent" : "created_email_failed" };
    }));

    res.status(201).json({ success: true, results });
  } catch (err) {
    console.error("Create invites error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// DELETE /api/institutions/invites/:inviteId — revoke a pending invite
router.delete("/institutions/invites/:inviteId", isAdmin, async (req, res) => {
  try {
    const institution = await loadAdminInstitution(req, res);
    if (!institution) return;
    const r = await TeacherInvite.updateOne(
      { _id: req.params.inviteId, institutionId: institution._id, status: "pending" },
      { status: "revoked" }
    );
    if (!r.modifiedCount) return res.status(404).json({ success: false, message: "Invite not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("Revoke invite error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// DELETE /api/institutions/teachers/:userId — remove a teacher (they keep their account and content)
router.delete("/institutions/teachers/:userId", isAdmin, async (req, res) => {
  try {
    const institution = await loadAdminInstitution(req, res);
    if (!institution) return;
    const before = institution.teachers.length;
    institution.teachers = institution.teachers.filter((t) => t.userId !== req.params.userId);
    if (institution.teachers.length === before) {
      return res.status(404).json({ success: false, message: "Teacher not found" });
    }
    await institution.save();
    await User.updateOne(
      { _id: req.params.userId, institutionId: institution._id },
      { institutionId: null }
    );
    invalidateUserCache(req.params.userId);
    res.json({ success: true });
  } catch (err) {
    console.error("Remove teacher error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

export default router;
