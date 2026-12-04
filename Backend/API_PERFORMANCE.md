# Study_Agent API list & performance notes

All routes are mounted under `/api` (internal MCP routes under `/api/internal`). ⚡ = changed in this pass.

## What was slow and what changed

| # | Problem | Where | Fix |
|---|---|---|---|
| 1 | **Blocking LLM calls in GET requests**: up to 15 sequential LLM calls before the response | `GET /teacher/overview`, `GET /teacher/topics/detail` (`ensureConceptLabels`) | Runs in the background with a guard against overlapping runs |
| 2 | **Missing index** on `StudentGroup."members.email"`: a full collection scan on ~14 queries (student home, chat, homework, notifications) | `models/studentGroup.js` | Added `{ "members.email": 1 }` and `{ ownerId: 1, linkedGroups: 1 }` |
| 3 | **Missing index** on `UserFile.assignedTo` (records/shared-files lookups) | `models/userFile.js` | Added `{ assignedTo: 1 }` |
| 4 | **Missing index** on `Notification."data.groupId"` (invite status per class) | `models/notification.js` | Added `{ "data.groupId": 1, type: 1, createdAt: -1 }` |
| 5 | **No compound index** for `fileId + status` / `assignmentId + status` on evaluation sessions (dashboards) | `evaluation/evaluationSession.js` | Added both compound indexes |
| 6 | **N+1**: one `UserFile.findOne` per assignment, then sequential sync | roster update (`groupRoutes` `afterRosterChange`), `POST /notifications/:id/respond` | One `$in` query and parallel `syncDocAccess` |
| 7 | **Sequential emails**: waited on SES/SMTP one by one | `POST` assign file (`fileRoutes`) | `Promise.allSettled` in parallel |

### Already fine
Most queries use `.lean()` + `.select()`, lists are paginated (`middleware/paginate.js`), notifications use `insertMany`, and section grants use `bulkWrite`. Chat messages and sessions already have good compound indexes.

### Left for later (lower impact)
- Add `compression` middleware in `index.js` (`npm i compression`) to gzip large JSON responses.
- `requireRole` hits the DB for the user on every request. Put `role` in the JWT or cache it for a short time.
- Institution teacher invites: per-email `updateMany` + `create` + email in a loop. Batch the DB writes and send emails in parallel.
- `accessRoutes` merge-sections: `.save()` in a loop. Convert to `bulkWrite` (a rare action, so low priority).
- `propagateGroup` (`groupRoutes`): one `StudentGroup.find` per linked classroom.

Indexes are built automatically by Mongoose on the next server start (autoIndex is on). On a large production DB, build them during low traffic.

# All APIs

## Route/Auth/auth.js

| Method | Path | Note |
|---|---|---|
| POST | `/` |  |
| POST | `/role` |  |
| GET | `/invite/:token` |  |

## Route/Route.js

| Method | Path | Note |
|---|---|---|
| POST | `/chat-stream` |  |
| GET | `/chat/:chatId/history` |  |
| GET | `/chats` |  |
| GET | `/chats/file/:fileId` |  |
| GET | `/chats/folder/:folderId` |  |
| GET | `/chat/:chatId/title` |  |
| PATCH | `/chat/:chatId/title` |  |
| POST | `/chat/:chatId/init` |  |
| DELETE | `/chat/:chatId` |  |

## Route/accessRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/access/:fileId/overview` |  |
| POST | `/access/:fileId/sections` |  |
| POST | `/access/:fileId/sections/import` |  |
| POST | `/access/:fileId/sections/merge` |  |
| POST | `/access/:fileId/sections/:sectionId/reparse` |  |
| DELETE | `/access/:fileId/sections/:sectionId` |  |
| POST | `/access/:fileId/grants` |  |
| POST | `/access/:fileId/grants/bulk` |  |
| GET | `/access/:fileId/grants` |  |
| DELETE | `/access/:fileId/grants/:grantId` |  |
| GET | `/access/:fileId/my-scope` |  |
| POST | `/access/:fileId/graph/build` |  |
| GET | `/access/:fileId/sections/:sectionId/pdf` |  |
| POST | `/access/:fileId/scoped-context` |  |

## Route/fileRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/files` |  |
| GET | `/files/:id` |  |
| POST | `/files/upload` |  |
| GET | `/files/:id/download` |  |
| PATCH | `/files/:id` |  |
| DELETE | `/files/:id` |  |
| POST | `/files/:id/assign` |  |
| POST | `/files/:id/revoke` |  |

## Route/groupRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/groups` |  |
| GET | `/groups/:groupId` |  |
| POST | `/groups` |  |
| PATCH | `/groups/:groupId` |  |
| DELETE | `/groups/:groupId` |  |
| POST | `/groups/:groupId/link` |  |
| DELETE | `/groups/:groupId/link/:linkedId` |  |
| GET | `/groups/:groupId/links` |  |

## Route/homeworkRoutes.js

