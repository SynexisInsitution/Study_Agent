/**
 * vivaAssignment.js — owner assigns a section's voice viva to students.
 * Group members are expanded to emails at creation time (snapshot).
 */
import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";

const vivaAssignmentSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    fileId: { type: String, required: true, index: true },
    sectionId: { type: String, default: null }, // first section (kept for older readers)
    sectionIds: { type: [String], default: [] }, // all sections the viva covers
    // "random": fresh AI questions per student attempt · "fixed": the teacher's reviewed set, same for everyone
    questionMode: { type: String, enum: ["random", "fixed"], default: "random" },
    questions: {
      type: [new mongoose.Schema({
        topicTitle: String, parentTopic: String, question: { type: String, required: true },
        referenceAnswer: String, keyPoints: [String], sourceExcerpt: String,
      }, { _id: false })],
      default: [],
    },
    sectionTitle: { type: String, default: "" },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    count: { type: Number, default: 5, min: 1, max: 10 },
    difficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" },
    answerTimeSec: { type: Number, default: 90, min: 20, max: 300 }, // max speaking time per answer
    groupIds: [String],
    studentEmails: { type: [String], index: true }, // lowercase
    dueAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null }, // teacher marked submissions as reviewed
  },
  { timestamps: true }
);

// Personal vs institution workspace (see services/workspaceContext.js)
vivaAssignmentSchema.plugin(workspaceScope, { ownerField: "ownerId" });


export default mongoose.models.VivaAssignment || mongoose.model("VivaAssignment", vivaAssignmentSchema);
