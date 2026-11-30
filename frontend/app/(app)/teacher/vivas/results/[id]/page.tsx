"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

// Results for one viva: who finished, scores, integrity flags; each attempt opens the full report.

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Clock, CircleDashed, ChevronRight, ShieldAlert, Download, Mic } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, btn, errMsg } from "@/components/teacher/classrooms";

type Attempt = { sessionId: string; userEmail: string; status: string; totalScore: number | null; maxScore: number | null; fullscreenExits: number; tabSwitches: number; startedAt: string; completedAt: string | null };
type Data = {
  assignment: { _id: string; title: string; sectionTitle: string; count: number; difficulty: string; answerTimeSec: number; studentEmails: string[] };
  notStarted: string[]; attempts: Attempt[];
};
type Row = { email: string; status: "completed" | "in_progress" | "not_started"; best?: Attempt; tries: number; pct: number | null };
const pct = (a?: Attempt) => (a && a.maxScore ? Math.round(((a.totalScore || 0) / a.maxScore) * 100) : null);
const tone = (p: number | null) => (p == null ? "text-stone" : p >= 75 ? "text-[#2f6f6a]" : p >= 50 ? "text-[#8a6417]" : "text-rust");

export default function VivaResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useUrlState<"all" | Row["status"] | "flagged">("filter", "all");

  useEffect(() => { api.get(`/api/evaluation/assignments/${id}/results`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load results"))); }, [id]);

  const rows = useMemo<Row[]>(() => {
    if (!d) return [];
    return d.assignment.studentEmails.map((email) => {
      const mine = d.attempts.filter((a) => a.userEmail === email);
      const done = mine.filter((a) => a.status === "completed").sort((a, b) => (pct(b) ?? 0) - (pct(a) ?? 0));
      const best = done[0] || mine[0];
      return { email, best, tries: mine.length, status: (done.length ? "completed" : mine.length ? "in_progress" : "not_started") as Row["status"], pct: done.length ? pct(done[0]) : null };
    }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  }, [d]);

  if (error) return <p className="m-8 rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const a = d.assignment;
  const done = rows.filter((r) => r.status === "completed");
  const avg = done.length ? Math.round(done.reduce((n, r) => n + (r.pct || 0), 0) / done.length) : null;
  const flagged = (r: Row) => !!r.best && (r.best.tabSwitches > 0 || r.best.fullscreenExits > 0);
  const shown = filter === "all" ? rows : filter === "flagged" ? rows.filter(flagged) : rows.filter((r) => r.status === filter);
  const count = (k: typeof filter) => (k === "all" ? rows.length : k === "flagged" ? rows.filter(flagged).length : rows.filter((r) => r.status === k).length);

  const csv = () => {
    const lines = [["Email", "Status", "Score %", "Attempts", "Tab switches", "Fullscreen exits", "Completed"], ...rows.map((r) => [r.email, r.status, r.pct ?? "", r.tries, r.best?.tabSwitches ?? "", r.best?.fullscreenExits ?? "", r.best?.completedAt ? new Date(r.best.completedAt).toLocaleString() : ""])];
    const el = document.createElement("a");
    el.href = URL.createObjectURL(new Blob([lines.map((l) => l.map((v) => `"${v}"`).join(",")).join("\n")], { type: "text/csv" }));
    el.download = `${a.title}-results.csv`; el.click();
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Vivas", href: "/teacher/vivas" }, { label: a.title }]}
        title={a.title} sub={`${a.sectionTitle || "Whole doc"} · ${a.count} questions · ${a.difficulty} · ${a.answerTimeSec < 60 ? `${a.answerTimeSec}s` : `${a.answerTimeSec / 60} min`} per answer`}
        actions={<button onClick={csv} className={btn.ghost}><Download size={14} /> CSV</button>} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Students" value={rows.length} />
        <Stat label="Completed" value={`${done.length}/${rows.length}`} />
        <Stat label="Average score" value={avg == null ? "—" : `${avg}%`} />
        <Stat label="Integrity flags" value={count("flagged")} hint="tab switches or fullscreen exits" />
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-wrap gap-1.5">
          {([["all", "All"], ["completed", "Completed"], ["in_progress", "In progress"], ["not_started", "Not started"], ["flagged", "Flagged"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`font-label text-xs rounded-full border px-3 py-1.5 cursor-pointer ${filter === k ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust"}`}>{l} · {count(k)}</button>
          ))}
        </div>
        {!shown.length ? <p className="p-6 text-sm text-stone">No students in this filter.</p> : (
          <ul className="divide-y divide-line">
            {shown.map((r) => {
              const inner = (
                <>
                  <span className="w-9 h-9 rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center shrink-0"><Mic size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium truncate">{r.email}</span>
                    <span className="block text-[11px] text-stone">
                      {r.best?.completedAt ? `Finished ${new Date(r.best.completedAt).toLocaleString()}` : r.best ? `Started ${new Date(r.best.startedAt).toLocaleString()}` : "Hasn't started"}
                      {r.tries > 1 ? ` · ${r.tries} attempts` : ""}
                    </span>
                  </span>
                  {flagged(r) && <span title="Left the viva window during the test" className="text-[11px] font-label rounded-full bg-rust/10 text-rust px-2 py-0.5 inline-flex items-center gap-1"><ShieldAlert size={11} /> {r.best!.tabSwitches} tab · {r.best!.fullscreenExits} fullscreen</span>}
                  {r.status === "completed" ? (
                    <span className="flex items-center gap-2 w-40">
                      <span className="flex-1 h-1.5 rounded-full bg-line"><span className="block h-full rounded-full bg-[#6b5ca5]" style={{ width: `${r.pct}%` }} /></span>
                      <span className={`font-label text-sm font-semibold w-10 text-right ${tone(r.pct)}`}>{r.pct}%</span>
                    </span>
                  ) : r.status === "in_progress"
                    ? <span className="text-[11px] font-label rounded-full bg-[#d9a441]/15 text-[#8a6417] px-2 py-0.5 inline-flex items-center gap-1"><Clock size={11} /> In progress</span>
                    : <span className="text-[11px] font-label rounded-full bg-line text-stone px-2 py-0.5 inline-flex items-center gap-1"><CircleDashed size={11} /> Not started</span>}
                  {r.best ? <ChevronRight size={15} className="text-stone" /> : <span className="w-[15px]" />}
                </>
              );
              return (
                <li key={r.email}>
                  {r.best ? <Link href={`/teacher/vivas/${r.best.sessionId}`} className="px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>
                    : <Link href={`/teacher/students/${encodeURIComponent(r.email)}`} className="px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {done.length > 0 && <p className="text-xs text-stone inline-flex items-center gap-1"><CheckCircle2 size={12} /> Click a student to see every question, their spoken answer, the score and what they missed.</p>}
    </div>
  );
}
