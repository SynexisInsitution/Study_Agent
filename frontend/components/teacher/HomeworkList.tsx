"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, FilePen, School, UsersRound, CalendarClock } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty, btn, errMsg } from "@/components/teacher/classrooms";
import { usePaged, useServerPage } from "@/components/ui/Pager";
import { openCreateHomework, HOMEWORK_CHANGED } from "@/components/teacher/CreateHomeworkModal";
import Dropdown from "@/components/ui/Dropdown";

export type HomeworkRow = { _id: string; title: string; questions: number; maxMarks: number; dueAt: string | null; createdAt: string; assignedBy?: string; doc: string; targets: { _id: string; name: string; kind: string }[]; students: number; submitted: number; graded: number };

export function HomeworkList({ rows, classId }: { rows: HomeworkRow[]; classId?: string }) {
  const shown = classId ? rows.filter((r) => r.targets.some((t) => t._id === classId)) : rows;
  const paged = usePaged(shown);
  if (!shown.length)
    return <Empty title="No assignments yet">Create one with questions; students upload their answers as PDF or Word.
      <div className="mt-5"><button onClick={() => openCreateHomework({ classId })} className={btn.primary}><Plus size={15} /> Create assignment</button></div></Empty>;
  return (
    <>
    <div className="card divide-y divide-line">
      {paged.items.map((r) => {
        const pct = r.students ? Math.round((r.submitted / r.students) * 100) : 0;
        const overdue = r.dueAt && new Date(r.dueAt) < new Date();
        return (
          <Link key={r._id} href={`/teacher/assignments/${r._id}`} className="p-5 grid md:grid-cols-[minmax(0,1fr)_200px_190px] gap-4 items-center hover:bg-paper/50">
            <div className="min-w-0">
              <p className="font-semibold truncate flex items-center gap-2"><FilePen size={15} className="text-rust shrink-0" />{r.title}</p>
              <p className="text-xs text-stone truncate mt-0.5">{r.questions} question{r.questions === 1 ? "" : "s"} · {r.maxMarks} marks{r.doc ? ` · ${r.doc}` : ""}</p>
              <p className="text-xs text-stone truncate mt-0.5">
                {r.assignedBy ? `Assigned by ${r.assignedBy}` : ""}
                {r.assignedBy && r.createdAt ? " · " : ""}
                {r.createdAt ? `Assigned: ${new Date(r.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
              </p>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {r.targets.map((t) => (
                  <span key={t._id} className={`text-[11px] rounded-full px-2 py-0.5 inline-flex items-center gap-1 ${t.kind === "group" ? "bg-[#6b5ca5]/10 text-[#6b5ca5]" : "bg-[#2f6f6a]/10 text-[#2f6f6a]"}`}>
                    {t.kind === "group" ? <UsersRound size={10} /> : <School size={10} />}{t.name}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-stone"><span>{r.submitted}/{r.students} submitted</span><span>{r.graded} graded</span></div>
              <div className="h-2 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-rust" style={{ width: `${pct}%` }} /></div>
            </div>
            <p className={`text-xs text-right inline-flex items-center gap-1 justify-end ${overdue ? "text-rust" : "text-stone"}`}>
              <CalendarClock size={12} className="shrink-0" />
              {r.dueAt ? `Due: ${new Date(r.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "No due date"}
            </p>
          </Link>
        );
      })}
    </div>
    {paged.pager}
    </>
  );
}

export function useHomework() {
  const [rows, setRows] = useState<HomeworkRow[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => { api.get("/api/homework").then((r) => setRows(r.data.homework)).catch((e) => { setError(errMsg(e, "Couldn't load assignments")); setRows([]); }); }, []);
  useEffect(() => {
    load();
    window.addEventListener(HOMEWORK_CHANGED, load);
    return () => window.removeEventListener(HOMEWORK_CHANGED, load);
  }, [load]);
  return { rows, error };
}

export default function AssignmentsPage() {
  const [cls, setCls] = useState("");
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  useEffect(() => { const t = setTimeout(() => setQd(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  // Server-side: GET /api/homework?page&limit=20&classId&q
  const paged = useServerPage(async (page) => {
    const { data } = await api.get("/api/homework", { params: { page, limit: 20, ...(cls ? { classId: cls } : {}), q: qd } });
    return { items: data.homework as HomeworkRow[], pagination: data.pagination, extra: { targets: data.targets as HomeworkRow["targets"], totals: data.totals as { homework: number; pending: number } } };
  }, [cls, qd]);
  useEffect(() => {
    window.addEventListener(HOMEWORK_CHANGED, paged.reload);
    return () => window.removeEventListener(HOMEWORK_CHANGED, paged.reload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rows = paged.items;
  const error = paged.error ? errMsg(paged.error, "Couldn't load assignments") : "";
  if (!rows) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const totals = paged.extra?.totals || { homework: 0, pending: 0 };
  const pending = totals.pending;
  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Assignments" }]} title="Assignments"
        sub={`${totals.homework} assignments · ${pending} submission${pending === 1 ? "" : "s"} to grade`}
        actions={<button onClick={() => openCreateHomework()} className={btn.primary}><Plus size={15} /> Create assignment</button>} />
      {error && <p className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Dropdown
          value={cls}
          onChange={setCls}
          label="Classroom or batch"
          className="min-w-[210px]"
          options={[
            { value: "", label: "All classrooms & batches" },
            ...[...(paged.extra?.targets || [])]
              .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
              .map((t) => ({ value: t._id, label: `${t.kind === "group" ? "Batch · " : ""}${t.name}` })),
          ]}
        />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search assignments…" className="rounded-lg border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust w-64" />
      </div>
      <HomeworkList rows={rows} />
      {paged.pager}
    </div>
  );
}
