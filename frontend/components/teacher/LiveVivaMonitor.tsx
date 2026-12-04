"use client";

// Teacher's live monitor for one student's viva: mirrors what the student sees
// (question, examiner speech, live captions, score) plus integrity events. Polls every 2s.
import { useEffect, useRef, useState } from "react";
import { X, Mic, Radio, ShieldAlert, Volume2, VolumeX, Loader2, CheckCircle2, WifiOff, Video } from "lucide-react";
import api from "@/lib/axios/api";
import { liveVivaUrl } from "@/src/viva/services";

type Live = {
  connected: boolean;
  phase: string;
  caption: string;
  examiner: string;
  lastEvaluated: { transcript?: string; verdict?: string; score?: number; feedback?: string } | null;
  events: { text: string; at: number }[];
};
type AnsweredQ = {
  topic: string;
  question: string;
  transcript: string | null;
  score: number | null;
  verdict: string | null;
  feedback: string | null;
};
type Sess = {
  status: string; currentIndex: number; totalQuestions: number; totalScore: number; maxScore: number; difficulty: string;
  currentQuestion: { index: number; topic: string; question: string } | null;
  answered?: AnsweredQ[];
  userEmail: string; tabSwitches: number; fullscreenExits: number;
};

const PHASE: Record<string, [string, string]> = {
  ready: ["Not started yet", "text-neutral-400"],
  speaking: ["Examiner is speaking", "text-sky-400"],
  listening: ["Student is answering", "text-emerald-400"],
  thinking: ["Evaluating answer…", "text-amber-400"],
  completed: ["Viva complete", "text-teal-400"],
  error: ["Connection problem", "text-red-400"],
};
const verdictTone = (v?: string) => (v === "correct" ? "text-emerald-400" : v === "partial" ? "text-amber-400" : "text-red-400");

