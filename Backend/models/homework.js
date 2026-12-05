import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";

/**
 * Homework — a written assignment: questions/instructions from the teacher,
 * students answer by uploading a PDF or Word file. (Vivas live in VivaAssignment.)
 */
const homeworkSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    instructions: { type: String, default: "", maxlength: 5000 },
    questions: [{ text: { type: String, trim: true, maxlength: 2000 } }],
    fileId: { type: String, default: null }, // optional reference doc
    // How students answer: "file" = one PDF/Word for the whole assignment ·
    // "per_question" = a separate answer per question (typed text and/or a PDF/Word file)
    answerMode: { type: String, enum: ["file", "per_question"], default: "file" },
    maxMarks: { type: Number, default: 10, min: 1, max: 1000 },
    groupIds: [String], // classrooms and/or groups
    studentEmails: { type: [String], index: true },
    dueAt: { type: Date, default: null },
    // Teacher messages posted on this assignment (e.g. "deadline extended", "Q3 typo fixed")
    announcements: [{ text: { type: String, maxlength: 2000 }, at: { type: Date, default: Date.now } }],
  },
  { timestamps: true }
);

// Personal vs institution workspace (see services/workspaceContext.js)
homeworkSchema.plugin(workspaceScope, { ownerField: "ownerId" });


const submissionSchema = new mongoose.Schema(
  {
    homeworkId: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true },
    name: { type: String, default: "" },
    s3Key: { type: String, default: "" }, // whole-assignment file ("file" mode)
    fileName: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },
    note: { type: String, default: "", maxlength: 2000 },
    // "per_question" mode: one entry per answered question
    answers: {
      type: [new mongoose.Schema({
        qIndex: { type: Number, required: true },
        text: { type: String, default: "", maxlength: 10000 },
        s3Key: { type: String, default: "" }, fileName: { type: String, default: "" }, fileSize: { type: Number, default: 0 },
      }, { _id: false })],
      default: [],
    },
    submittedAt: { type: Date, default: Date.now },
    marks: { type: Number, default: null },
    feedback: { type: String, default: "", maxlength: 5000 },
    gradedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
submissionSchema.index({ homeworkId: 1, email: 1 }, { unique: true });

export const Homework = mongoose.models.Homework || mongoose.model("Homework", homeworkSchema);
export const HomeworkSubmission = mongoose.models.HomeworkSubmission || mongoose.model("HomeworkSubmission", submissionSchema);
