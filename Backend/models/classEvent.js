import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";

/** ClassEvent — a dated item on a classroom's calendar (lecture, test, lab, deadline…). */
const classEventSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    classId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: "", maxlength: 2000 },
    location: { type: String, default: "", maxlength: 200 }, // room or meeting link
    startAt: { type: Date, required: true },
    endAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Personal vs institution workspace (see services/workspaceContext.js)
classEventSchema.plugin(workspaceScope, { ownerField: "ownerId" });


export default mongoose.models.ClassEvent || mongoose.model("ClassEvent", classEventSchema);
