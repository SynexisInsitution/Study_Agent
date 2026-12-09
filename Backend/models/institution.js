import mongoose from "mongoose";

/**
 * Institution
 *
 * A school / coaching centre. Wraps a set of teachers who join by invitation.
 * Admins manage invites; teachers keep owning their own files, groups and vivas.
 */
const teacherSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    name: { type: String, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    joinedAt: { type: Date, default: Date.now },
    // Teacher role (AdminRole with scope "teacher"); null = the default "Teacher" role
    roleId: { type: String, default: null },
    departmentId: { type: String, default: null },
  },
  { _id: false }
);

const institutionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    ownerId: { type: String, required: true, index: true },
    admins: { type: [String], default: [] },
    teachers: { type: [teacherSchema], default: [] },
  },
  { timestamps: true }
);

/**
 * TeacherInvite
 *
 * One pending invitation per (institution, email). Only a SHA-256 hash of the
 * token is stored; the raw token travels in the email link.
 */
const teacherInviteSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    tokenHash: { type: String, required: true, unique: true },
    status: { type: String, enum: ["pending", "accepted", "revoked"], default: "pending" },
    invitedBy: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    acceptedBy: { type: String, default: null },
    departmentId: { type: String, default: null }, // Suggested by Claude: invite sent by/for a department
  },
  { timestamps: true }
);

teacherInviteSchema.index({ institutionId: 1, email: 1, status: 1 });

export const Institution =
  mongoose.models.Institution || mongoose.model("Institution", institutionSchema);

export const TeacherInvite =
  mongoose.models.TeacherInvite || mongoose.model("TeacherInvite", teacherInviteSchema);
