import "dotenv/config";
import mongoose from "mongoose";
import UserFile from "../models/userFile.js";
import Topic from "../models/topic.js";
import PermissionSection from "../models/permissionSection.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import SectionGrant from "../models/sectionGrant.js";

const dryRun = process.argv.includes("--dry-run");

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
  await mongoose.connect(process.env.MONGODB_URI);

  const files = await UserFile.find({}).select("_id").lean();
  const validIds = files.map((f) => String(f._id));
  const validObjectIds = files.map((f) => f._id);
  const validSet = new Set(validIds);

  const [assigns, sections, grants, topics] = await Promise.all([
    ClassDocAssignment.find({}).select("_id fileId groupId").lean(),
    PermissionSection.find({}).select("_id fileId").lean(),
    SectionGrant.find({}).select("_id fileId").lean(),
    Topic.find({}).select("_id fileId").lean(),
  ]);

  const orphanAssignIds = assigns.filter((x) => !validSet.has(String(x.fileId))).map((x) => x._id);
  const orphanSectionIds = sections.filter((x) => !validSet.has(String(x.fileId))).map((x) => x._id);
  const orphanGrantIds = grants.filter((x) => !validSet.has(String(x.fileId))).map((x) => x._id);
  const orphanTopicIds = topics.filter((x) => !validSet.has(String(x.fileId))).map((x) => x._id);

  console.log("Orphaned records found:", {
    validFiles: validObjectIds.length,
    classDocAssignments: orphanAssignIds.length,
    permissionSections: orphanSectionIds.length,
    sectionGrants: orphanGrantIds.length,
    topics: orphanTopicIds.length,
  });

  if (!dryRun) {
    const res = await Promise.all([
      orphanAssignIds.length ? ClassDocAssignment.deleteMany({ _id: { $in: orphanAssignIds } }) : { deletedCount: 0 },
      orphanSectionIds.length ? PermissionSection.deleteMany({ _id: { $in: orphanSectionIds } }) : { deletedCount: 0 },
      orphanGrantIds.length ? SectionGrant.deleteMany({ _id: { $in: orphanGrantIds } }) : { deletedCount: 0 },
      orphanTopicIds.length ? Topic.deleteMany({ _id: { $in: orphanTopicIds } }) : { deletedCount: 0 },
    ]);
    console.log("Deleted orphaned records:", {
      classDocAssignments: res[0].deletedCount,
      permissionSections: res[1].deletedCount,
      sectionGrants: res[2].deletedCount,
      topics: res[3].deletedCount,
    });
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
