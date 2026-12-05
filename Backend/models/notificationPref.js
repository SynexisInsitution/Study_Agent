import mongoose from "mongoose";

/** Per-user notification choices. Missing keys fall back to DEFAULT_PREFS. */
export const NOTIFICATION_TYPES = [
  { key: "class_activity", label: "Class activity", desc: "Students joining or leaving your classrooms" },
  { key: "submissions", label: "Submissions", desc: "Viva completions and assignment submissions" },
  { key: "join_requests", label: "Join requests", desc: "Students asking to join you with your code" },
  { key: "institution", label: "Institution updates", desc: "Batch assignments and announcements from your institution" },
  { key: "weekly_digest", label: "Weekly summary", desc: "A Monday recap of your classes' progress" },
];
export const DEFAULT_PREFS = Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t.key, { inApp: true, email: t.key === "weekly_digest" }]));

const schema = new mongoose.Schema(
  { userId: { type: String, required: true, unique: true }, prefs: { type: mongoose.Schema.Types.Mixed, default: {} } },
  { timestamps: true }
);

export default mongoose.models.NotificationPref || mongoose.model("NotificationPref", schema);
