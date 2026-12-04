"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Radio, RefreshCw, Mic, Clock, WifiOff, School, LayoutGrid, List, Search } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty, btn } from "@/components/teacher/classrooms";
import dynamic from "next/dynamic";
import LiveStudentTile, { type LiveGridSession } from "@/components/teacher/LiveStudentTile";
import { usePolling } from "@/lib/usePolling";

const LiveVivaMonitor = dynamic(() => import("@/components/teacher/LiveVivaMonitor"), { ssr: false });

type ClassOpt = { _id: string; name: string };

export default function TeacherLiveVivasPage() {
  const [live, setLive] = useState<LiveGridSession[] | null>(null);
  const [classes, setClasses] = useState<ClassOpt[]>([]);
  const [cls, setCls] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [listeningId, setListeningId] = useState<string | null>(null);
  const [watch, setWatch] = useState<LiveGridSession | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback((manual = false) => {
    if (manual) setRefreshing(true);
    api.get("/api/teacher/live-vivas")
      .then((r) => {
        setLive(r.data.live || []);
        if (r.data.classrooms) setClasses(r.data.classrooms);
      })
      .catch(() => setLive([]))
      .finally(() => setRefreshing(false));
  }, []);

  useEffect(() => { const t = setTimeout(() => load(), 0); return () => clearTimeout(t); }, [load]);
  usePolling(() => load(false), 3000); // paused while the tab is hidden

  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (live || []).filter((s) => {
      if (cls && !(s.classIds || []).includes(cls)) return false;
      if (!query) return true;
      return [s.studentName, s.studentEmail, s.title, s.fileName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(query));
    });
  }, [live, cls, q]);

  if (!live) return <div className="h-full flex items-center justify-center"><Loader size={44} label="Checking live interviews" /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Live" }]}
        title="Live Interviews"
        sub="Watch all active students at once, toggle individual audio, monitor live tab/fullscreen logs, or open full transcripts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 border border-line bg-paper-2 rounded-lg px-3 py-2 w-56 focus-within:border-rust">
              <Search size={14} className="text-stone shrink-0" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search student or viva…"
                className="bg-transparent outline-none text-sm w-full"
              />
            </label>
            <select
              value={cls}
              onChange={(e) => setCls(e.target.value)}
              className="border border-line bg-paper-2 rounded-lg px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer"
            >
              <option value="">All classrooms</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
            <div className="flex border border-line rounded-lg overflow-hidden bg-paper-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setView("grid")}
                className={`flex items-center gap-1.5 px-3 py-2 cursor-pointer ${view === "grid" ? "bg-char text-paper-2" : "text-stone hover:text-char"}`}
                title="Grid view (watch all)"
              >
                <LayoutGrid size={14} /> All (Grid)
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                className={`flex items-center gap-1.5 px-3 py-2 cursor-pointer border-l border-line ${view === "list" ? "bg-char text-paper-2" : "text-stone hover:text-char"}`}
                title="List view"
              >
                <List size={14} /> List
              </button>
            </div>
            <button type="button" onClick={() => load(true)} disabled={refreshing} className={btn.ghost}>
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        }
      />

      {shown.length === 0 ? (
        <Empty title={cls ? "No live interviews in this classroom" : "No live interviews right now"}>
          When students start a voice viva, they will appear here in real time so you can watch all at once.
        </Empty>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {shown.map((s) => (
            <LiveStudentTile
              key={s.sessionId}
              s={s}
              muted={listeningId !== s.sessionId}
              onToggleMute={() => setListeningId((cur) => (cur === s.sessionId ? null : s.sessionId))}
              onInspect={() => setWatch(s)}
            />
          ))}
        </div>
      ) : (
        <div className="card divide-y divide-line">
          {shown.map((s) => (
            <div key={s.sessionId} className="p-4 flex flex-wrap items-center gap-4">
              {s.studentPicture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={s.studentPicture} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-cover shrink-0" />
              ) : (
                <span className={`w-10 h-10 rounded-full font-label text-sm flex items-center justify-center shrink-0 ${s.connected ? "bg-red-500/10 text-red-500" : "bg-line text-stone"}`}>
                  {(s.studentName || s.studentEmail)[0]?.toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-sm truncate">{s.studentName}</p>
                  {s.connected ? (
                    <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-500 inline-flex items-center gap-1">
                      <Radio size={10} className="animate-pulse" /> LIVE
                    </span>
                  ) : (
                    <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-line text-stone inline-flex items-center gap-1">
                      <WifiOff size={10} /> Offline
                    </span>
                  )}
                  {(s.classroomNames || []).map((cn) => (
                    <span key={cn} className="font-label text-[10px] px-2 py-0.5 rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] inline-flex items-center gap-1">
                      <School size={10} /> {cn}
                    </span>
                  ))}
                </div>
                {s.studentName !== s.studentEmail && (
                  <p className="text-xs text-stone truncate">{s.studentEmail}</p>
                )}
                <p className="text-xs text-stone mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1 text-char font-medium"><Mic size={11} className="text-[#6b5ca5]" /> {s.title}</span>
                  <span>· {s.fileName}{s.sectionTitle ? ` (${s.sectionTitle})` : ""}</span>
                  <span>· Q{Math.min(s.currentIndex + 1, s.totalQuestions)}/{s.totalQuestions}</span>
                  <span className="capitalize">· {s.difficulty}</span>
                  <span className="inline-flex items-center gap-1"><Clock size={11} /> started {new Date(s.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWatch(s)}
                className={`font-label text-xs rounded-lg border px-3.5 py-2 inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  s.connected
                    ? "border-red-400/60 bg-red-500/5 text-red-500 hover:bg-red-500/10"
                    : "border-line bg-paper-2 text-char hover:border-rust hover:text-rust"
                }`}
              >
                {s.connected ? <><Radio size={13} className="animate-pulse" /> Watch live</> : "Inspect session"}
              </button>
            </div>
          ))}
        </div>
      )}

      {watch && (
        <LiveVivaMonitor
          assignmentId={watch.assignmentId}
          sessionId={watch.sessionId}
          email={watch.studentEmail}
          onClose={() => { setWatch(null); load(false); }}
        />
      )}
    </div>
  );
}
