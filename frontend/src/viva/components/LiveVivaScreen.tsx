"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Volume2, Loader2, RotateCcw, Check, Maximize, AlertTriangle, X, Trophy, BookOpen, Clock, CalendarDays, CalendarClock, User, School, GraduationCap, ListChecks, Gauge, Power, Video } from "lucide-react";
import { useLiveViva } from "../hooks/useLiveViva";
import { fetchSession } from "../services";
import type { VivaSession } from "../types";
import { StreamCheckCard, type StreamCheckHandle } from "./StreamCheckCard";

const PHASE_LABEL: Record<string, string> = {
  connecting: "Connecting…",
  speaking: "Examiner is speaking…",
  ready_to_answer: "Examiner finished — Click the blinking Mic to start speaking",
  listening: "Mic open — Speak your answer, then close mic to submit",
  thinking: "Evaluating your answer…",
  completed: "Viva complete",
  error: "Disconnected",
};

const verdictColor = (v?: string | null) =>
  v === "correct" ? "text-emerald-400" : v === "partial" ? "text-amber-400" : "text-red-400";

export function LiveVivaScreen({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  const streamCheckRef = useRef<StreamCheckHandle>(null);
  const [streamReady, setStreamReady] = useState(false);
  const v = useLiveViva(sessionId);
  const [info, setInfo] = useState<VivaSession | null>(null);
  useEffect(() => { fetchSession(sessionId).then(setInfo).catch(() => {}); }, [sessionId]);
  const s = v.session || info;
  const [me, setMe] = useState<{ name?: string; email?: string }>({});
  const [endConfirm, setEndConfirm] = useState(false);
  const [ending, setEnding] = useState(false);
  useEffect(() => { try { setMe(JSON.parse(localStorage.getItem("user") || "{}") || {}); } catch {} }, []);
  const started = v.phase !== "ready";
  const finished = s?.status === "completed";

  useEffect(() => {
    if (camRef.current && v.cameraStream) {
      camRef.current.srcObject = v.cameraStream;
    }
  }, [v.cameraStream, started, finished]);
  const exit = () => {
    try {
      const role = JSON.parse(localStorage.getItem("user") || "{}")?.role;
      router.push(role === "teacher" || role === "institution_admin" ? "/teacher/vivas" : "/student/assignments");
    } catch {
      router.push("/student/assignments");
    }
  };

  return (
    <div ref={boxRef} className="fixed inset-0 z-50 bg-neutral-950 text-white flex flex-col">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b border-neutral-800 bg-neutral-950/90">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center shrink-0">
            <Mic size={19} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold truncate">{s?.title || "Voice Viva"}</span>
              {s && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 capitalize">
                  Q{Math.min(s.currentIndex + 1, s.totalQuestions)}/{s.totalQuestions} · {s.difficulty}
                </span>
              )}
            </div>
            {(s?.fileName || s?.sectionTitle) && (
              <p className="text-xs text-neutral-400 truncate">
                {s.fileName}{s.sectionTitle ? ` · ${s.sectionTitle}` : ""}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {s && <span className="text-sm text-neutral-300">Score <b className="text-white">{s.totalScore}</b> / {s.maxScore}</span>}
          {started && !finished && (
            <button
              type="button"
              onClick={() => setEndConfirm(true)}
              className="px-3 py-1.5 rounded-lg bg-red-600/15 border border-red-500/40 text-red-300 hover:bg-red-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Power size={13} /> End session
            </button>
          )}
          {(finished || !started || v.phase === "error") && (
            <button onClick={exit} className="text-neutral-400 hover:text-white cursor-pointer"><X size={20} /></button>
          )}
        </div>
      </div>

      {/* progress */}
      {s && (
        <div className="h-1 bg-neutral-900">
          <div className="h-full bg-teal-500 transition-all" style={{ width: `${(s.answered.length / s.totalQuestions) * 100}%` }} />
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {!started ? (
          /* pre-start: details on the left, start on the right */
          <div className="max-w-6xl mx-auto px-6 py-10 grid lg:grid-cols-2 gap-8 items-start">
            <div className="min-w-0 rounded-2xl border border-neutral-800 bg-neutral-900 overflow-hidden">
              <p className="text-xs uppercase tracking-wider text-neutral-500 px-5 pt-4 pb-2 text-left">Viva details</p>
              {s && (() => {
                const per = s.answerTimeSec || 90;
                const mins = Math.ceil((s.totalQuestions * (per + 30)) / 60); // answer time + ~30s for each question to be read
                const rows: [typeof Mic, string, React.ReactNode, string][] = [
                  [User, "Student", <>{s.studentName || me.name || me.email || "—"}{(s.studentEmail || me.email) && (s.studentName || me.name) && <span className="block text-[11px] text-neutral-500 truncate">{s.studentEmail || me.email}</span>}</>, "text-sky-400"],
                  [BookOpen, "Course material", s.fileName || "—", "text-teal-400"],
                  [GraduationCap, "Sections", s.sectionTitle || "—", "text-violet-400"],
                  [School, "Class", s.classNames?.length ? s.classNames.join(", ") : "—", "text-emerald-400"],
                  [Mic, "Type", "Voice viva · spoken answers", "text-teal-400"],
                  [ListChecks, "Questions", `${s.totalQuestions} · ${s.maxScore} marks`, "text-orange-400"],
                  [Gauge, "Difficulty", <span className="capitalize">{s.difficulty}</span>, s.difficulty === "hard" ? "text-red-400" : s.difficulty === "easy" ? "text-emerald-400" : "text-amber-400"],
                  [Clock, "Duration", `~${mins} min · ${per}s per answer`, "text-amber-400"],
                  [CalendarDays, "Issued", s.issuedAt ? new Date(s.issuedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—", "text-sky-400"],
                  [CalendarClock, "Due", s.dueAt ? new Date(s.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "No due date", s.dueAt ? "text-rose-400" : "text-neutral-400"],
                  ...(s.teacherName ? [[User, "Assigned by", s.teacherName, "text-pink-400"] as [typeof Mic, string, React.ReactNode, string]] : []),
                ];
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-left px-5 pb-2">
                    {rows.map(([I, k, val, c]) => (
                      <div key={k} className="flex items-start gap-2.5 py-3 border-b border-neutral-800/70 min-w-0">
                        <I size={15} className={`${c} mt-0.5 shrink-0`} />
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-neutral-500">{k}</p>
                          <div className={`text-sm font-medium ${c} break-words`}>{val}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {s?.topics && s.topics.length > 0 && (
                <div className="text-left border-t border-neutral-800 px-5 py-4">
                  <p className="text-xs uppercase tracking-wider text-teal-400 font-semibold mb-2.5">
                    Topics covered in this viva ({s.topics.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {s.topics.map((t, i) => (
                      <span key={`${t}-${i}`} className="text-xs px-2.5 py-1 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="text-center lg:sticky lg:top-6 rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6">
              <div className="w-20 h-20 mx-auto rounded-full bg-teal-600/20 flex items-center justify-center mb-5">
                <Mic size={36} className="text-teal-400" />
              </div>
              <h1 className="text-2xl font-bold mb-1">{s?.title || "Ready for your viva?"}</h1>
              <p className="text-sm text-neutral-400 mb-5">Ready when you are.</p>
              <ul className="text-neutral-300 text-sm space-y-2 text-left bg-neutral-900 border border-neutral-800 rounded-xl p-5 mb-6">
                <li>• After the examiner finishes speaking, the <b>Mic</b> button will blink — click it to start answering.</li>
                <li>• When you finish your answer, click <b>Close Mic &amp; Submit</b> immediately.</li>
                <li>• The test runs in <b>full screen</b> with live camera monitoring. If you leave for over <b>2 minutes</b>, the viva auto-completes.</li>
                <li>• Use headphones if you can, and sit somewhere quiet.</li>
              </ul>
              <StreamCheckCard ref={streamCheckRef} onStatusChange={setStreamReady} />
              {v.error && <p className="text-red-400 text-sm mb-4">{v.error}</p>}
              <button
                onClick={() => {
                  streamCheckRef.current?.stop();
                  v.begin(boxRef.current);
                }}
                disabled={!streamReady}
                className="px-8 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-45 disabled:cursor-not-allowed font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Maximize size={18} /> Enter full screen &amp; start
              </button>
            </div>
          </div>
        ) : finished ? (
          <Report session={s!} onExit={exit} />
        ) : (
          /* live studio layout */
          <div className="max-w-6xl mx-auto px-6 py-8 grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
            {/* Left: Examiner + Question + Blinking Mic + Live Captions */}
            <div className="flex flex-col items-center min-w-0">
              <Orb phase={v.phase} level={v.micLevel} />
              <p className={`mt-4 text-sm font-medium text-center ${v.phase === "ready_to_answer" ? "text-emerald-400 animate-pulse" : "text-neutral-400"}`}>
                {PHASE_LABEL[v.phase] || ""}
              </p>
              {v.phase === "listening" && v.listenStartedAt && s && (
                <Countdown startedAt={v.listenStartedAt} limitSec={s.answerTimeSec || 90} />
              )}

              <div className="mt-5 w-full rounded-2xl bg-neutral-900/80 border border-neutral-800 p-5 text-center">
                {s?.currentQuestion && (
                  <p className="text-xs uppercase tracking-wide text-teal-400 mb-1.5">{s.currentQuestion.topic}</p>
                )}
                <p className="text-lg md:text-xl font-semibold leading-relaxed">
                  {s?.currentQuestion?.question || v.aiText}
                </p>
              </div>

              {/* Push-to-talk Mic Controls */}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {v.phase === "ready_to_answer" && (
                  <button
                    type="button"
                    onClick={v.startMic}
                    className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-2.5 ring-4 ring-emerald-500/35 animate-pulse shadow-lg shadow-emerald-600/25 cursor-pointer"
                  >
                    <Mic size={19} /> Click Mic to Start Speaking
                  </button>
                )}
                {v.phase === "listening" && (
                  <button
                    type="button"
                    onClick={v.done}
                    className="px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold inline-flex items-center gap-2.5 shadow-lg shadow-red-600/25 cursor-pointer"
                  >
                    <MicOff size={18} /> Close Mic &amp; Submit
                  </button>
                )}
                {v.phase !== "ready_to_answer" && v.phase !== "listening" && (
                  <button
                    type="button"
                    disabled
                    className="px-6 py-3 rounded-xl bg-neutral-800 text-neutral-500 font-semibold inline-flex items-center gap-2 opacity-50"
                  >
                    <Check size={18} /> {v.phase === "speaking" ? "Wait for examiner…" : "Processing…"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={v.repeat}
                  disabled={v.phase !== "listening" && v.phase !== "ready_to_answer"}
                  className="px-4 py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-sm inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RotateCcw size={15} /> Repeat question
                </button>
              </div>

              {/* live captions */}
              <div className="mt-6 w-full min-h-[96px] rounded-xl bg-neutral-900 border border-neutral-800 p-4">
                <p className="text-xs text-neutral-500 mb-1">Your answer (live)</p>
                <p className="text-neutral-100">
                  {v.caption || (
                    <span className="text-neutral-500">
                      {v.phase === "ready_to_answer"
                        ? "Click the blinking Mic button above when you are ready to speak…"
                        : v.phase === "listening"
                          ? "Listening… speak clearly, then close the mic when finished."
                          : "—"}
                    </span>
                  )}
                </p>
              </div>

              {v.error && <p className="mt-4 text-sm text-red-400">{v.error}</p>}

              {v.lastEvaluated && (
                <div className="mt-6 w-full rounded-xl bg-neutral-900/60 border border-neutral-800 p-4">
                  <p className="text-xs text-neutral-500 mb-1">Previous answer</p>
                  <p className={`font-semibold ${verdictColor(v.lastEvaluated.verdict)}`}>
                    {v.lastEvaluated.score}/10 · {v.lastEvaluated.verdict}
                  </p>
                  <p className="text-sm text-neutral-300 mt-1">{v.lastEvaluated.feedback}</p>
                </div>
              )}
            </div>

            {/* Right: Dedicated Live Camera Panel */}
            <aside className="lg:sticky lg:top-6 rounded-2xl border border-neutral-800 bg-neutral-900 overflow-hidden shadow-xl">
              <div className="relative aspect-[4/3] bg-black">
                {v.cameraStream ? (
                  <video ref={camRef} autoPlay muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 text-xs gap-1.5">
                    <Video size={22} />
                    <span>Camera unavailable</span>
                  </div>
                )}
                <span className="absolute top-2.5 left-2.5 text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-black/70 text-emerald-400 inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Cam live
                </span>
              </div>
              <div className="p-4 space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between text-neutral-400 mb-1">
                    <span>Microphone status</span>
                    <span className={v.phase === "listening" ? "text-emerald-400 font-medium" : "text-neutral-500"}>
                      {v.phase === "listening" ? "Open (Streaming)" : "Closed"}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-75 ${v.phase === "listening" ? "bg-emerald-500" : "bg-neutral-600"}`}
                      style={{ width: `${Math.min(100, Math.round(v.micLevel * 100))}%` }}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-neutral-500 leading-relaxed">
                  Full screen &amp; tab switches are monitored. Disconnecting for more than 2 minutes auto-completes the viva.
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* End session confirmation modal */}
      {endConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => !ending && setEndConfirm(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900 p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-base text-white">End viva session?</h3>
                <p className="text-xs text-neutral-400 mt-1">
                  Your answered questions will be evaluated and your final report generated. You cannot resume after ending.
                </p>
              </div>
              <button type="button" disabled={ending} onClick={() => setEndConfirm(false)} className="text-neutral-500 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={ending}
                onClick={() => setEndConfirm(false)}
                className="px-4 py-2 rounded-lg border border-neutral-700 text-xs font-medium text-neutral-300 hover:text-white cursor-pointer"
              >
                Continue viva
              </button>
              <button
                type="button"
                disabled={ending}
                onClick={async () => {
                  setEnding(true);
                  await v.endSession();
                  setEnding(false);
                  setEndConfirm(false);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {ending ? "Ending…" : "End & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* must stay in full screen */}
      {started && !finished && !v.isFullscreen && v.phase !== "error" && (
        <div className="absolute inset-0 bg-black/90 flex items-center justify-center z-10">
          <div className="text-center max-w-sm px-6">
            <AlertTriangle size={40} className="mx-auto text-amber-400 mb-4" />
            <h2 className="text-xl font-bold mb-2">You left full screen</h2>
            <p className="text-neutral-400 text-sm mb-6">This has been recorded. Return to full screen to continue your viva.</p>
            <button onClick={() => v.enterFullscreen(boxRef.current)} className="px-6 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 font-semibold inline-flex items-center gap-2">
              <Maximize size={16} /> Return to full screen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Countdown({ startedAt, limitSec }: { startedAt: number; limitSec: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil(limitSec - (now - startedAt) / 1000));
  const low = left <= 10;
  return (
    <p className={`mt-1 text-sm font-mono ${low ? "text-red-400" : "text-neutral-300"}`}>
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
    </p>
  );
}

function Orb({ phase, level }: { phase: string; level: number }) {
  const scale = phase === "listening" ? 1 + Math.min(level, 1) * 0.35 : 1;
  const color =
    phase === "listening"
      ? "bg-teal-500"
      : phase === "ready_to_answer"
        ? "bg-emerald-500"
        : phase === "speaking"
          ? "bg-purple-500"
          : phase === "thinking"
            ? "bg-amber-500"
            : "bg-neutral-700";
  return (
    <div className="relative w-32 h-32 flex items-center justify-center">
      <div className={`absolute inset-0 rounded-full ${color} opacity-20 ${phase === "speaking" || phase === "ready_to_answer" ? "animate-ping" : ""}`} />
      <div className={`w-22 h-22 rounded-full ${color} flex items-center justify-center transition-transform duration-75`} style={{ transform: `scale(${scale})` }}>
        {phase === "thinking" || phase === "connecting" ? <Loader2 className="animate-spin" size={30} /> : phase === "speaking" ? <Volume2 size={30} /> : <Mic size={30} />}
      </div>
    </div>
  );
}

function Report({ session, onExit }: { session: VivaSession; onExit: () => void }) {
  const r = session.report;
  const pct = session.maxScore ? Math.round((session.totalScore / session.maxScore) * 100) : 0;
  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <div className="text-center mb-8">
        <Trophy size={40} className="mx-auto text-amber-400 mb-3" />
        <h1 className="text-3xl font-bold">{session.totalScore} / {session.maxScore}</h1>
        <p className="text-neutral-400">{pct}%</p>
      </div>
      {r?.summary && <p className="text-neutral-200 bg-neutral-900 border border-neutral-800 rounded-xl p-5 mb-6">{r.summary}</p>}

      <div className="grid md:grid-cols-3 gap-4 mb-8">
        {[["Strengths", r?.strengths], ["Revise", r?.weakTopics], ["Next steps", r?.nextSteps]].map(([title, list]) => (
          <div key={title as string} className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className="text-sm font-semibold mb-2">{title as string}</p>
            <ul className="text-sm text-neutral-300 space-y-1">
              {((list as string[]) || []).map((x, i) => <li key={i}>• {x}</li>)}
            </ul>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {session.answered.map((q, i) => (
          <div key={i} className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <div className="flex justify-between gap-3">
              <p className="font-medium">{i + 1}. {q.question}</p>
              <span className={`shrink-0 font-semibold ${verdictColor(q.verdict)}`}>{q.score}/10</span>
            </div>
            <p className="text-sm text-neutral-400 mt-2"><b className="text-neutral-300">You said:</b> {q.transcript || "—"}</p>
            <p className="text-sm text-neutral-400 mt-1"><b className="text-neutral-300">Model answer:</b> {q.referenceAnswer}</p>
            {q.feedback && <p className="text-sm text-neutral-300 mt-1">{q.feedback}</p>}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-center gap-3 mt-8">
        <button
          onClick={() => {
            try {
              const role = JSON.parse(localStorage.getItem("user") || "{}")?.role;
              if (role !== "teacher" && role !== "institution_admin") {
                window.location.href = `/student/vivas/${session.sessionId}/report`;
                return;
              }
            } catch {}
            onExit();
          }}
          className="px-6 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 font-semibold cursor-pointer"
        >
          View Full Report
        </button>
        <button onClick={onExit} className="px-5 py-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 font-semibold cursor-pointer">
          Back
        </button>
      </div>
    </div>
  );
}
