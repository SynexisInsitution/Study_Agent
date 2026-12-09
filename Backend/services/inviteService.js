import { invalidateWorkspaceCache } from "./workspaceContext.js";
import crypto from "crypto";
import User from "../models/user.js";
import { Institution, TeacherInvite } from "../models/institution.js";
import { addTeacherToInstitution } from "./institutionMembership.js";

export const INVITE_TTL_DAYS = 7;

export const hashToken = (raw) => crypto.createHash("sha256").update(raw).digest("hex");
export const newToken = () => crypto.randomBytes(24).toString("hex");

/** Returns a usable pending invite for a raw token, or null. */
export async function findValidInvite(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const invite = await TeacherInvite.findOne({ tokenHash: hashToken(rawToken), status: "pending" });
  if (!invite || invite.expiresAt < new Date()) return null;
  return invite;
}

/**
 * Accepts an invite for a signed-in user. The Google email must match the
 * invited email. Makes the user a teacher of that institution.
 * Returns { ok, reason?, user? }.
 */
export async function acceptInvite(rawToken, user) {
  const invite = await findValidInvite(rawToken);
  if (!invite) return { ok: false, reason: "Invite is invalid or has expired" };
  if (invite.email !== user.email) return { ok: false, reason: "This invite was sent to a different email" };
  if (user.role === "institution_admin") return { ok: false, reason: "Institution admins can't join as teachers" };

  const institution = await Institution.findById(invite.institutionId);
  if (!institution) return { ok: false, reason: "Institution no longer exists" };

  const uid = String(user._id);
  // Suggested by Claude: shared helper also applies the invite's departmentId (spec §6A)
  await addTeacherToInstitution(institution._id, user, invite.departmentId || null);

  invite.status = "accepted";
  invite.acceptedBy = uid;
  await invite.save();

  const updated = await User.findByIdAndUpdate(
    user._id,
    // keep an existing default institution; extra ones become workspaces
    { role: "teacher", ...(user.institutionId ? {} : { institutionId: institution._id }) },
    { returnDocument: "after" }
  );
  invalidateWorkspaceCache(String(user._id));
  return { ok: true, user: updated };
}
