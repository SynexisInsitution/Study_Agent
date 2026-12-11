"use client";
import DateTimePicker from "@/components/teacher/DateTimePicker";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Trash2, CheckCircle2, Clock, CircleDashed, School, UsersRound, FileText, Pencil, X, AlertTriangle, ChevronRight, Megaphone, Send, ListChecks, Award, CalendarClock } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PromoteBar } from "@/components/teacher/ClassPipeline";
import { PageHeader, Stat, btn, input, errMsg } from "@/components/teacher/classrooms";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { ROUNDS_ENABLED } from "@/lib/features";

export type Sub = { answers?: { qIndex: number; text: string; fileName: string; fileSize?: number; hasFile: boolean }[]; _id: string; fileName: string; fileSize: number; note: string; submittedAt: string; marks: number | null; feedback: string; late: boolean };
export type HWData = {
  homework: { _id: string; title: string; instructions: string; questions: { text: string }[]; answerMode?: "file" | "per_question"; maxMarks: number; dueAt: string | null; createdAt: string; doc: { _id: string; fileName: string } | null; targets: { _id: string; name: string; kind: string }[]; announcements?: { _id: string; text: string; at: string }[] };
  students: { email: string; name: string; submission: Sub | null }[];
};
export type Status = "graded" | "to_grade" | "missing" | "pending";
const statusOf = (s: HWData["students"][number], dueAt: string | null): Status =>
  s.submission ? (s.submission.marks != null ? "graded" : "to_grade") : dueAt && new Date(dueAt) < new Date() ? "missing" : "pending";
