/**
 * Suggested by Claude: shared TEST-DATABASE-ONLY setup for the scripts in this folder
 * (dataFlowTests.mjs, roleFlowTests.mjs, apiAllTests.mjs). vivaStreamFlowTests.mjs has the same guards inline.
 *
 *   • Settings: Backend/.env (API keys) + Backend/.env.test (wins: TEST_DB_NAME, TEST_MONGODB_URI, JWT_SECRET)
 *   • Refuses to run unless .env.test exists and the database name contains "test"
 *   • Starts its OWN API instance in this process on the test DB — never calls the dev server
 */
import dotenv from "dotenv";
import fs from "fs";
import http from "node:http";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

const BACKEND = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(BACKEND, ".env") });
dotenv.config({ path: path.join(BACKEND, ".env.test"), override: true });

export const TEST_DB = process.env.TEST_DB_NAME || "synexis_test";

/** Connects mongoose to the test DB and serves the real routes on a free port. Returns { base, close }. */
export async function startTestApi() {
  if (!fs.existsSync(path.join(BACKEND, ".env.test"))) throw new Error("Backend/.env.test not found — copy .env.test.example to .env.test first");
  if (!/test/i.test(TEST_DB)) throw new Error(`TEST_DB_NAME must contain "test" (got "${TEST_DB}") — refusing to touch a real database`);
  const uri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  if (!uri || !process.env.JWT_SECRET) throw new Error("Set TEST_MONGODB_URI (or MONGODB_URI) and JWT_SECRET (run from Backend/)");
  delete process.env.REDIS; delete process.env.REDIS_URL; // in-memory cache / rate limit, nothing shared with dev

  await mongoose.connect(uri, { dbName: TEST_DB });
  const name = mongoose.connection.db.databaseName;
  if (name !== TEST_DB) throw new Error(`Connected to "${name}", expected "${TEST_DB}" — stopping`);

  const { default: express } = await import("express");
  const { default: apiRoutes } = await import("../Route/Route.js");
  const { default: internalRoutes } = await import("../Route/internalMcpRoutes.js");
  const app = express();
  app.use(express.json());
  app.use("/api", apiRoutes);
  app.use("/api/internal", internalRoutes); // same mount as index.js
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  return { base, close: () => new Promise((r) => server.close(r)), routers: { api: apiRoutes, internal: internalRoutes } };
}
