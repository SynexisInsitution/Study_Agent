/**
 * Wipe the Synexis database for clean testing.
 *
 *   node scripts/resetDb.js              → shows what would be deleted (dry run)
 *   node scripts/resetDb.js --yes        → deletes every document, keeps collections + indexes
 *   node scripts/resetDb.js --yes --drop → drops the whole database (indexes rebuild on next server start)
 *
 * Uses MONGODB_URI from Backend/.env. Refuses to run when NODE_ENV=production.
 * Files in S3 are NOT deleted.
 */
import "dotenv/config";
import mongoose from "mongoose";

const yes = process.argv.includes("--yes");
const drop = process.argv.includes("--drop");

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to reset: NODE_ENV=production");
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set in .env");
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const name = db.databaseName;
const cols = (await db.listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith("system."));

console.log(`Database: ${name}`);
let total = 0;
for (const c of cols) {
  const n = await db.collection(c).countDocuments();
  total += n;
  console.log(`  ${c.padEnd(28)} ${n}`);
}
console.log(`  ${"TOTAL".padEnd(28)} ${total}`);

if (!yes) {
  console.log("\nDry run — nothing deleted. Re-run with --yes to wipe (add --drop to drop the database).");
} else if (drop) {
  await db.dropDatabase();
  console.log(`\nDropped database "${name}".`);
} else {
  for (const c of cols) await db.collection(c).deleteMany({});
  console.log(`\nDeleted ${total} documents from ${cols.length} collections in "${name}".`);
}

await mongoose.disconnect();
