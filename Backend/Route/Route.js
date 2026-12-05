import express from "express";
const router = express.Router();
import { chatStreamHandler } from "./chat/chatStreamController.js";
import pipelineRoutes from "./pipelineRoutes.js";
import { ROUNDS_ENABLED } from "../services/features.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { cacheJson } from "../middleware/responseCache.js";

// Per-user limits: chat is expensive (LLM), everything else gets a generous cap.
const chatLimit = rateLimit({ name: "chat", windowMs: 60_000, max: 20, message: "You're sending messages too fast. Please wait a moment." });
const apiLimit = rateLimit({ name: "api", windowMs: 60_000, max: 300 });
// Heavy dashboards: same user, same URL within 30s gets the cached response.
const dashboardCache = cacheJson(30_000);
import { getChatHistory } from "./chat/chatHistoryController.js";
import { 
  getChatSessions, 
  getChatTitle, 
  updateChatTitle, 
  deleteChat, 
  initChat,
  getChatsByFile,
  getChatsByFolder
} from "./chat/chatSessionController.js";

import authRoutes from "./Auth/auth.js";
import fileRoutes from "./fileRoutes.js";
import topicRoutes from "./topicRoutes.js";
import suggestionRoutes from "./suggestionRoutes.js";
import recordsRoutes from "./recordsRoutes.js";
import accessRoutes from "./accessRoutes.js";
import groupRoutes from "./groupRoutes.js";
import institutionRoutes from "./institutionRoutes.js";
import adminRoutes from "./adminRoutes.js";
import teacherStudentRoutes from "./teacherStudentRoutes.js";
import teacherDocRoutes from "./teacherDocRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import accountRoutes from "./accountRoutes.js";
import studentRoutes from "./studentRoutes.js";
import evaluationRoutes from "../evaluation/evaluationRoutes.js";
import assignmentRoutes from "../evaluation/assignmentRoutes.js";
import homeworkRoutes from "./homeworkRoutes.js";
import streamRoutes from "./streamRoutes.js";
import { paginate } from "../middleware/paginate.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import { workspaceContext } from "../services/workspaceContext.js";
console.log("Route loaded");
router.use("/auth", authRoutes);

console.log('auth calling');
router.use(verifyToken);
router.use(workspaceContext); // X-Workspace: personal | <institutionId>
router.use(apiLimit);
router.get(["/teacher/overview", "/student/overview", "/student/docs"], dashboardCache);

// File storage endpoints (S3-backed)
router.use(fileRoutes);

// Topic hierarchy endpoints
router.use(topicRoutes);

// Suggestions endpoints
router.use(suggestionRoutes);

// Records & performance endpoints
router.use(recordsRoutes);

// Page-range access + knowledge-graph endpoints
router.use(accessRoutes);

// Student groups (reusable student lists)
router.use(groupRoutes);
if (ROUNDS_ENABLED) router.use(pipelineRoutes); // round pipelines (ROUNDS_ENABLED in .env)

// Institutions: teacher invitations and membership
router.use(institutionRoutes);
router.use(adminRoutes); // /admin/* — institution admin panel (Admin/ app)

// Teacher views over their students
router.use(teacherStudentRoutes);
router.use(teacherDocRoutes);

// Notifications + student classroom views
router.use(notificationRoutes);
router.use(accountRoutes); // /me/profile, /me/notification-prefs, /teacher/usage
router.use(studentRoutes);

// Voice viva / AI evaluation (Deepgram STT+TTS, gpt-4o-mini grader)
router.use(homeworkRoutes);
router.use(streamRoutes);
router.use(assignmentRoutes);
router.use(evaluationRoutes);

// Chat streaming
router.post("/chat-stream", chatLimit, chatStreamHandler);

// Chat history — GET /api/chat/:chatId/history?page=1&limit=50
router.get("/chat/:chatId/history", getChatHistory);

// Chat sessions list — GET /api/chats
router.get("/chats", getChatSessions);

// Chats by file — GET /api/chats/file/:fileId
router.get("/chats/file/:fileId", paginate("chats"), getChatsByFile);

// Chats by folder — GET /api/chats/folder/:folderId
router.get("/chats/folder/:folderId", paginate("chats"), getChatsByFolder);

// Single chat title — GET /api/chat/:chatId/title
router.get("/chat/:chatId/title", getChatTitle);

// Rename chat — PATCH /api/chat/:chatId/title
router.patch("/chat/:chatId/title", updateChatTitle);

// Init chat session (called on page load) — POST /api/chat/:chatId/init
router.post("/chat/:chatId/init", initChat);

// Delete chat — DELETE /api/chat/:chatId
router.delete("/chat/:chatId", deleteChat);

export default router;
