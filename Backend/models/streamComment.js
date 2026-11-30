import mongoose from "mongoose";

/** Comment on a classroom stream item (announcement, assignment, viva, doc, event). */
const streamCommentSchema = new mongoose.Schema(
  {
    classId: { type: String, required: true, index: true },
    itemKind: { type: String, required: true }, // announcement | assignment | viva | doc | event
    itemId: { type: String, required: true, index: true },
    authorEmail: { type: String, required: true, lowercase: true },
    authorName: { type: String, default: "" },
    role: { type: String, enum: ["teacher", "student"], default: "student" },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

export default mongoose.models.StreamComment || mongoose.model("StreamComment", streamCommentSchema);
