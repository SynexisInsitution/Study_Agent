"use client";

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, RefreshCw, Video, Wifi, XCircle } from "lucide-react";

type CheckState = "idle" | "checking" | "pass" | "fail";

export type StreamCheckHandle = {
  stop: () => void;
};

export const StreamCheckCard = React.forwardRef<
  StreamCheckHandle,
  { onStatusChange: (ready: boolean) => void }
>(function StreamCheckCard({ onStatusChange }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<RTCPeerConnection[]>([]);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  const [camState, setCamState] = useState<CheckState>("idle");
  const [micState, setMicState] = useState<CheckState>("idle");
  const [rtcState, setRtcState] = useState<CheckState>("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [errMsg, setErrMsg] = useState("");

  const stopAll = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    try { ctxRef.current?.close(); } catch {}
    ctxRef.current = null;
    pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
    pcsRef.current = [];
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setMicLevel(0);
  }, []);

  useImperativeHandle(ref, () => ({ stop: stopAll }), [stopAll]);

  const runCheck = useCallback(async () => {
    stopAll();
    setErrMsg("");
    setCamState("checking");
    setMicState("checking");
    setRtcState("checking");
    onStatusChange(false);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCamState("fail");
      setMicState("fail");
      setRtcState("fail");
      setErrMsg("Browser does not support camera/mic media capture.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        setCamState("fail");
        setErrMsg("Camera unavailable — microphone only. Allow camera access for live proctoring.");
      } catch {
        setCamState("fail");
        setMicState("fail");
        setRtcState("fail");
        setErrMsg("Camera & microphone permission denied. Please allow access and retest.");
        return;
      }
    }

    streamRef.current = stream;
    const hasVideo = stream.getVideoTracks().some((t) => t.readyState === "live");
    const hasAudio = stream.getAudioTracks().some((t) => t.readyState === "live");

    if (hasVideo) {
      setCamState("pass");
      if (videoRef.current) videoRef.current.srcObject = stream;
    } else {
      setCamState("fail");
    }

    if (hasAudio) {
      setMicState("pass");
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        ctxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(buf);
          setMicLevel(Math.min(1, buf.reduce((a, b) => a + b, 0) / buf.length / 64));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {}
    } else {
      setMicState("fail");
      setRtcState("fail");
      setErrMsg("Microphone stream is not live.");
      return;
    }

    // Real WebRTC loopback + ICE check
    if (typeof RTCPeerConnection === "undefined") {
      setRtcState("fail");
      setErrMsg("WebRTC (RTCPeerConnection) is not supported in this browser.");
      return;
    }

    try {
      const cfg: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
      const pc1 = new RTCPeerConnection(cfg);
      const pc2 = new RTCPeerConnection(cfg);
      pcsRef.current = [pc1, pc2];

      let receivedTracks = 0;
      const connected = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 6000);
        const checkDone = () => {
          const s1 = pc1.iceConnectionState;
          const s2 = pc2.iceConnectionState;
          if ((s1 === "connected" || s1 === "completed" || s2 === "connected" || s2 === "completed") && receivedTracks > 0) {
            clearTimeout(timer);
            resolve(true);
          }
        };
        pc2.ontrack = () => {
          receivedTracks++;
          checkDone();
        };
        pc1.oniceconnectionstatechange = checkDone;
        pc2.oniceconnectionstatechange = checkDone;
      });

      pc1.onicecandidate = (e) => {
        if (e.candidate) pc2.addIceCandidate(e.candidate).catch(() => {});
      };
      pc2.onicecandidate = (e) => {
        if (e.candidate) pc1.addIceCandidate(e.candidate).catch(() => {});
      };

      stream.getTracks().forEach((tr) => pc1.addTrack(tr, stream));
      const offer = await pc1.createOffer();
      await pc1.setLocalDescription(offer);
      await pc2.setRemoteDescription(offer);
      const answer = await pc2.createAnswer();
      await pc2.setLocalDescription(answer);
      await pc1.setRemoteDescription(answer);

      const ok = await connected;
      pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
      pcsRef.current = [];
      if (ok) {
        setRtcState("pass");
        onStatusChange(hasAudio);
      } else {
        setRtcState("fail");
        setErrMsg("WebRTC stream check timed out. Check your network/firewall and retest.");
        onStatusChange(false);
      }
    } catch {
      setRtcState("fail");
      setErrMsg("WebRTC peer connection failed.");
      onStatusChange(false);
    }
  }, [onStatusChange, stopAll]);

  useEffect(() => {
    runCheck();
    return () => stopAll();
  }, [runCheck, stopAll]);

  const badge = (st: CheckState) =>
    st === "checking" ? <Loader2 size={14} className="animate-spin text-amber-400" />
      : st === "pass" ? <CheckCircle2 size={14} className="text-emerald-400" />
      : st === "fail" ? <XCircle size={14} className="text-red-400" />
      : null;

  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 mb-5 text-left space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-wider text-neutral-400 font-semibold">Pre-viva WebRTC stream check</p>
        <button
          type="button"
          onClick={runCheck}
          className="text-xs text-teal-400 hover:text-teal-300 inline-flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw size={12} /> Retest
        </button>
      </div>

      <div className="grid grid-cols-[120px_1fr] gap-3 items-center">
        <div className="aspect-video rounded-lg bg-neutral-950 border border-neutral-800 overflow-hidden flex items-center justify-center">
          {camState === "pass" ? (
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
          ) : (
            <Video size={18} className="text-neutral-600" />
          )}
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-neutral-300"><Video size={13} className="text-teal-400" /> Camera preview</span>
            {badge(camState)}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-neutral-300"><Mic size={13} className="text-teal-400" /> Microphone</span>
            <div className="flex items-center gap-2">
              <div className="w-16 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all duration-75" style={{ width: `${Math.round(micLevel * 100)}%` }} />
              </div>
              {badge(micState)}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-neutral-300"><Wifi size={13} className="text-teal-400" /> WebRTC stream</span>
            {badge(rtcState)}
          </div>
        </div>
      </div>

      {errMsg && <p className="text-xs text-amber-400">{errMsg}</p>}
    </div>
  );
});
