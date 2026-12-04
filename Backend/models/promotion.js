import mongoose from "mongoose";

/**
 * Promotion — one "move students to the next round" step in a pipeline.
 * Keeps a snapshot of each student's rank/score at the moment they were
 * promoted, so the reason for selection survives later score changes.
 */
const promotedStudentSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, default: "" },
    rank: { type: Number, default: null },
    overallPct: { type: Number, default: null },
  },
  { _id: false }
);

const promotionSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    pipelineId: { type: String, required: true, index: true },
    fromClassId: { type: String, required: true, index: true },
    toClassId: { type: String, required: true, index: true },
    fromRound: { type: Number, required: true },
    toRound: { type: Number, required: true },
    criteria: {
      rankFrom: { type: Number, default: null },
      rankTo: { type: Number, default: null },
      minScore: { type: Number, default: null },
      manual: { type: Boolean, default: false }, // hand-picked via checkboxes
    },
    note: { type: String, default: "", maxlength: 500 },
    students: { type: [promotedStudentSchema], default: [] },
  },
  { timestamps: true }
);

export default mongoose.models.Promotion || mongoose.model("Promotion", promotionSchema);
