import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";
import { ROUNDS_ENABLED } from "../services/features.js";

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
    // Per-batch join code (kind "group") — students enter it to request to join this batch
    joinCode: { type: String, default: undefined },
    // Set on a classroom that mirrors an institution class (Batch) assigned to this teacher
    batchId: { type: String, default: null, index: true },
    subjectId: { type: String, default: null }, // the Batch.subjects row this classroom teaches
    // Institution department + course year (1st..Nth year) for batches/classes
    departmentId: { type: String, default: null, index: true },
    year: { type: Number, default: null, min: 1, max: 6 },
  },
  { timestamps: true }
);

// Personal vs institution workspace (see services/workspaceContext.js)
studentGroupSchema.plugin(workspaceScope, { ownerField: "ownerId" });


// One group name per owner per workspace
studentGroupSchema.index({ ownerId: 1, workspaceId: 1, name: 1 }, { unique: true });

// ROUNDS_ENABLED=false → Round 2+ classrooms are hidden from EVERY query (teacher + student).
// Queries that ask about `round` explicitly are left alone.
if (!ROUNDS_ENABLED) {
  const hideRounds = { $or: [{ round: { $lte: 1 } }, { round: { $exists: false } }, { round: null }] };
  studentGroupSchema.pre(["find", "findOne", "countDocuments", "findOneAndUpdate", "updateMany"], function () {
    const f = this.getFilter();
    if (f.round !== undefined || f.$or?.some?.((c) => "round" in c)) return;
    this.and([hideRounds]); // $and so an existing $or in the query is kept
  });
  studentGroupSchema.pre("aggregate", function () {
    const first = this.pipeline()[0];
    if (first?.$match && (first.$match.round !== undefined || first.$match.$or?.some?.((c) => "round" in c))) return;
    this.pipeline().unshift({ $match: hideRounds });
  });
}
// "Which classrooms is this student in?" — queried on almost every student request
studentGroupSchema.index({ "members.email": 1 });
studentGroupSchema.index({ joinCode: 1 }, { unique: true, sparse: true });
// Linked-group propagation looks classrooms up by linkedGroups
studentGroupSchema.index({ ownerId: 1, linkedGroups: 1 });

export default mongoose.models.StudentGroup ||
  mongoose.model("StudentGroup", studentGroupSchema);
