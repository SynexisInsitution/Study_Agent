/**
 * liveViva.js — real-time voice viva over WebSocket.
 *
 * Browser captures the mic (getUserMedia / MediaRecorder, webm-opus) and streams
 * chunks here; this server relays them to Deepgram live STT (key never leaves
 * the server), streams captions back, detects end of answer, grades with the
 * AI brain and speaks the feedback + next question via Deepgram TTS.
 *
 *   ws(s)://<api>/ws/viva?token=<JWT>&sessionId=<id>
 *
 * Client → server
 *   binary                         audio chunk of the current answer
 *   {type:"answer_start"}          student starts answering (new MediaRecorder)
 *   {type:"answer_end"}            student pressed "Done"
 *   {type:"answer_cancel"}         drop the current answer without grading
 *   {type:"repeat"}                speak the current question again
 *   {type:"proctor", event:"fullscreen_exit"|"tab_hidden"}
 *
 * Server → client
 *   {type:"state", session}                         public session view
 *   {type:"speak", text, audio(base64 mp3), next:"answer"|"done"}
 *   {type:"transcript", text, isFinal}              live captions
 *   {type:"thinking"}                               grading in progress
 *   {type:"evaluated", evaluated, session}
 *   {type:"completed", session}
 *   {type:"error", message}
 */
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import EvaluationSession from "./evaluationSession.js";
import { textToSpeech } from "./textToSpeech.js";
import { submitAnswer, publicView, finishViva } from "./evaluation.js";

const DG_LIVE = "wss://api.deepgram.com/v1/listen";
const SILENCE_MS = 3500;     // auto-submit after this much silence once the student has spoken
const DEFAULT_ANSWER_SEC = 90; // per-answer cap unless the assignment sets one
const FINAL_FLUSH_MS = 1500; // wait for Deepgram's last results after closing

function openDeepgram() {
  const params = new URLSearchParams({
    model: "nova-3",
    language: "en",
    smart_format: "true",
    punctuate: "true",
    interim_results: "true",
    endpointing: "300",
  });
  return new WebSocket(`${DG_LIVE}?${params}`, {
    headers: { Authorization: `Token ${process.env.DEEP_GRAM}` },
  });
}

async function speakPayload(text, next) {
  let audio = null;
  try {
    audio = (await textToSpeech(text)).toString("base64");
  } catch (e) {
    console.warn("[liveViva] TTS failed, client will fall back to text:", e.message);
  }
  return { type: "speak", text, audio, next };
}

// ── Live state for the teacher's "Live monitor" (in-memory, per server process) ──
const live = new Map(); // sessionId -> { connected, phase, caption, examiner, lastEvaluated, events[], updatedAt }
const studentSockets = new Map(); // sessionId -> WebSocket
const monitorSockets = new Map(); // sessionId -> Set<WebSocket>
const disconnectTimers = new Map(); // sessionId -> NodeJS.Timeout (2-min auto-complete)
const RECONNECT_GRACE_MS = 2 * 60 * 1000;
const sendJson = (ws, obj) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(obj));

const touch = (id, patch) => {
  const cur = live.get(id) || { connected: false, phase: "ready", caption: "", examiner: "", lastEvaluated: null, events: [] };
  live.set(id, { ...cur, ...patch, updatedAt: Date.now() });
};
const logEvent = (id, text) => {
  const cur = live.get(id);
  if (cur) cur.events = [...cur.events, { text, at: Date.now() }].slice(-30);
  if (mongoose.isValidObjectId(id)) {
    EvaluationSession.updateOne(
      { _id: id },
      { $push: { activityLog: { $each: [{ text, at: new Date() }], $slice: -100 } } }
    ).catch(() => {});
  }
};
export const getLiveState = (sessionId) => live.get(String(sessionId)) || null;

export function attachLiveViva(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname !== "/ws/viva") return; // let other upgrade handlers (if any) deal with it
    try {
      const user = jwt.verify(url.searchParams.get("token") || "", process.env.JWT_SECRET);
      const sessionId = url.searchParams.get("sessionId");
      const role = url.searchParams.get("role");
      if (!mongoose.isValidObjectId(sessionId)) throw new Error("bad session");
      if (role === "monitor") {
        if (user.role !== "teacher" && user.role !== "institution_admin") throw new Error("forbidden");
        wss.handleUpgrade(req, socket, head, (ws) => handleMonitor(ws, sessionId));
      } else {
        wss.handleUpgrade(req, socket, head, (ws) => handle(ws, String(user.userId), sessionId));
      }
    } catch {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
    }
  });

  console.log("🎙️  Live viva WebSocket ready at /ws/viva");
}

async function handleMonitor(ws, sessionId) {
  const monitorId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let map = monitorSockets.get(sessionId);
  if (!map) { map = new Map(); monitorSockets.set(sessionId, map); }
  map.set(monitorId, ws);

  // Ask the student's client to initiate a WebRTC offer for this specific monitorId
  const stu = studentSockets.get(sessionId);
  if (stu?.readyState === WebSocket.OPEN) sendJson(stu, { type: "rtc_watch", monitorId });

  ws.on("message", (data, isBinary) => {
    if (isBinary) return;
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.type === "rtc_answer" || msg.type === "rtc_ice") {
      sendJson(studentSockets.get(sessionId), { ...msg, monitorId });
    }
  });

  ws.on("close", () => {
    map.delete(monitorId);
    if (!map.size) monitorSockets.delete(sessionId);
  });
}

