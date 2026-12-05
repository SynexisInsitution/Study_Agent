"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

// Results for one viva: who finished, scores, integrity flags; each attempt opens the full report.

import { useCallback, useEffect, useMemo, useState } from "react";
import DateTimePicker from "@/components/teacher/DateTimePicker";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Clock, CircleDashed, ChevronRight, ShieldAlert, Radio, Download, Mic, Pencil, Plus, Trash2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PromoteBar } from "@/components/teacher/ClassPipeline";
import dynamic from "next/dynamic";
import { PageHeader, Stat, btn, errMsg } from "@/components/teacher/classrooms";
import { ROUNDS_ENABLED } from "@/lib/features";

const LiveVivaMonitor = dynamic(() => import("@/components/teacher/LiveVivaMonitor"), { ssr: false });

type Attempt = { sessionId: string; userEmail: string; status: string; connected?: boolean; totalScore: number | null; maxScore: number | null; fullscreenExits: number; tabSwitches: number; startedAt: string; completedAt: string | null };
type Data = {
  assignment: {
    _id: string; title: string; sectionTitle: string; count: number; difficulty: string; answerTimeSec: number; studentEmails: string[];
    fileId?: string; fileName?: string; dueAt?: string | null; createdAt?: string; questionMode?: "random" | "fixed";
    sections?: { _id: string; title: string; pageStart: number; pageEnd: number }[];
    groups?: { _id: string; name: string; kind: string }[];
    questions?: VQ[];
  };
  notStarted: string[]; attempts: Attempt[];
};
type VQ = { question: string; topicTitle?: string; parentTopic?: string; referenceAnswer?: string; sourceExcerpt?: string; keyPoints: string[] };
type Row = { email: string; status: "completed" | "in_progress" | "not_started"; best?: Attempt; tries: number; pct: number | null };
const pct = (a?: Attempt) => (a && a.maxScore ? Math.round(((a.totalScore || 0) / a.maxScore) * 100) : null);
const tone = (p: number | null) => (p == null ? "text-stone" : p >= 75 ? "text-[#2f6f6a]" : p >= 50 ? "text-[#8a6417]" : "text-rust");

