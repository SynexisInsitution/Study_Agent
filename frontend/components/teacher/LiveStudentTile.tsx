"use client";

import { useEffect, useRef, useState } from "react";
import { Radio, WifiOff, Volume2, VolumeX, Video, Maximize2, ShieldAlert } from "lucide-react";
import { liveVivaUrl } from "@/src/viva/services";

export type LiveGridSession = {
  sessionId: string;
  assignmentId: string;
  title: string;
  fileName: string;
  sectionTitle: string;
  difficulty: string;
  studentEmail: string;
  studentName: string;
  studentPicture: string | null;
  connected: boolean;
  phase: string;
  caption?: string;
  events?: { text: string; at: number }[];
  tabSwitches?: number;
  fullscreenExits?: number;
  classIds: string[];
  classroomNames: string[];
  currentIndex: number;
  answered: number;
  totalQuestions: number;
  totalScore: number;
  maxScore: number;
  startedAt: string;
};

/**
 * Compact live proctoring tile for Grid View:
 * - Live WebRTC video stream
 * - Individual mute/unmute audio toggle
 * - Live caption + continuous integrity/activity log
 * - Button to open full transcript & monitor modal
 */
export default function LiveStudentTile({
  s,
  muted,
  onToggleMute,
  onInspect,
}: {
  s: LiveGridSession;
  muted: boolean;
  onToggleMute: () => void;
  onInspect: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasVideo, setHasVideo] = useState(false);

  useEffect(() => {
    if (!s.connected) {
      const t = setTimeout(() => setHasVideo(false), 0);
      return () => clearTimeout(t);
    }
    let closed = false;
    let pc: RTCPeerConnection | null = null;
    const ws = new WebSocket(`${liveVivaUrl(s.sessionId)}&role=monitor`);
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
  }, [s.sessionId, s.connected]);

  const events = [...(s.events || [])].reverse().slice(0, 6);
  const flags = (s.tabSwitches || 0) + (s.fullscreenExits || 0);

  return (
    <article className="card overflow-hidden flex flex-col">
      {/* Live Camera */}
      <div className="relative aspect-video bg-neutral-950 text-white">
        <video ref={videoRef} autoPlay playsInline muted={muted} className="w-full h-full object-cover" />
        {(!s.connected || !hasVideo) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-400 text-xs gap-1">
            {s.connected ? <><Video size={18} /><span>Waiting for camera…</span></> : <><WifiOff size={18} /><span>Offline</span></>}
          </div>
        )}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {s.connected ? (
            <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-red-600 text-white inline-flex items-center gap-1 shadow">
              <Radio size={10} className="animate-pulse" /> LIVE
            </span>
          ) : (
            <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-black/70 text-neutral-300">Offline</span>
          )}
          <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-black/70 text-white">
            Q{Math.min(s.currentIndex + 1, s.totalQuestions)}/{s.totalQuestions}
          </span>
        </div>
        <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? "Listen to this student's audio" : "Mute audio"}
            className={`rounded-lg px-2 py-1.5 text-[11px] font-label inline-flex items-center gap-1 border cursor-pointer ${
              !muted ? "bg-emerald-600 border-emerald-400 text-white" : "bg-black/70 border-neutral-700 text-neutral-200 hover:text-white"
            }`}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            {!muted && <span>Listening</span>}
          </button>
          <button
            type="button"
            onClick={onInspect}
            title="Open full transcript & monitor"
            className="rounded-lg bg-black/70 border border-neutral-700 p-1.5 text-neutral-200 hover:text-white cursor-pointer"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* Info + Live Caption + Continuous Log */}
      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{s.studentName}</p>
            <p className="text-[11px] text-stone truncate">{s.title}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-label text-xs font-bold">{s.totalScore}/{s.maxScore}</p>
            {flags > 0 && (
              <p className="font-label text-[10px] text-rust inline-flex items-center gap-0.5">
                <ShieldAlert size={10} /> {flags} flag{flags === 1 ? "" : "s"}
              </p>
            )}
          </div>
        </div>

        {s.caption && (
          <p className="text-xs bg-paper border border-line rounded-lg px-2.5 py-1.5 line-clamp-2 italic text-char">
            &ldquo;{s.caption}&rdquo;
          </p>
        )}

        {/* Continuous live activity log */}
        <div className="mt-auto pt-2 border-t border-line space-y-1">
          <p className="font-label text-[10px] uppercase tracking-wider text-stone">Live Activity</p>
          {events.length === 0 ? (
            <p className="text-[11px] text-stone">No events yet.</p>
          ) : (
            <ul className="max-h-20 overflow-y-auto space-y-0.5">
              {events.map((e, i) => (
                <li key={i} className={`text-[11px] flex gap-1.5 ${e.text.startsWith("⚠") ? "text-rust font-medium" : "text-stone"}`}>
                  <span className="font-mono shrink-0">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                  <span className="truncate">{e.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={onInspect}
          className="w-full font-label text-xs rounded-lg border border-line bg-paper py-1.5 hover:border-rust hover:text-rust cursor-pointer"
        >
          Full Transcript &amp; Details
        </button>
      </div>
    </article>
  );
}