| Method | Path | Note |
|---|---|---|
| POST | `/homework/generate-questions` |  |
| POST | `/homework` |  |
| GET | `/homework` |  |
| GET | `/homework/:id` |  |
| PATCH | `/homework/:id` |  |
| DELETE | `/homework/:id` |  |
| POST | `/homework/:id/announcements` |  |
| DELETE | `/homework/:id/announcements/:aid` |  |
| PATCH | `/homework/:id/submissions/:sid` |  |
| GET | `/student/homework` |  |
| POST | `/homework/:id/submit` |  |
| GET | `/homework/submissions/:sid/download` |  |

## Route/institutionRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/institutions/me` |  |
| POST | `/institutions/invites` |  |
| DELETE | `/institutions/invites/:inviteId` |  |
| DELETE | `/institutions/teachers/:userId` |  |

## Route/internalMcpRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/folder-context/:fileId` |  |
| GET | `/weak-topics/:fileId` |  |
| GET | `/rag-context` |  |

## Route/notificationRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/notifications` |  |
| POST | `/notifications/read-all` |  |
| POST | `/notifications/:id/read` |  |
| POST | `/notifications/:id/respond` |  |
| GET | `/student/classrooms` |  |

## Route/recordsRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/records` |  |
| GET | `/records/:fileId` |  |

## Route/streamRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/teacher/classrooms/:id/stream` |  |
| GET | `/teacher/recent-work` |  |
| GET | `/teacher/calendar` |  |
| POST | `/teacher/classrooms/:id/announcements` |  |
| POST | `/teacher/classrooms/:id/events` |  |
| DELETE | `/teacher/events/:eid` |  |
| POST | `/teacher/classrooms/:id/comments` |  |
| DELETE | `/teacher/comments/:cid` |  |
| POST | `/student/classrooms/:id/comments` |  |
| PATCH | `/teacher/announcements/:aid` |  |
| DELETE | `/teacher/announcements/:aid` |  |

## Route/studentRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/student/overview` |  |
| GET | `/student/classrooms/:id/overview` |  |
| GET | `/student/docs` |  |
| GET | `/student/docs/:fileId/sections/:sectionId` |  |
| GET | `/student/results` |  |
| GET | `/student/calendar` |  |
| GET | `/student/vivas/:sessionId` |  |

## Route/suggestionRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/suggestions` |  |

## Route/teacherDocRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/teacher/docs` |  |
| GET | `/teacher/docs/:id` |  |
| GET | `/teacher/docs/:id/sections` |  |
| GET | `/teacher/docs/:id/access` |  |
| GET | `/teacher/docs/:id/sections/:sectionId` |  |
| PUT | `/teacher/docs/:id/classes/:groupId` |  |
| DELETE | `/teacher/docs/:id/classes/:groupId` |  |
| POST | `/teacher/docs/:id/sync` |  |
| PUT | `/teacher/docs/:id/classes/:groupId/overrides` |  |

## Route/teacherStudentRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/teacher/invites` |  |
| POST | `/teacher/invites/resend` |  |
| GET | `/teacher/students/:email` |  |
| GET | `/teacher/overview` | ⚡ LLM relabel moved to background |
| GET | `/teacher/students` |  |
| GET | `/teacher/classrooms/:id/overview` |  |
| POST | `/teacher/students/verify` |  |
| GET | `/teacher/vivas/:sessionId` |  |
| GET | `/teacher/assignments` |  |
| GET | `/teacher/topics/detail` | ⚡ LLM relabel moved to background |
| GET | `/teacher/live-vivas` |  |

## Route/topicRoutes.js

| Method | Path | Note |
|---|---|---|
| POST | `/topics/process/:fileId` |  |
| GET | `/topics/progress/:fileId` |  |
| GET | `/topics/:fileId` |  |
| GET | `/topics/topic/:topicId` |  |
| POST | `/topics/search` |  |

## evaluation/assignmentRoutes.js

| Method | Path | Note |
|---|---|---|
| GET | `/evaluation/assignments` |  |
| POST | `/evaluation/assignments/generate-questions` |  |
| POST | `/evaluation/assignments` |  |
| PATCH | `/evaluation/assignments/:id` |  |
| DELETE | `/evaluation/assignments/:id` |  |
| GET | `/evaluation/assignments/:id/live/:sessionId` |  |
| GET | `/evaluation/assignments/:id/results` |  |
| POST | `/evaluation/assignments/:id/start` |  |
| POST | `/evaluation/sessions/:sessionId/end` |  |

## evaluation/evaluationRoutes.js

| Method | Path | Note |
|---|---|---|
| POST | `/evaluation/stt` |  |
| POST | `/evaluation/tts` |  |
| POST | `/evaluation/start` |  |
| GET | `/evaluation` |  |
| GET | `/evaluation/:sessionId` |  |
| GET | `/evaluation/:sessionId/question/audio` |  |
| POST | `/evaluation/:sessionId/answer` |  |
| POST | `/evaluation/:sessionId/finish` |  |
