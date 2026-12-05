import mongoose from "mongoose";

/**
 * Notification — inbox item for a user, keyed by email so students who haven't
 * signed up yet still receive invitations once they do.
 *   type: class_invite | class_removed | doc_assigned | viva_assigned
 *   status (class_invite only): pending | accepted | declined
 */
const notificationSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    link: { type: String, default: "" },
    actorName: { type: String, default: "" },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ["pending", "accepted", "declined", null], default: null },
    read: { type: Boolean, default: false, index: true },
    // workspace it belongs to (null = Personal / no institution); teachers' bells are split by it
    workspaceId: { type: String, default: null, index: true },
  },
  { timestamps: true }
);
notificationSchema.index({ email: 1, createdAt: -1 });
// Class-invite lookups by classroom (teacher roster / invite status)
notificationSchema.index({ "data.groupId": 1, type: 1, createdAt: -1 });

export default mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
