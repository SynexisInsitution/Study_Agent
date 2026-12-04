"use client";

// Round pipelines (recruitment / interview rounds).
// Each round is its own classroom; all rounds share a pipelineId.
// GET  /api/teacher/classrooms/:id/pipeline
// POST /api/teacher/classrooms/:id/promote

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, GitBranch, History, X, Trophy, Undo2 } from "lucide-react";
import api from "@/lib/axios/api";

export type PipelineRound = { _id: string; name: string; round: number; students: number; archived: boolean; current: boolean };
export type PipelinePromotion = {
  _id: string; fromClassId: string; toClassId: string; fromClassName: string; toClassName: string;
  fromRound: number; toRound: number; count: number; note: string; createdAt: string;
  criteria: { rankFrom: number | null; rankTo: number | null; minScore: number | null; manual: boolean };
};
export type Pipeline = {
  pipelineId: string;
  round: number;
  rounds: PipelineRound[];
  promotions: PipelinePromotion[];
  /** for students of THIS class: highest round they're in now */
  reached: Record<string, { round: number; classId: string | null; className: string | null; withdrawn: number[] }>;
  /** for students of THIS class: how they got here (rank/score in the previous round) */
  origin: Record<string, { fromRound: number; fromClassId: string; fromClassName: string; rank: number | null; overallPct: number | null }>;
};
export type PromoteStudent = { email: string; name: string; rank: number | null; overallPct: number | null };

/** Send students back: remove them from this round (Round 2+). */
export const demoteStudents = (classId: string, emails: string[]) =>
  api.post(`/api/teacher/classrooms/${classId}/demote`, { emails }).then((r) => r.data as { demoted: number });

export const fetchPipeline = (classId: string) =>
  api.get(`/api/teacher/classrooms/${classId}/pipeline`).then((r) => (r.data.pipeline || null) as Pipeline | null);

const criteriaText = (c: PipelinePromotion["criteria"]) => {
  const parts: string[] = [];
  if (c.rankFrom != null || c.rankTo != null) parts.push(`Rank ${c.rankFrom ?? 1}–${c.rankTo ?? "…"}`);
  if (c.minScore != null) parts.push(`≥ ${c.minScore}%`);
  if (c.manual) parts.push("hand-picked");
  return parts.join(" · ") || "Selected";
};

