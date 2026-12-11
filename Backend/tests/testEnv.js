import "dotenv/config";
delete process.env.REDIS;
delete process.env.REDIS_URL;
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET ||= "test-jwt-secret-sync-audit";

const { default: apiRoutes } = await import("../Route/Route.js");
const { getRedis } = await import("../services/redis.js");

const TEST_DB_NAME = process.env.TEST_DB_NAME || "study_agent_sync_test";

export async function createTestEnv() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required in Backend/.env to run the sync test suite");
  }

  await mongoose.connect(process.env.MONGODB_URI, { dbName: TEST_DB_NAME });

  const app = express();
  app.use(express.json());
  app.use("/api", apiRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  function signToken(user) {
    return jwt.sign(
      {
        userId: String(user._id),
        email: user.email,
        role: user.role,
        name: user.name || "",
      },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );
  }

  async function api(path, { method = "GET", user = null, workspace = null, body = undefined, headers: extraHeaders = {} } = {}) {
    const headers = { "Content-Type": "application/json", ...extraHeaders };
    if (user) headers.Authorization = `Bearer ${signToken(user)}`;
    if (workspace) headers["X-Workspace"] = String(workspace);

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, ok: res.ok, data };
  }

  async function resetDb() {
    const cols = mongoose.connection.collections;
    await Promise.all(Object.values(cols).map((c) => c.deleteMany({})));
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    const r = await getRedis().catch(() => null);
    if (r?.isOpen) await r.quit().catch(() => {});
    if (mongoose.connection.readyState >= 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }

  return { baseUrl, api, resetDb, close, signToken, dbName: TEST_DB_NAME };
}