async function handle(ws, userId, sessionId) {
  const sendRaw = (obj) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(obj));
  // Mirror everything the student sees into the live-monitor state.
  const send = (obj) => {
    switch (obj.type) {
      case "speak": touch(sessionId, { phase: obj.next === "done" ? "completed" : "speaking", examiner: obj.text, caption: "" }); break;
      case "transcript": touch(sessionId, { phase: "listening", caption: obj.text }); break;
      case "thinking": touch(sessionId, { phase: "thinking" }); break;
      case "evaluated":
        touch(sessionId, { lastEvaluated: { transcript: obj.transcript, ...obj.evaluated } });
        logEvent(sessionId, `Answered · ${obj.evaluated?.verdict || ""} ${obj.evaluated?.score ?? ""}`.trim());
        break;
      case "completed": touch(sessionId, { phase: "completed" }); logEvent(sessionId, "Viva completed"); break;
      case "error": touch(sessionId, { phase: "error" }); logEvent(sessionId, `Error: ${obj.message}`); break;
    }
    return sendRaw(obj);
  };
  studentSockets.set(sessionId, ws);
  touch(sessionId, { connected: true });
  logEvent(sessionId, "Student connected");
  const existingMonitors = monitorSockets.get(sessionId);
  if (existingMonitors?.size) {
    existingMonitors.forEach((_, monitorId) => sendRaw({ type: "rtc_watch", monitorId }));
  }

  let session = await EvaluationSession.findOne({ _id: sessionId, userId });
  if (!session) {
    send({ type: "error", message: "Viva session not found" });
    return ws.close();
  }

  // Cancel any pending 2-min disconnect auto-complete timer
  const pendingTimer = disconnectTimers.get(sessionId);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    disconnectTimers.delete(sessionId);
  }

  // If student disconnected > 2 mins ago, auto-complete & block rejoin
  if (
    session.status === "in_progress" &&
    session.lastDisconnectedAt &&
    Date.now() - new Date(session.lastDisconnectedAt).getTime() > RECONNECT_GRACE_MS
  ) {
    await finishViva(session);
    logEvent(sessionId, "Auto-completed (rejoin after 2 min disconnect limit)");
    touch(sessionId, { phase: "completed", connected: false });
    send({ type: "completed", session: publicView(session) });
    return;
  }

  if (session.lastDisconnectedAt) {
    session.lastDisconnectedAt = null;
    await EvaluationSession.updateOne({ _id: sessionId }, { $set: { lastDisconnectedAt: null } }).catch(() => {});
  }

  // ── per-answer state ──
  let dg = null;
  let pending = [];      // audio chunks received before Deepgram is open
  let finals = [];       // finalized transcript pieces
  let interim = "";
  let silenceTimer = null;
  let capTimer = null;
  let answering = false;
  let busy = false;      // grading / speaking

  const clearTimers = () => {
    clearTimeout(silenceTimer);
    clearTimeout(capTimer);
    silenceTimer = capTimer = null;
  };

  const currentQuestionText = () => session.questions[session.currentIndex]?.question || "";

  async function speakQuestion(prefix = "") {
    const q = currentQuestionText();
    const n = session.currentIndex + 1;
    const text = `${prefix}${prefix ? " " : ""}Question ${n} of ${session.questions.length}. ${q}`;
    send(await speakPayload(text, "answer"));
  }

  function startAnswer() {
    if (busy || answering || session.status !== "in_progress") return;
    answering = true;
    finals = [];
    interim = "";
    pending = [];

    dg = openDeepgram();
    dg.on("open", () => {
      pending.forEach((c) => dg.send(c));
      pending = [];
    });
    dg.on("message", (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (msg.type !== "Results") return;
      const text = msg.channel?.alternatives?.[0]?.transcript || "";
      if (msg.is_final) {
        if (text) finals.push(text);
        interim = "";
      } else {
        interim = text;
      }
      const full = [...finals, interim].filter(Boolean).join(" ");
      send({ type: "transcript", text: full, isFinal: !!msg.is_final });

      if (text) {
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => endAnswer("silence"), SILENCE_MS);
      }
    });
    dg.on("error", (e) => {
      console.error("[liveViva] Deepgram error:", e.message);
      send({ type: "error", message: "Speech service error, please press Done and retry" });
    });

    capTimer = setTimeout(() => endAnswer("timeout"), (session.answerTimeSec || DEFAULT_ANSWER_SEC) * 1000);
  }

  async function closeDeepgram() {
    const conn = dg;
    dg = null;
    if (!conn) return;
    await new Promise((resolve) => {
      const done = () => resolve();
      const t = setTimeout(done, FINAL_FLUSH_MS);
      conn.once("close", () => { clearTimeout(t); done(); });
      if (conn.readyState === WebSocket.OPEN) conn.send(JSON.stringify({ type: "CloseStream" }));
      else if (conn.readyState === WebSocket.CONNECTING) conn.once("open", () => conn.send(JSON.stringify({ type: "CloseStream" })));
      else done();
    });
    try { conn.terminate(); } catch { /* ignore */ }
  }

  async function endAnswer(reason) {
    if (!answering) return;
    answering = false;
    busy = true;
    clearTimers();
    send({ type: "thinking", reason });

    try {
      await closeDeepgram();
      const transcript = [...finals, interim].filter(Boolean).join(" ").trim();

      const result = await submitAnswer({ sessionId, userId, transcript });
      session = result.session;
      send({ type: "evaluated", transcript, evaluated: result.evaluated, session: publicView(session) });

      if (session.status === "completed") {
        send({ type: "completed", session: publicView(session) });
        const summary = session.report?.summary || `You scored ${session.totalScore} out of ${session.maxScore}.`;
        send(await speakPayload(`${result.evaluated.feedback} That was the last question. ${summary}`, "done"));
      } else {
        await speakQuestion(result.evaluated.feedback || "");
      }
    } catch (e) {
      console.error("[liveViva] grading failed:", e.message);
      send({ type: "error", message: "Could not evaluate that answer. Please answer again." });
    } finally {
      busy = false;
    }
  }

  ws.on("message", async (data, isBinary) => {
    if (isBinary) {
      if (!answering) return;
      if (dg?.readyState === WebSocket.OPEN) dg.send(data);
      else pending.push(data);
      return;
    }
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }

    switch (msg.type) {
      case "answer_start":
        startAnswer();
        break;
      case "answer_end":
        endAnswer("manual");
        break;
      case "answer_cancel":
        if (answering) {
          answering = false;
          clearTimers();
          await closeDeepgram();
        }
        break;
      case "repeat":
        if (!busy && !answering && session.status === "in_progress") await speakQuestion();
        break;
      case "end_session":
        answering = false;
        clearTimers();
        await closeDeepgram().catch(() => {});
        if (session.status === "in_progress") {
          session = await finishViva(session);
          logEvent(sessionId, "Session ended by student");
        }
        send({ type: "completed", session: publicView(session) });
        break;
      case "rtc_offer":
      case "rtc_ice": {
        const mons = monitorSockets.get(sessionId);
        if (mons) {
          if (msg.monitorId && mons.has(msg.monitorId)) sendJson(mons.get(msg.monitorId), msg);
          else mons.forEach((m) => sendJson(m, msg));
        }
        break;
      }
      case "proctor": {
        const field = msg.event === "fullscreen_exit" ? "fullscreenExits" : msg.event === "tab_hidden" ? "tabSwitches" : null;
        if (field) {
          await EvaluationSession.updateOne({ _id: sessionId }, { $inc: { [field]: 1 } });
          session[field] = (session[field] || 0) + 1;
          logEvent(sessionId, field === "tabSwitches" ? "⚠ Switched tab" : "⚠ Left full screen");
        }
        break;
      }
    }
  });

  ws.on("close", async () => {
    if (studentSockets.get(sessionId) === ws) studentSockets.delete(sessionId);
    const mons = monitorSockets.get(sessionId);
    if (mons) mons.forEach((m) => sendJson(m, { type: "rtc_offline" }));
    touch(sessionId, { connected: false });
    logEvent(sessionId, "Student disconnected");
    clearTimers();
    answering = false;
    await closeDeepgram().catch(() => {});

    // Start 2-minute grace timer: if student doesn't rejoin within 2 mins, mark completed & evaluate
    if (session?.status === "in_progress") {
      await EvaluationSession.updateOne({ _id: sessionId }, { $set: { lastDisconnectedAt: new Date() } }).catch(() => {});
      const prev = disconnectTimers.get(sessionId);
      if (prev) clearTimeout(prev);
      disconnectTimers.set(
        sessionId,
        setTimeout(async () => {
          disconnectTimers.delete(sessionId);
          if (studentSockets.has(sessionId)) return;
          try {
            const latest = await EvaluationSession.findById(sessionId);
            if (latest && latest.status === "in_progress") {
              await finishViva(latest);
              logEvent(sessionId, "Auto-completed (did not rejoin within 2 mins)");
              touch(sessionId, { phase: "completed", connected: false });
            }
          } catch (e) {
            console.error("[liveViva] 2-min auto-complete failed:", e.message);
          }
        }, RECONNECT_GRACE_MS)
      );
    }
  });

  // ── greet ──
  send({ type: "state", session: publicView(session) });
  if (session.status === "completed") {
    send({ type: "completed", session: publicView(session) });
  } else {
    const intro = session.currentIndex === 0
      ? "Hi! I'm your viva examiner. I'll ask you a few questions. Answer out loud, and press Done when you finish, or just pause for a few seconds."
      : "Welcome back. Let's continue.";
    await speakQuestion(intro);
  }
}

export default attachLiveViva;
