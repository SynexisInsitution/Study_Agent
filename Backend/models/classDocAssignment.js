import mongoose from "mongoose";

/**
 * ClassDocAssignment
 *
 * "This classroom studies these sections of this doc." Each class can get a
 * different subset of sections (topics). Student SectionGrants are derived
 * from the union of every class assignment they belong to.
 */
const sectionSchema = new mongoose.Schema(
  {
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "PermissionSection", required: true },
    mode: { type: String, enum: ["none", "assign", "see", "full"], default: "assign" },
  },
  { _id: false }
);

const classDocAssignmentSchema = new mongoose.Schema(
  {
    teacherId: { type: String, required: true, index: true },
    fileId: { type: String, required: true, index: true },
    groupId: { type: String, required: true, index: true },
    sections: { type: [sectionSchema], default: [] },
    // Per-student exceptions inside this class: mode "none" blocks the section for that student
    // Suggested by Claude: set when the subject moves to another teacher (or is removed) — the doc becomes
    // unassigned for its owner and students lose access, but the row is kept so old results follow the subject
    detachedAt: { type: Date, default: null },
    overrides: {
      type: [new mongoose.Schema({ email: { type: String, lowercase: true }, sectionId: String, mode: { type: String, enum: ["none", "assign", "see", "full"] } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

classDocAssignmentSchema.index({ fileId: 1, groupId: 1 }, { unique: true });

export default mongoose.models.ClassDocAssignment ||
  mongoose.model("ClassDocAssignment", classDocAssignmentSchema);
