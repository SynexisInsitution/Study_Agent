import mongoose from "mongoose";

/** Announcement — a teacher's post on a classroom's stream. */
const announcementSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    classId: { type: String, required: true, index: true },
    text: { type: String, required: true, trim: true, maxlength: 5000 },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.models.Announcement || mongoose.model("Announcement", announcementSchema);
