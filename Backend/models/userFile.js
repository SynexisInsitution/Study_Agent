import mongoose from "mongoose";
import { workspaceScope } from "../services/workspaceContext.js";

const userFileSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    s3Key: { type: String, required: true },
    fileSize: { type: Number, required: true },
    fileHash: { type: String, sparse: true, index: true }, // SHA256 hash for deduplication
    assignedTo: [{ type: String }], // Array of emails that have been assigned this file
    assignedDepartments: [{
      departmentId: { type: String },
      name: { type: String },
      code: { type: String, default: "" },
      assignedBy: { type: String },
      assignedAt: { type: Date, default: Date.now },
    }],
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Personal vs institution workspace (see services/workspaceContext.js)
userFileSchema.plugin(workspaceScope, { ownerField: "userId" });


// Files shared with a student are looked up by email in assignedTo
userFileSchema.index({ assignedTo: 1 });
// Delete checks whether other entries still share the S3 object
userFileSchema.index({ s3Key: 1 });

const UserFile = mongoose.model("UserFile", userFileSchema);
export default UserFile;