/** Round chips across the top of a classroom: jump between rounds of the same pipeline. */
export function PipelineStrip({ p }: { p: Pipeline }) {
  const [showHistory, setShowHistory] = useState(false);
  const cur = p.rounds.find((r) => r.current);
  const incoming = p.promotions.filter((x) => x.toClassId === cur?._id);
  const origin = incoming[incoming.length - 1];

  return (
    <div className="mt-4 card p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-label text-xs text-stone inline-flex items-center gap-1.5 mr-1"><GitBranch size={13} /> Pipeline</span>
        {p.rounds.map((r, i) => (
          <span key={r._id} className="inline-flex items-center gap-2">
            {i > 0 && <ArrowRight size={12} className="text-stone" />}
            <Link href={`/teacher/classrooms/${r._id}?tab=Results`}
              className={`font-label text-xs rounded-lg px-2.5 py-1 border transition-colors ${
                r.current ? "bg-char text-paper-2 border-char" : "border-line hover:border-rust hover:text-rust"
              } ${r.archived ? "opacity-50" : ""}`}
              title={r.name}>
              Round {r.round} <span className={r.current ? "text-paper-2/70" : "text-stone"}>· {r.students}</span>
            </Link>
          </span>
        ))}
        {p.promotions.length > 0 && (
          <button type="button" onClick={() => setShowHistory((v) => !v)}
            className="ml-auto font-label text-xs inline-flex items-center gap-1.5 text-stone hover:text-rust cursor-pointer">
            <History size={13} /> {showHistory ? "Hide" : "History"} ({p.promotions.length})
          </button>
        )}
      </div>

      {origin && (
        <p className="text-xs text-stone">
          Round {p.round} · {origin.count} students promoted from{" "}
          <Link href={`/teacher/classrooms/${origin.fromClassId}?tab=Results`} className="text-rust hover:underline">{origin.fromClassName}</Link>
          {" "}({criteriaText(origin.criteria)}) on {new Date(origin.createdAt).toLocaleDateString()}
        </p>
      )}

      {showHistory && (
        <ul className="border-t border-line pt-2 space-y-1.5">
          {p.promotions.map((x) => (
            <li key={x._id} className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-label text-stone w-20 shrink-0">{new Date(x.createdAt).toLocaleDateString()}</span>
              <span className="font-label font-semibold">{x.count}</span> students
              <span className="text-stone">R{x.fromRound}</span><ArrowRight size={11} className="text-stone" />
              <Link href={`/teacher/classrooms/${x.toClassId}?tab=Results`} className="text-rust hover:underline">{x.toClassName}</Link>
              <span className="text-stone">· {criteriaText(x.criteria)}{x.note ? ` · “${x.note}”` : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Modal: move the selected students to the next round (new or existing classroom). */
export function PromoteModal({ classId, className, pipeline, students, criteria, onClose, onDone }: {
  classId: string;
  className: string;
  pipeline: Pipeline | null;
  students: PromoteStudent[];
  criteria: { rankFrom?: number | null; rankTo?: number | null; minScore?: number | null; manual?: boolean };
  onClose: () => void;
  onDone: (res: { classroom: { _id: string; name: string; round: number } }) => void;
}) {
  const curRound = pipeline?.round || 1;
  const nextRounds = (pipeline?.rounds || []).filter((r) => r.round > curRound && !r.archived);
  const [mode, setMode] = useState<"new" | "existing">(nextRounds.length ? "existing" : "new");
  const [name, setName] = useState(`${className.replace(/\s+—\s+Round \d+$/, "")} — Round ${curRound + 1}`);
  const [targetId, setTargetId] = useState(nextRounds[0]?._id || "");
  const [copyDocs, setCopyDocs] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const { data } = await api.post(`/api/teacher/classrooms/${classId}/promote`, {
        students,
        target: mode === "new" ? { mode, name } : { mode, classId: targetId },
        copyDocs, note, criteria,
      });
      onDone(data);
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErr(msg || "Could not promote students");
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-char/40 flex items-center justify-center p-4 print:hidden" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Promote students" className="card bg-paper-2 w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-label font-bold text-lg inline-flex items-center gap-2"><Trophy size={18} className="text-[#8a6417]" /> Promote {students.length} student{students.length === 1 ? "" : "s"}</h3>
            <p className="text-xs text-stone mt-0.5">Round {curRound} → Round {curRound + 1}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-stone hover:text-rust cursor-pointer"><X size={18} /></button>
        </div>

        <div className="max-h-28 overflow-y-auto rounded-lg border border-line bg-paper px-3 py-2 text-xs space-y-0.5">
          {students.map((s) => (
            <div key={s.email} className="flex justify-between gap-2">
              <span className="truncate">{s.rank ? <span className="font-label text-stone mr-1.5">#{s.rank}</span> : null}{s.name || s.email}</span>
              <span className="font-label text-stone shrink-0">{s.overallPct != null ? `${s.overallPct}%` : "—"}</span>
            </div>
          ))}
        </div>

        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === "new"} onChange={() => setMode("new")} /> Create new classroom
          </label>
          {mode === "new" && (
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120}
              className="w-full bg-paper border border-line rounded-lg px-3 py-2 text-sm outline-none focus:border-rust" />
          )}
          <label className={`flex items-center gap-2 ${nextRounds.length ? "cursor-pointer" : "opacity-40"}`}>
            <input type="radio" disabled={!nextRounds.length} checked={mode === "existing"} onChange={() => setMode("existing")} /> Add to existing round
          </label>
          {mode === "existing" && nextRounds.length > 0 && (
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)}
              className="w-full bg-paper border border-line rounded-lg px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer">
              {nextRounds.map((r) => <option key={r._id} value={r._id}>Round {r.round} · {r.name} ({r.students})</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input type="checkbox" checked={copyDocs} onChange={(e) => setCopyDocs(e.target.checked)} /> Give them this class&apos;s docs
          </label>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note to students (optional) — e.g. Shortlisted for interview"
            className="w-full bg-paper border border-line rounded-lg px-3 py-2 text-sm outline-none focus:border-rust" />
        </div>

        {err && <p role="alert" className="text-xs text-rust">{err}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="font-label text-sm rounded-lg border border-line px-4 py-2 hover:border-rust cursor-pointer">Cancel</button>
          <button type="button" onClick={submit} disabled={busy || (mode === "new" ? !name.trim() : !targetId)}
            className="font-label text-sm rounded-lg bg-rust text-white px-4 py-2 hover:bg-rust-dark disabled:opacity-40 cursor-pointer">
            {busy ? "Promoting…" : `Promote ${students.length}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Modal: send the selected students back out of this round (Round 2+). */
export function DemoteModal({ classId, round, students, onClose, onDone }: {
  classId: string;
  round: number;
  students: PromoteStudent[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      await demoteStudents(classId, students.map((s) => s.email));
      onDone();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErr(msg || "Could not demote students");
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-char/40 flex items-center justify-center p-4 print:hidden" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Demote students" className="card bg-paper-2 w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-label font-bold text-lg inline-flex items-center gap-2"><Undo2 size={18} className="text-rust" /> Demote {students.length} student{students.length === 1 ? "" : "s"}</h3>
            <p className="text-xs text-stone mt-0.5">Round {round} → back to Round {round - 1}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-stone hover:text-rust cursor-pointer"><X size={18} /></button>
        </div>

        <div className="max-h-36 overflow-y-auto rounded-lg border border-line bg-paper px-3 py-2 text-xs space-y-0.5">
          {students.map((s) => (
            <div key={s.email} className="flex justify-between gap-2">
              <span className="truncate">{s.rank ? <span className="font-label text-stone mr-1.5">#{s.rank}</span> : null}{s.name || s.email}</span>
              <span className="font-label text-stone shrink-0">{s.overallPct != null ? `${s.overallPct}%` : "—"}</span>
            </div>
          ))}
        </div>

        <ul className="text-xs text-stone space-y-1 list-disc pl-4">
          <li>Removed from this round and lose its doc access.</li>
          <li>They stay in Round {round - 1} and show there as <span className="font-label">withdrawn</span>.</li>
          <li>Their scores from this round are kept. You can promote them again later.</li>
        </ul>

        {err && <p role="alert" className="text-xs text-rust">{err}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="font-label text-sm rounded-lg border border-line px-4 py-2 hover:border-rust cursor-pointer">Cancel</button>
          <button type="button" onClick={submit} disabled={busy || !students.length}
            className="font-label text-sm rounded-lg border border-rust bg-rust text-white px-4 py-2 hover:bg-rust-dark disabled:opacity-40 cursor-pointer">
            {busy ? "Demoting…" : `Demote ${students.length}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Promote bar for a single viva / assignment results page.
 * `classes` = the classrooms this viva/assignment was given to (the promotion source).
 * `students` = the ticked students (rank/score from THIS viva/assignment).
 */
export function PromoteBar({ classes, students, label = "this viva", onDone }: {
  classes: { _id: string; name: string }[];
  students: PromoteStudent[];
  label?: string;
  onDone?: (msg: string) => void;
}) {
  const [sourceId, setSourceId] = useState(classes[0]?._id || "");
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [open, setOpen] = useState(false);
  const source = classes.find((c) => c._id === sourceId) || classes[0];

  useEffect(() => {
    if (!source?._id) return;
    let stop = false;
    fetchPipeline(source._id).then((p) => { if (!stop) setPipeline(p); }).catch(() => {});
    return () => { stop = true; };
  }, [source?._id]);

  if (!classes.length) return null;
  return (
    <>
      <div className="flex items-center gap-2 ml-auto">
        {classes.length > 1 && (
          <select value={source?._id} onChange={(e) => setSourceId(e.target.value)} aria-label="Promote from classroom"
            className="border border-line bg-paper-2 rounded-lg px-2 py-1.5 font-label text-xs outline-none focus:border-rust cursor-pointer max-w-[200px]">
            {classes.map((c) => <option key={c._id} value={c._id}>From {c.name}</option>)}
          </select>
        )}
        <button type="button" onClick={() => setOpen(true)} disabled={!students.length}
          title={`Move the ticked students to the next round, ranked by ${label}`}
          className="font-label text-xs rounded-lg bg-char text-paper-2 px-3 py-1.5 inline-flex items-center gap-1.5 hover:bg-rust disabled:opacity-40 cursor-pointer">
          <Trophy size={13} /> Promote {students.length} →
        </button>
      </div>
      {open && source && (
        <PromoteModal
          classId={source._id}
          className={source.name}
          pipeline={pipeline}
          students={students}
          criteria={{ manual: true }}
          onClose={() => setOpen(false)}
          onDone={(r) => {
            setOpen(false);
            fetchPipeline(source._id).then(setPipeline).catch(() => {});
            onDone?.(`${students.length} promoted to ${r.classroom.name}`);
          }}
        />
      )}
    </>
  );
}

/** Student view of a round pipeline: rounds they reached (linkable) and rounds still ahead. */
export type StudentPipeline = {
  round: number;
  rounds: { round: number; reached: boolean; current: boolean; _id?: string; name?: string }[];
};
export function StudentPipelineStrip({ p }: { p: StudentPipeline }) {
  const furthest = Math.max(...p.rounds.filter((r) => r.reached).map((r) => r.round));
  return (
    <div className="card p-3 flex flex-wrap items-center gap-2">
      <span className="font-label text-xs text-stone inline-flex items-center gap-1.5 mr-1"><GitBranch size={13} /> Your rounds</span>
      {p.rounds.map((r, i) => (
        <span key={`${r.round}-${i}`} className="inline-flex items-center gap-2">
          {i > 0 && <ArrowRight size={12} className={r.reached ? "text-rust" : "text-stone/50"} />}
          {r.reached && r._id ? (
            <Link href={`/student/classrooms/${r._id}`}
              className={`font-label text-xs rounded-lg px-2.5 py-1 border transition-colors ${
                r.current ? "bg-char text-paper-2 border-char" : "border-rust/40 text-rust hover:bg-rust/10"
              }`} title={r.name}>
              {r.current ? "●" : "✓"} Round {r.round}
            </Link>
          ) : (
            <span className="font-label text-xs rounded-lg px-2.5 py-1 border border-dashed border-line text-stone/70" title="Not reached yet">
              Round {r.round}
            </span>
          )}
        </span>
      ))}
      {furthest > p.round && (
        <span className="text-xs text-[#2f6f6a] ml-auto">🎉 You&apos;ve been selected for Round {furthest}</span>
      )}
    </div>
  );
}
