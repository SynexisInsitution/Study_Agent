/**
 * One-off migration to workspaces.
 *
 *   node scripts/migrateWorkspaces.js        → dry run: shows what would change
 *   node scripts/migrateWorkspaces.js --yes  → applies it
 *
 * 1. Teachers who already belong to an institution: their existing classrooms, groups,
 *    docs, vivas and assignments move into that institution's workspace (that's where
 *    they were being used). Independent teachers' data stays Personal (workspaceId = null).
 * 2. Replaces the old unique index { ownerId, name } on studentgroups with
 *    { ownerId, workspaceId, name } so the same class name can exist in two workspaces.
 * Safe to run more than once.
 */
import "dotenv/config";
import mongoose from "mongoose";

const yes = process.argv.includes("--yes");
await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;

const targets = [
  ["studentgroups", "ownerId"],
  ["userfiles", "userId"],
  ["vivaassignments", "ownerId"],
  ["homeworks", "ownerId"],
];

const users = await db.collection("users").find({ role: "teacher", institutionId: { $ne: null } }).project({ email: 1, institutionId: 1 }).toArray();
console.log(`Teachers with an institution: ${users.length}${yes ? "" : "  (dry run)"}`);
let total = 0;
for (const u of users) {
  const ws = String(u.institutionId);
  const uid = String(u._id);
  const parts = [];
  for (const [col, field] of targets) {
    const filter = { [field]: uid, $or: [{ workspaceId: { $exists: false } }, { workspaceId: null }] };
    const n = await db.collection(col).countDocuments(filter);
    if (n && yes) await db.collection(col).updateMany(filter, { $set: { workspaceId: ws } });
    if (n) parts.push(`${col} ${n}`);
    total += n;
  }
  if (parts.length) console.log(`  ${u.email} → ${ws}: ${parts.join(", ")}`);
}

const idx = await db.collection("studentgroups").indexes().catch(() => []);
const old = idx.find((i) => i.name === "ownerId_1_name_1");
if (old) {
  console.log(`\nOld index ownerId_1_name_1 found${yes ? " — dropping" : " — would drop"}`);
  if (yes) await db.collection("studentgroups").dropIndex("ownerId_1_name_1");
}
if (yes) {
  await db.collection("studentgroups").createIndex({ ownerId: 1, workspaceId: 1, name: 1 }, { unique: true });
  console.log("Ensured index ownerId_1_workspaceId_1_name_1");
}

console.log(`\n${yes ? "Moved" : "Would move"} ${total} records.${yes ? "" : " Re-run with --yes to apply."}`);
await mongoose.disconnect();
