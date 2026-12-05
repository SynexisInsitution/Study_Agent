import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";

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

// Personal vs institution workspace (see services/workspaceContext.js)
announcementSchema.plugin(workspaceScope, { ownerField: "ownerId" });


export default mongoose.models.Announcement || mongoose.model("Announcement", announcementSchema);
