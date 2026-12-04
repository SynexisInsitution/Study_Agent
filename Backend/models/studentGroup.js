import mongoose from "mongoose";

/**
 * StudentGroup
 *
 * A reusable list of students owned by a teacher. Created by hand or from an
 * imported Excel/CSV sheet; later assigned to books as a whole.
 */
const memberSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    joinedAt: { type: Date, default: null }, // set when the student accepts the invitation
  },
  { _id: false }
);

const studentGroupSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, default: "", maxlength: 500 },
    members: { type: [memberSchema], default: [] },
    // "classroom" = a class students join; "group" = a reusable named list of
    // students that can be linked into classrooms.
    kind: { type: String, enum: ["classroom", "group"], default: "classroom", index: true },
    // On classrooms: groups whose members are kept in this roster
    linkedGroups: { type: [String], default: [] },
    // Archived classes are hidden from lists, panels and dashboards; data is kept.
    archived: { type: Boolean, default: false, index: true },
    // Recruitment/round pipeline: every round's classroom shares one pipelineId
    // (= the Round 1 classroom's _id). Unset for classes never promoted from.
    pipelineId: { type: String, default: null, index: true },
    round: { type: Number, default: 1 },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One group name per owner
studentGroupSchema.index({ ownerId: 1, name: 1 }, { unique: true });
// "Which classrooms is this student in?" — queried on almost every student request
studentGroupSchema.index({ "members.email": 1 });
// Linked-group propagation looks classrooms up by linkedGroups
studentGroupSchema.index({ ownerId: 1, linkedGroups: 1 });

export default mongoose.models.StudentGroup ||
  mongoose.model("StudentGroup", studentGroupSchema);
