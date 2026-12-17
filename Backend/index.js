import "dotenv/config";
import "./instrumentation.js";

import express from "express";
import cors from "cors";

// Mongo connect (your existing file)
import connectDB from "./models/MongoConnect.js";

// Your routes
import apiRoutes from "./Route/Route.js";
import internalMcpRoutes from "./Route/internalMcpRoutes.js";
import { attachLiveViva } from "./evaluation/liveViva.js";

// MCP client imports
// import { Client } from "@modelcontextprotocol/sdk/client/index.js";
// import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const app = express();

console.log("🚀 Express starting...");

app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:3001", // Admin panel (Admin/)
      ...(process.env.ADMIN_ORIGIN ? [process.env.ADMIN_ORIGIN] : []),
      "https://agentstudy.vercel.app",
      "https://studyagent.krishnafauj.in",
      "https://adminstudyagent.krishnafauj.in",
      
    ],
    credentials: true
  })
);

// gzip JSON responses. Skips SSE (chat streaming) so tokens are not buffered.
// Loaded optionally so the server still boots before `npm install` is run.
const compression = (await import("compression").catch(() => null))?.default;
if (compression) {
  app.use(compression({
    filter: (req, res) =>
      !String(res.getHeader("Content-Type") || "").includes("text/event-stream") &&
      !req.headers.accept?.includes("text/event-stream") &&
      compression.filter(req, res),
  }));
} else {
  console.warn("compression not installed — run `npm install` in Backend");
}

app.use(express.json());

app.use("/api", apiRoutes);
app.use("/api/internal", internalMcpRoutes); // MCP-only internal routes

// const transport = new StdioClientTransport({
//   command: "node",
//   args: ["../my-mcp-server/server.js"]
// });

// const mcpClient = new Client(
//   {
//     name: "express-client",
//     version: "1.0.0"
//   },
//   {
//     capabilities: {}
//   }
// );

// await mcpClient.connect(transport);

// console.log("✅ Connected to MCP server");

// // graceful shutdown
// process.on("SIGINT", async () => {
//   console.log("Shutting down MCP connection...");
//   await mcpClient.close();
//   process.exit(0);
// });
// ===============================
// TEST ROUTE
// ===============================

// app.get("/test", async (req, res) => {

//   try {

//     const result = await mcpClient.request({
//       method: "tools/call",
//       params: {
//         name: "sayHello",
//         arguments: {
//           name: "Krishna"
//         }
//       }
//     });

//     res.json(result);

//   } catch (err) {

//     console.error("MCP error:", err);

//     res.status(500).json({ error: "MCP failed" });
//   }
// });


const PORT = process.env.PORT || 4000;

async function startServer() {

  try {

    await connectDB();

    console.log("MongoDB connected");

    const server = app.listen(PORT, () => {

      console.log(`Server running on port ${PORT}`);

    });

    attachLiveViva(server); // real-time voice viva at /ws/viva

  } catch (err) {

    console.error("Startup error:", err);

  }
}

startServer();