export default function VivaResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [watch, setWatch] = useState<{ sessionId: string; email: string } | null>(null);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useUrlState<"all" | Row["status"] | "flagged">("filter", "all");
  const [picked, setPicked] = useState<Set<string>>(() => new Set()); // ticked for promotion
  const [toast, setToast] = useState("");

  const load = useCallback(() => api.get(`/api/evaluation/assignments/${id}/results`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load results"))), [id]);
  useEffect(() => { load(); }, [load]);

  // ── Edit configuration: title, due date, fixed questions ──
  const [edit, setEdit] = useState<{ title: string; dueAt: string; questions: VQ[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const toLocal = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");
  const startEdit = () => d && setEdit({ title: d.assignment.title, dueAt: toLocal(d.assignment.dueAt), questions: (d.assignment.questions || []).map((q) => ({ ...q, keyPoints: [...q.keyPoints] })) });
  const save = async () => {
    if (!edit || !d) return;
    if (edit.dueAt && new Date(edit.dueAt) < new Date()) return setError("The due date can't be in the past.");
    setSaving(true); setError("");
    try {
      await api.patch(`/api/evaluation/assignments/${id}`, {
        title: edit.title, dueAt: edit.dueAt ? new Date(edit.dueAt).toISOString() : null,
        ...(d.assignment.questionMode === "fixed" ? { questions: edit.questions.filter((q) => q.question.trim()) } : {}),
      });
      setEdit(null);
      await load();
      window.dispatchEvent(new Event("synexis:assignments-changed")); // calendar, stream, sidebar refresh
    } catch (e) { setError(errMsg(e, "Couldn't save")); }
    finally { setSaving(false); }
  };
  const editQ = (i: number, patch: Partial<VQ>) => setEdit((e) => e && ({ ...e, questions: e.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));

  const rows = useMemo<Row[]>(() => {
    if (!d) return [];
    return d.assignment.studentEmails.map((email) => {
      const mine = d.attempts.filter((a) => a.userEmail === email);
      const done = mine.filter((a) => a.status === "completed").sort((a, b) => (pct(b) ?? 0) - (pct(a) ?? 0));
      const best = done[0] || mine[0];
      return { email, best, tries: mine.length, status: (done.length ? "completed" : mine.length ? "in_progress" : "not_started") as Row["status"], pct: done.length ? pct(done[0]) : null };
    }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  }, [d]);

  if (error && !d) return <p className="m-8 rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const a = d.assignment;
  const done = rows.filter((r) => r.status === "completed");
  const avg = done.length ? Math.round(done.reduce((n, r) => n + (r.pct || 0), 0) / done.length) : null;
  const flagged = (r: Row) => !!r.best && (r.best.tabSwitches > 0 || r.best.fullscreenExits > 0);
  const shown = filter === "all" ? rows : filter === "flagged" ? rows.filter(flagged) : rows.filter((r) => r.status === filter);
  // rank by this viva's score (completed only)
  const rankOf = new Map([...done].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)).map((r, i) => [r.email, i + 1]));
  const promoteList = rows.filter((r) => picked.has(r.email)).map((r) => ({ email: r.email, name: "", rank: rankOf.get(r.email) ?? null, overallPct: r.pct }));
  const togglePick = (email: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(email)) n.delete(email); else n.add(email); return n; });
  const allShownPicked = shown.length > 0 && shown.every((r) => picked.has(r.email));
  const classrooms = ROUNDS_ENABLED ? (d?.assignment.groups || []).filter((g) => g.kind !== "group") : []; // promote source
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
        title={a.title}
        actions={<button onClick={csv} className={btn.ghost}><Download size={14} /> CSV</button>} />

      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
      {/* Configuration */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold flex items-center gap-2 flex-1"><Mic size={15} className="text-[#6b5ca5]" /> Configuration</h3>
          {!edit ? <button onClick={startEdit} className={btn.ghost}><Pencil size={14} /> Edit</button> : (
            <>
              <button onClick={() => setEdit(null)} disabled={saving} className={btn.ghost}>Cancel</button>
              <button onClick={save} disabled={saving || !edit.title.trim() || (a.questionMode === "fixed" && !edit.questions.some((q) => q.question.trim()))} className={btn.primary}>{saving && <Loader size={14} />} Save</button>
            </>
          )}
        </div>
        {edit && (
          <div className="grid md:grid-cols-2 gap-3 rounded-lg border border-rust/30 bg-rust/5 p-3">
            <label className="block text-xs text-stone">Title
              <input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} maxLength={160} className="mt-1 w-full rounded-md border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust" /></label>
            <label className="block text-xs text-stone">Due date (shows on the calendar)
              <DateTimePicker value={edit.dueAt} onChange={(v) => setEdit({ ...edit, dueAt: v })} min={toLocal(new Date().toISOString())} placeholder="No due date" /></label>
          </div>
        )}
        <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div><dt className="text-[11px] text-stone">Doc</dt><dd>{a.fileId ? <Link href={`/teacher/docs/${a.fileId}`} className="hover:text-rust">{a.fileName || "Doc"}</Link> : "—"}</dd></div>
          <div><dt className="text-[11px] text-stone">Questions</dt><dd>{a.questionMode === "fixed" ? `Same ${a.count} for everyone` : `${a.count} random per student`}</dd></div>
          <div><dt className="text-[11px] text-stone">Difficulty · time</dt><dd className="capitalize">{a.difficulty} · {a.answerTimeSec < 60 ? `${a.answerTimeSec}s` : `${a.answerTimeSec / 60} min`} per answer</dd></div>
          <div><dt className="text-[11px] text-stone">Due</dt><dd>{a.dueAt ? new Date(a.dueAt).toLocaleString() : "No due date"}</dd></div>
          <div><dt className="text-[11px] text-stone">Created</dt><dd>{a.createdAt ? new Date(a.createdAt).toLocaleString() : "—"}</dd></div>
          <div className="sm:col-span-2 lg:col-span-3"><dt className="text-[11px] text-stone">Assigned to</dt>
            <dd className="flex flex-wrap gap-1 mt-0.5">{(a.groups || []).length ? a.groups!.map((g) => (
              <Link
                key={g._id}
                href={g.kind === "group" ? `/teacher/students/groups/${g._id}` : `/teacher/classrooms/${g._id}`}
                className="text-[11px] rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2 py-0.5 hover:underline inline-flex items-center gap-1"
              >
                {g.kind === "group" ? "Batch · " : ""}{g.name}
              </Link>
            )) : <span className="text-stone">{rows.length} students</span>}</dd></div>
        </dl>
        <div>
          <p className="text-[11px] text-stone mb-1">Sections covered</p>
          <div className="flex flex-wrap gap-1.5">
            {(a.sections || []).length ? a.sections!.map((x) => <span key={x._id} className="text-xs rounded-full border border-line px-2.5 py-0.5">{x.title} <span className="text-stone">· pp. {x.pageStart}–{x.pageEnd}</span></span>)
              : <span className="text-xs text-stone">{a.sectionTitle || "Whole doc"}</span>}
          </div>
        </div>
        {a.questionMode === "fixed" && edit && (
          <div className="space-y-2">
            <p className="text-[11px] text-stone">Questions · students who already started keep the version they got</p>
            <ol className="space-y-2">
              {edit.questions.map((q, i) => (
                <li key={i} className="rounded-md border border-line bg-paper p-2.5 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <span className="font-label text-xs text-stone pt-2 w-5 text-right">{i + 1}.</span>
                    <textarea value={q.question} onChange={(e) => editQ(i, { question: e.target.value })} rows={2} maxLength={1000} className="flex-1 rounded-md border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust resize-none" />
                    <button type="button" onClick={() => setEdit({ ...edit, questions: edit.questions.filter((_, j) => j !== i) })} aria-label="Remove question" className="p-2 rounded text-stone hover:text-rust cursor-pointer"><Trash2 size={14} /></button>
                  </div>
                  <textarea value={q.keyPoints.join("\n")} onChange={(e) => editQ(i, { keyPoints: e.target.value.split("\n") })} rows={2} placeholder="Key points — one per line (used for grading)"
                    className="ml-7 w-[calc(100%-1.75rem)] rounded-md border border-line bg-paper-2 px-3 py-2 text-xs outline-none focus:border-rust resize-none" />
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => setEdit({ ...edit, questions: [...edit.questions, { question: "", keyPoints: [] }] })} disabled={edit.questions.length >= 10}
              className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"><Plus size={12} /> Add question</button>
          </div>
        )}
        {a.questionMode === "fixed" && !edit && (a.questions || []).length > 0 && (
          <details className="group">
            <summary className="list-none cursor-pointer text-xs text-rust hover:underline inline-flex items-center gap-1"><ChevronRight size={12} className="group-open:rotate-90 transition-transform" /> Show the {a.questions!.length} questions</summary>
            <ol className="mt-2 space-y-2">
              {a.questions!.map((q, i) => (
                <li key={i} className="text-sm rounded-md border border-line bg-paper p-3">
                  <p><span className="font-label text-xs text-stone mr-2">{i + 1}.</span>{q.question}</p>
                  {q.keyPoints.length > 0 && <p className="text-[11px] text-stone mt-1">Key points: {q.keyPoints.join(" · ")}</p>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Students" value={rows.length} />
        <Stat label="Completed" value={`${done.length}/${rows.length}`} />
        <Stat label="Average score" value={avg == null ? "—" : `${avg}%`} />
        <Stat label="Integrity flags" value={count("flagged")} hint="tab switches or fullscreen exits" />
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-1.5">
          {classrooms.length > 0 && (
            <input type="checkbox" aria-label="Select all shown" checked={allShownPicked}
              onChange={() => setPicked(allShownPicked ? new Set() : new Set(shown.map((r) => r.email)))}
              className="mr-2 cursor-pointer accent-[#c2612e]" />
          )}
          {([["all", "All"], ["completed", "Completed"], ["in_progress", "In progress"], ["not_started", "Not started"], ["flagged", "Flagged"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`font-label text-xs rounded-full border px-3 py-1.5 cursor-pointer ${filter === k ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust"}`}>{l} · {count(k)}</button>
          ))}
          <PromoteBar classes={classrooms} students={promoteList} label="this viva's score"
            onDone={(m) => { setPicked(new Set()); setToast(m); setTimeout(() => setToast(""), 4000); }} />
        </div>
        {toast && <p className="px-4 py-2 text-xs bg-[#2f6f6a]/10 text-[#2f6f6a] border-b border-line">✓ {toast}</p>}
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
                <li key={r.email} className="flex items-center">
                  {classrooms.length > 0 && (
                    <input type="checkbox" aria-label={`Select ${r.email}`} checked={picked.has(r.email)} onChange={() => togglePick(r.email)}
                      className="ml-4 cursor-pointer accent-[#c2612e] shrink-0" />
                  )}
                  {r.best ? <Link href={`/teacher/vivas/${r.best.sessionId}`} className="flex-1 min-w-0 px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>
                    : <Link href={`/teacher/students/${encodeURIComponent(r.email)}`} className="flex-1 min-w-0 px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>}
                  {r.status === "in_progress" && r.best?.connected && (
                    <button type="button" onClick={() => setWatch({ sessionId: r.best!.sessionId, email: r.email })}
                      title="Watch this student's viva live"
                      className="mr-4 shrink-0 font-label text-xs rounded-lg border px-2.5 py-1.5 inline-flex items-center gap-1.5 cursor-pointer border-red-400/60 text-red-500 bg-red-500/5 hover:bg-red-500/10">
                      <Radio size={12} className="animate-pulse" /> Watch live
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {done.length > 0 && <p className="text-xs text-stone inline-flex items-center gap-1"><CheckCircle2 size={12} /> Click a student to see every question, their spoken answer, the score and what they missed.</p>}
      {watch && <LiveVivaMonitor assignmentId={String(id)} sessionId={watch.sessionId} email={watch.email} onClose={() => setWatch(null)} />}
    </div>
  );
}