export default function LiveVivaMonitor({ assignmentId, sessionId, email, onClose }: { assignmentId: string; sessionId: string; email: string; onClose: () => void }) {
  const [d, setD] = useState<{ session: Sess; live: Live } | null>(null);
  const [err, setErr] = useState("");
  const [hasVideo, setHasVideo] = useState(false);
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let stop = false;
    const load = () => api.get(`/api/evaluation/assignments/${assignmentId}/live/${sessionId}`)
      .then((r) => { if (!stop) { setD(r.data); setErr(""); } })
      .catch(() => !stop && setErr("Could not load live view"));
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 2000); // skip while tab hidden
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", esc);
    return () => { stop = true; clearInterval(t); window.removeEventListener("keydown", esc); };
  }, [assignmentId, sessionId]);

  const s = d?.session; const l = d?.live;
  const done = s?.status === "completed";
  const [label, tone] = PHASE[done ? "completed" : l?.phase || "ready"] || PHASE.ready;

  // Live-only WebRTC video receiver (zero video stored on server)
  useEffect(() => {
    if (!l?.connected || done) return;
    let closed = false;
    let pc: RTCPeerConnection | null = null;
    const ws = new WebSocket(`${liveVivaUrl(sessionId)}&role=monitor`);
    const sendSig = (obj: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(obj));

    ws.onmessage = async (ev) => {
      if (closed) return;
      let msg: { type?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === "rtc_offer" && msg.sdp) {
        pc?.close();
        pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc.ontrack = (e) => {
          if (videoRef.current && e.streams[0]) {
            videoRef.current.srcObject = e.streams[0];
            setHasVideo(true);
          }
        };
        pc.onicecandidate = (e) => {
          if (e.candidate) sendSig({ type: "rtc_ice", candidate: e.candidate });
        };
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        sendSig({ type: "rtc_answer", sdp: ans });
      } else if (msg.type === "rtc_ice" && msg.candidate && pc) {
        pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else if (msg.type === "rtc_offline") {
        setHasVideo(false);
      }
    };

    return () => {
      closed = true;
      pc?.close();
      ws.close();
      setHasVideo(false);
    };
  }, [sessionId, l?.connected, done]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-2xl bg-neutral-950 text-white border border-neutral-800 flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* header */}
        <div className="flex items-center gap-3 px-5 py-3 border-b border-neutral-800">
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full ${l?.connected && !done ? "bg-red-500/15 text-red-400" : "bg-neutral-800 text-neutral-400"}`}>
            {l?.connected && !done ? <><Radio size={12} className="animate-pulse" /> LIVE</> : done ? <><CheckCircle2 size={12} /> Finished</> : <><WifiOff size={12} /> Offline</>}
          </span>
          <span className="font-semibold truncate">{email}</span>
          {s && <span className="text-sm text-neutral-400 hidden sm:inline">Question {Math.min(s.currentIndex + 1, s.totalQuestions)} / {s.totalQuestions} · {s.difficulty}</span>}
          <span className="ml-auto text-sm text-neutral-300">{s && <>Score <b className="text-white">{s.totalScore}</b> / {s.maxScore}</>}</span>
          <button onClick={onClose} className="text-neutral-400 hover:text-white cursor-pointer"><X size={20} /></button>
        </div>
        {s && <div className="h-1 bg-neutral-900"><div className="h-full bg-teal-500 transition-all" style={{ width: `${(Math.min(s.currentIndex, s.totalQuestions) / s.totalQuestions) * 100}%` }} /></div>}

        {!d ? (
          <div className="py-24 flex justify-center">{err ? <p className="text-red-400 text-sm">{err}</p> : <Loader2 className="animate-spin text-neutral-500" />}</div>
        ) : (
          <div className="flex-1 overflow-y-auto grid lg:grid-cols-[1fr_280px]">
            {/* mirrored student screen */}
            <div className="p-6 flex flex-col items-center text-center border-b lg:border-b-0 lg:border-r border-neutral-800">
              <div className={`w-16 h-16 rounded-full flex items-center justify-center bg-neutral-900 border border-neutral-800 ${l?.phase === "listening" ? "ring-4 ring-emerald-500/30 animate-pulse" : ""}`}>
                {l?.phase === "speaking" ? <Volume2 className="text-sky-400" /> : l?.phase === "thinking" ? <Loader2 className="animate-spin text-amber-400" /> : <Mic className={tone} />}
              </div>
              <p className={`mt-3 text-sm font-medium ${tone}`}>{label}</p>
              {!l?.connected && !done && <p className="text-xs text-neutral-500 mt-1">The student isn&apos;t connected right now.</p>}

              {s?.currentQuestion && !done && (
                <>
                  <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-teal-500/10 border border-teal-500/30 px-3 py-1 text-xs font-mono text-teal-300">
                    <span>Question {Math.min(s.currentIndex + 1, s.totalQuestions)} of {s.totalQuestions}</span>
                    {s.currentQuestion.topic && <span className="text-teal-400">· {s.currentQuestion.topic}</span>}
                  </div>
                  <p className="mt-2.5 text-lg md:text-xl font-semibold leading-relaxed">{s.currentQuestion.question}</p>
                </>
              )}

              {l?.examiner && !done && (
                <div className="mt-5 w-full text-left rounded-xl bg-neutral-900 border border-neutral-800 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-sky-400 mb-1">Examiner said</p>
                  <p className="text-sm text-neutral-300">{l.examiner}</p>
                </div>
              )}
              <div className="mt-3 w-full text-left rounded-xl bg-neutral-900 border border-emerald-900/50 p-3 min-h-[72px]">
                <p className="text-[10px] uppercase tracking-wider text-emerald-400 mb-1">Student is saying (live)</p>
                <p className="text-sm text-white">{l?.caption || <span className="text-neutral-600">…</span>}</p>
              </div>
              {l?.lastEvaluated && !s?.answered?.length && (
                <div className="mt-3 w-full text-left rounded-xl bg-neutral-900 border border-neutral-800 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1">Last answer · <span className={verdictTone(l.lastEvaluated.verdict)}>{l.lastEvaluated.verdict} {l.lastEvaluated.score ?? ""}</span></p>
                  {l.lastEvaluated.transcript && <p className="text-sm text-neutral-300 italic">&ldquo;{l.lastEvaluated.transcript}&rdquo;</p>}
                  {l.lastEvaluated.feedback && <p className="text-xs text-neutral-500 mt-1">{l.lastEvaluated.feedback}</p>}
                </div>
              )}

              {s?.answered && s.answered.length > 0 && (
                <div className="mt-5 w-full text-left space-y-2.5">
                  <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                    Previous Questions &amp; Transcripts ({s.answered.length})
                  </p>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {s.answered.map((q, i) => (
                      <div key={i} className="rounded-xl bg-neutral-900 border border-neutral-800 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-teal-400">
                            Q{i + 1}{q.topic ? ` · ${q.topic}` : ""}
                          </span>
                          <span className={`text-xs font-semibold capitalize ${verdictTone(q.verdict || undefined)}`}>
                            {q.verdict || "scored"} · {q.score ?? "—"}/10
                          </span>
                        </div>
                        <p className="text-xs text-neutral-200 font-medium">{q.question}</p>
                        <div className="rounded-lg bg-neutral-950 border border-neutral-800/80 p-2.5">
                          <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-0.5">Student transcript</p>
                          <p className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap">{q.transcript || "No speech recorded."}</p>
                        </div>
                        {q.feedback && <p className="text-[11px] text-neutral-400">{q.feedback}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* integrity + activity + live camera */}
            <div className="p-5 space-y-4 text-left">
              {l?.connected && !done && (
                <div className="rounded-xl overflow-hidden border border-neutral-800 bg-black relative aspect-video">
                  <video ref={videoRef} autoPlay playsInline muted={muted} className="w-full h-full object-cover" />
                  {!(hasVideo && l?.connected && !done) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 text-xs gap-1.5">
                      <Video size={18} />
                      <span>Waiting for student camera…</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    title={muted ? "Unmute student audio" : "Mute student audio"}
                    className="absolute bottom-2 right-2 rounded-lg bg-black/70 border border-neutral-700 p-1.5 text-neutral-200 hover:text-white cursor-pointer"
                  >
                    {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className={`rounded-xl border p-3 ${s!.tabSwitches ? "border-red-900 bg-red-500/10" : "border-neutral-800 bg-neutral-900"}`}>
                  <p className="text-[10px] uppercase tracking-wider text-neutral-500">Tab switches</p>
                  <p className={`text-2xl font-bold ${s!.tabSwitches ? "text-red-400" : ""}`}>{s!.tabSwitches}</p>
                </div>
                <div className={`rounded-xl border p-3 ${s!.fullscreenExits ? "border-red-900 bg-red-500/10" : "border-neutral-800 bg-neutral-900"}`}>
                  <p className="text-[10px] uppercase tracking-wider text-neutral-500">Left full screen</p>
                  <p className={`text-2xl font-bold ${s!.fullscreenExits ? "text-red-400" : ""}`}>{s!.fullscreenExits}</p>
                </div>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2 inline-flex items-center gap-1"><ShieldAlert size={11} /> Activity</p>
                {!l?.events.length ? <p className="text-xs text-neutral-600">Nothing yet.</p> : (
                  <ul className="space-y-1.5">
                    {[...l.events].reverse().map((e, i) => (
                      <li key={i} className={`text-xs flex gap-2 ${e.text.startsWith("⚠") ? "text-red-400" : "text-neutral-300"}`}>
                        <span className="text-neutral-600 font-mono shrink-0">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                        <span>{e.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