const local = (d: string | null) => (d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");

const FILTERS: { k: "all" | Status | "late"; label: string }[] = [
  { k: "all", label: "All" }, { k: "to_grade", label: "Submitted · to grade" }, { k: "graded", label: "Graded" },
  { k: "pending", label: "Not submitted" }, { k: "missing", label: "Missing (past due)" }, { k: "late", label: "Late" },
];

export default function HomeworkDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [d, setD] = useState<HWData | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useUrlState<(typeof FILTERS)[number]["k"]>("filter", "all");
  const [editing, setEditing] = useState(false);
  const [confirm, dialog] = useConfirm();
  const [picked, setPicked] = useState<Set<string>>(() => new Set()); // ticked for promotion
  const [toast, setToast] = useState("");

  const load = useCallback(() => api.get(`/api/homework/${id}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load"))), [id]);
  useEffect(() => { load(); }, [load]);
  const rows = useMemo(() => (d ? d.students.map((s) => ({ ...s, status: statusOf(s, d.homework.dueAt) })) : []), [d]);

  if (error) return <p className="m-8 rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const h = d.homework;
  const count = (k: (typeof FILTERS)[number]["k"]) => k === "all" ? rows.length : k === "late" ? rows.filter((r) => r.submission?.late).length : rows.filter((r) => r.status === k).length;
  const shown = filter === "all" ? rows : filter === "late" ? rows.filter((r) => r.submission?.late) : rows.filter((r) => r.status === filter);
  const pastDue = !!h.dueAt && new Date(h.dueAt) < new Date();
  // promotion: rank by this assignment's marks (graded only)
  const pctOf = (s: (typeof rows)[number]) => (s.submission?.marks != null && h.maxMarks ? Math.round((s.submission.marks / h.maxMarks) * 100) : null);
  const rankOf = new Map(rows.filter((r) => pctOf(r) != null).sort((a, b) => pctOf(b)! - pctOf(a)!).map((r, i) => [r.email, i + 1]));
  const promoteList = rows.filter((r) => picked.has(r.email)).map((r) => ({ email: r.email, name: r.name, rank: rankOf.get(r.email) ?? null, overallPct: pctOf(r) }));
  const togglePick = (email: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(email)) n.delete(email); else n.add(email); return n; });
  const allShownPicked = shown.length > 0 && shown.every((r) => picked.has(r.email));
  const classrooms = ROUNDS_ENABLED ? h.targets.filter((t) => t.kind !== "group") : []; // promote source

  const del = () => confirm({ title: `Delete "${h.title}"?`, message: "All submissions are deleted too.", confirmLabel: "Delete", tone: "danger", icon: "delete",
    onConfirm: async () => { await api.delete(`/api/homework/${id}`); router.push("/teacher/assignments"); } });

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      {dialog}
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Assignments", href: "/teacher/assignments" }, { label: h.title }]}
        title={h.title}
        sub={<span className="flex flex-wrap items-center gap-2 mt-1">
          {h.targets.map((t) => (
            <Link
              key={t._id}
              href={t.kind === "group" ? `/teacher/students/groups/${t._id}` : `/teacher/classrooms/${t._id}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium hover:opacity-85 ${
                t.kind === "group"
                  ? "border-[#6b5ca5]/30 bg-[#6b5ca5]/10 text-[#6b5ca5]"
                  : "border-[#2f6f6a]/30 bg-[#2f6f6a]/10 text-[#2f6f6a]"
              }`}
            >
              {t.kind === "group" ? <UsersRound size={12} /> : <School size={12} />}
              {t.name}
            </Link>
          ))}
          {!h.questions?.length
            ? <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-stone/30 bg-stone/10 text-stone"><FileText size={12} /> File upload only</span>
            : h.answerMode === "per_question"
              ? <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-[#6b5ca5]/30 bg-[#6b5ca5]/10 text-[#6b5ca5]"><ListChecks size={12} /> Answer each question</span>
              : <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-[#2f6f6a]/30 bg-[#2f6f6a]/10 text-[#2f6f6a]"><FileText size={12} /> One PDF / Word file</span>}
          <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-rust/30 bg-rust/10 text-rust"><Award size={12} /> {h.maxMarks} marks</span>
          {h.createdAt && (
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-line bg-paper text-stone">
              <Clock size={12} /> Assigned {new Date(h.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
            </span>
          )}
          {h.dueAt
            ? <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${pastDue ? "border-rust/40 bg-rust/10 text-rust" : "border-[#b7791f]/30 bg-[#b7791f]/10 text-[#b7791f]"}`}><CalendarClock size={12} /> {pastDue ? "Closed" : "Due"} {new Date(h.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
            : <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-line bg-paper text-stone"><CalendarClock size={12} /> No due date</span>}
        </span>}
        actions={<>
          <button onClick={() => setEditing(true)} className={btn.ghost}><Pencil size={14} /> Edit</button>
          <button onClick={del} className={btn.danger}><Trash2 size={15} /> Delete</button>
        </>} />
      {editing && <EditHomework h={h} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Students" value={rows.length} />
        <Stat label="Submitted" value={rows.filter((r) => r.submission).length} />
        <Stat label="Graded" value={count("graded")} />
        <Stat label={pastDue ? "Missing · scored 0" : "Not submitted yet"} value={pastDue ? count("missing") : count("pending")} />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-1.5">
            {classrooms.length > 0 && (
              <input type="checkbox" aria-label="Select all shown" checked={allShownPicked}
                onChange={() => setPicked(allShownPicked ? new Set() : new Set(shown.map((r) => r.email)))}
                className="mr-2 cursor-pointer accent-[#c2612e]" />
            )}
            {FILTERS.filter((f) => f.k !== "missing" || pastDue).filter((f) => f.k !== "pending" || !pastDue).map((f) => (
              <button key={f.k} onClick={() => setFilter(f.k)} className={`font-label text-xs rounded-full border px-3 py-1.5 cursor-pointer ${filter === f.k ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust"}`}>
                {f.label} · {count(f.k)}
              </button>
            ))}
            <PromoteBar classes={classrooms} students={promoteList} label="this assignment's marks"
              onDone={(m) => { setPicked(new Set()); setToast(m); setTimeout(() => setToast(""), 4000); }} />
          </div>
          {toast && <p className="px-4 py-2 text-xs bg-[#2f6f6a]/10 text-[#2f6f6a] border-b border-line">✓ {toast}</p>}
          {!shown.length ? <p className="p-6 text-sm text-stone">No students in this filter.</p> : (
            <ul className="divide-y divide-line">
              {shown.map((s) => {
                const sub = s.submission;
                const inner = (
                  <>
                    <span className="w-9 h-9 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs shrink-0">{(s.name || s.email)[0]?.toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium truncate">{s.name || s.email}</span>
                      <span className="block text-[11px] text-stone truncate">{sub ? `${sub.fileName} · ${new Date(sub.submittedAt).toLocaleString()}` : s.email}</span>
                    </span>
                    {s.status === "graded" ? <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2 py-0.5 inline-flex items-center gap-1"><CheckCircle2 size={11} /> {sub!.marks}/{h.maxMarks}</span>
                      : s.status === "to_grade" ? <span className="text-[11px] font-label rounded-full bg-[#d9a441]/15 text-[#8a6417] px-2 py-0.5 inline-flex items-center gap-1"><Clock size={11} /> To grade{sub!.late ? " · late" : ""}</span>
                      : s.status === "missing" ? <span className="text-[11px] font-label rounded-full bg-rust/12 text-rust px-2 py-0.5 inline-flex items-center gap-1"><AlertTriangle size={11} /> Missing · 0/{h.maxMarks}</span>
                      : <span className="text-[11px] font-label rounded-full bg-line text-stone px-2 py-0.5 inline-flex items-center gap-1"><CircleDashed size={11} /> Not submitted</span>}
                    {sub && <ChevronRight size={15} className="text-stone" />}
                  </>
                );
                return (
                  <li key={s.email} className="flex items-center">
                    {classrooms.length > 0 && (
                      <input type="checkbox" aria-label={`Select ${s.name || s.email}`} checked={picked.has(s.email)} onChange={() => togglePick(s.email)}
                        className="ml-4 cursor-pointer accent-[#c2612e] shrink-0" />
                    )}
                    {sub ? <Link href={`/teacher/assignments/${id}/${encodeURIComponent(s.email)}`} className="flex-1 min-w-0 px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>
                      : <Link href={`/teacher/students/${encodeURIComponent(s.email)}`} className="flex-1 min-w-0 px-4 py-3 flex items-center gap-3 hover:bg-paper/60">{inner}</Link>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="card p-5 space-y-4 xl:sticky xl:top-6">
          <div className="flex flex-wrap gap-1">
            {h.targets.map((t) => (
              <span key={t._id} className={`text-[11px] rounded-full px-2 py-0.5 inline-flex items-center gap-1 ${t.kind === "group" ? "bg-[#6b5ca5]/10 text-[#6b5ca5]" : "bg-[#2f6f6a]/10 text-[#2f6f6a]"}`}>
                {t.kind === "group" ? <UsersRound size={10} /> : <School size={10} />}{t.name}
              </span>
            ))}
          </div>
          {h.instructions && (
            <div>
              <p className="text-[11px] font-label uppercase tracking-[0.12em] text-stone mb-1">Instructions</p>
              <p className="text-sm whitespace-pre-wrap">{h.instructions}</p>
            </div>
          )}
          {h.questions.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-label uppercase tracking-[0.12em] text-stone">Questions ({h.questions.length})</p>
              <ol className="space-y-2.5 text-sm list-decimal pl-5">{h.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q.text}</li>)}</ol>
            </div>
          )}
          {h.doc && <Link href={`/teacher/docs/${h.doc._id}`} className="text-xs text-rust hover:underline inline-flex items-center gap-1"><FileText size={12} /> {h.doc.fileName}</Link>}
          <Announcements hid={h._id} list={h.announcements || []} reload={load} />
          {pastDue && <p className="text-[11px] text-stone border-t border-line pt-3">Past the deadline, students who didn&apos;t submit are scored 0. Extend the due date with <b>Edit</b> to reopen it.</p>}
        </aside>
      </div>
    </div>
  );
}

function EditHomework({ h, onClose, onSaved }: { h: HWData["homework"]; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(h.title);
  const [dueAt, setDueAt] = useState(local(h.dueAt));
  const [maxMarks, setMaxMarks] = useState(h.maxMarks);
  const [instructions, setInstructions] = useState(h.instructions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (dueAt && new Date(dueAt) < new Date()) return setError("The deadline can't be in the past.");
    setBusy(true); setError("");
    try { await api.patch(`/api/homework/${h._id}`, { title, dueAt: dueAt ? new Date(dueAt).toISOString() : null, maxMarks, instructions }); onSaved(); }
    catch (e) { setError(errMsg(e, "Couldn't save")); setBusy(false); }
  };
  const label = "block text-xs font-medium text-stone mb-1.5";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal-panel w-full max-w-lg p-5 space-y-4 animate-[popIn_.18s_ease]">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Edit assignment</h2><button onClick={onClose} className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer"><X size={16} /></button></div>
        <label className="block"><span className={label}>Name</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={input} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={label}>Deadline</span><DateTimePicker value={dueAt} onChange={setDueAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)} placeholder="No due date" /></label>
          <label className="block"><span className={label}>Max marks</span><input type="number" min={1} max={1000} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value) || 1)} className={input} /></label>
        </div>
        <label className="block"><span className={label}>Instructions</span><textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} className={`${input} resize-none`} /></label>
        {error && <p className="text-xs text-rust">{error}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className={btn.ghost}>Cancel</button><button onClick={save} disabled={!title.trim() || busy} className={btn.primary}>{busy && <Loader size={14} />} Save</button></div>
      </div>
    </div>
  );
}

/** Announcements posted on this assignment — every assigned student is notified. */
function Announcements({ hid, list, reload }: { hid: string; list: { _id: string; text: string; at: string }[]; reload: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = async () => {
    setBusy(true); setError("");
    try { await api.post(`/api/homework/${hid}/announcements`, { text }); setText(""); reload(); }
    catch (e) { setError(errMsg(e, "Couldn't post")); } finally { setBusy(false); }
  };
  const del = async (aid: string) => { await api.delete(`/api/homework/${hid}/announcements/${aid}`); reload(); };
  return (
    <div className="border-t border-line pt-4 space-y-3">
      <p className="text-[11px] font-label uppercase tracking-[0.12em] text-stone flex items-center gap-1.5"><Megaphone size={12} className="text-rust" /> Announcements</p>
      <div className="flex gap-2 items-end">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={text ? 3 : 1} maxLength={2000}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) post(); }}
          placeholder="Tell students something about this assignment…" className={`${input} !py-2 text-sm resize-none flex-1`} />
        <button onClick={post} disabled={!text.trim() || busy} className={btn.primary} aria-label="Post">{busy ? <Loader size={14} /> : <Send size={14} />}</button>
      </div>
      {error && <p className="text-xs text-rust">{error}</p>}
      {[...list].reverse().map((a) => (
        <div key={a._id} className="rounded-lg bg-paper border border-line px-3 py-2 group">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-stone">{new Date(a.at).toLocaleString()}</span>
            <button onClick={() => del(a._id)} className="text-stone hover:text-rust opacity-0 group-hover:opacity-100 cursor-pointer" aria-label="Delete"><Trash2 size={12} /></button>
          </div>
          <p className="text-sm whitespace-pre-wrap mt-0.5">{a.text}</p>
        </div>
      ))}
    </div>
  );
}
