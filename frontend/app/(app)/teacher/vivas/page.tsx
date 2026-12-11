"use client";
import { useUrlState } from "@/components/teacher/useUrlState";
import { openCreateAssignment } from "@/components/teacher/CreateAssignmentModal";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Download, BarChart3, CheckCheck, CalendarClock, AlertTriangle, ClipboardList, Eye, CheckCircle2, Plus, FileText } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { LoadMore, appendPage, type PageMeta } from "@/components/ui/Pager";
import { PageHeader, Empty, btn, errMsg } from "@/components/teacher/classrooms";
import Dropdown from "@/components/ui/Dropdown";

type Status = "overdue" | "due_week" | "review" | "completed" | "active";
type Row = {
  _id: string; title: string; fileId: string; doc: string; section: string; difficulty: string; count: number; answerTimeSec: number;
  createdAt: string; dueAt: string | null; reviewedAt: string | null; lastSubmissionAt: string | null;
  classes: string[]; target: number; completed: number; started: number; notStarted: number; avgScore: number | null; newSubmissions: number; status: Status;
};

const STATUS: Record<Status, { label: string; cls: string }> = {
  overdue: { label: "Overdue", cls: "bg-rust/12 text-rust" },
  due_week: { label: "Due this week", cls: "bg-[#d9a441]/20 text-[#8a6417]" },
  review: { label: "Awaiting review", cls: "bg-[#6b5ca5]/12 text-[#6b5ca5]" },
  completed: { label: "Completed", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]" },
  active: { label: "Active", cls: "bg-line text-stone" },
};
const TABS: { key: "all" | Status; label: string; icon: React.ReactNode }[] = [
  { key: "all", label: "All", icon: <ClipboardList size={15} /> },
  { key: "due_week", label: "Due this week", icon: <CalendarClock size={15} /> },
  { key: "review", label: "Awaiting review", icon: <Eye size={15} /> },
  { key: "overdue", label: "Overdue", icon: <AlertTriangle size={15} /> },
  { key: "completed", label: "Completed", icon: <CheckCircle2 size={15} /> },
];
const dueText = (d: string | null) => {
  if (!d) return null;
  const days = Math.ceil((new Date(d).getTime() - Date.now()) / 864e5);
  return days < 0 ? `${-days}d overdue` : days === 0 ? "due today" : days === 1 ? "due tomorrow" : `in ${days}d`;
};
const toInput = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export default function VivasPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [classes, setClasses] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<"all" | Status>("status", "all");
  const [cls, setCls] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [moreFor, setMoreFor] = useState(""); // row whose "+N classrooms" list is open
  useEffect(() => {
    if (!moreFor) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest?.("[aria-expanded]") && !(e.target as HTMLElement).closest?.(".card.p-2")) setMoreFor(""); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [moreFor]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [qd, setQd] = useState("");
  useEffect(() => { const t = setTimeout(() => setQd(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const fKey = JSON.stringify({ cls, tab, qd });
  const [lastF, setLastF] = useState(fKey);
  if (lastF !== fKey) { setLastF(fKey); setPage(1); }

  // Server-side: GET /api/teacher/assignments?page&limit=20&cls&status&q
  const load = useCallback(() => {
    api.get("/api/teacher/assignments", { params: { page, limit: 20, cls, status: tab, q: qd } }).then((r) => { setRows((prev) => appendPage(page, prev, r.data.assignments)); setClasses(r.data.classrooms); setMeta(r.data.pagination || null); setCounts(r.data.counts || {}); }).catch((e) => setError(errMsg(e, "Couldn't load assignments")));
  }, [page, cls, tab, qd]);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as Status | null;
    if (t && STATUS[t]) setTimeout(() => setTab(t), 0);
    load();
  }, [load]);

  const patch = async (id: string, body: Record<string, unknown>) => {
    setBusy(id);
    try { await api.patch(`/api/evaluation/assignments/${id}`, body); load(); }
    catch (e) { setError(errMsg(e, "Couldn't update")); }
    finally { setBusy(null); }
  };

  if (error && !rows) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!rows) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const shown = rows;
  const count = (k: "all" | Status) => counts[k] ?? 0;

  const exportCsv = async () => {
    // CSV = every matching viva, not just this page
    const { data: all } = await api.get("/api/teacher/assignments", { params: { cls, status: tab, q: qd } });
    const list: Row[] = (all.assignments || []).filter((r: Row) => (cls === "all" || r.classes.includes(cls)) && (tab === "all" || r.status === tab) && `${r.title} ${r.doc} ${r.section}`.toLowerCase().includes(qd.toLowerCase()));
    const data = [["Assignment", "Doc", "Section", "Classes", "Status", "Due", "Students", "Completed", "In progress", "Not started", "Avg %"],
      ...list.map((r) => [r.title, r.doc, r.section, r.classes.join("; "), STATUS[r.status].label, r.dueAt ? new Date(r.dueAt).toLocaleDateString() : "", r.target, r.completed, r.started, r.notStarted, r.avgScore ?? ""])];
    const csv = data.map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "vivas.csv"; a.click();
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Vivas" }]}
        title="Vivas"
        sub={`${rows.length} vivas · ${rows.reduce((n, r) => n + r.completed, 0)} submissions`}
        actions={<button onClick={() => openCreateAssignment()} className={btn.primary}><Plus size={15} /> New viva</button>}
      />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`card p-4 text-left cursor-pointer transition-colors ${tab === t.key ? "!border-rust ring-1 ring-rust/30" : "hover:border-char/20"}`}>
            <div className="flex items-center justify-between text-stone"><span className="text-xs font-medium">{t.label}</span><span className="text-rust">{t.icon}</span></div>
            <p className="font-label font-bold text-[26px] leading-none mt-2">{count(t.key)}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Dropdown
          value={cls}
          onChange={setCls}
          label="Classroom"
          className="min-w-[180px]"
          options={[
            { value: "all", label: "All classrooms" },
            ...classes.map((c) => ({ value: c, label: c })),
          ]}
        />
        <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-2 flex-1 min-w-[200px] max-w-sm focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search assignment, doc or section…" className="bg-transparent outline-none text-sm w-full" />
        </label>
        <span className="text-xs text-stone ml-auto">{meta?.total ?? shown.length} shown</span>
        <button onClick={exportCsv} disabled={!shown.length} className={btn.ghost}><Download size={14} /> CSV</button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}

      {!rows.length ? (
        <Empty title="No vivas yet">Use <b>New viva</b> to give a class a spoken test on a doc&apos;s topic.
          <div className="mt-5"><Link href="/teacher/docs" className={btn.primary}><FileText size={15} /> Go to docs</Link></div>
        </Empty>
      ) : (
        <section className="card overflow-x-auto">
          <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-stone text-left border-b border-line">
                {["Assignment", "Classes", "Due", "Progress", "Avg", "Status", ""].map((h, i) => <th key={i} className="font-medium px-4 py-3 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const pc = (n: number) => (r.target ? (n / r.target) * 100 : 0);
                return (
                  <tr key={r._id} className="border-t border-line first:border-t-0 hover:bg-paper/50 align-top">
                    <td className="px-4 py-3 min-w-[240px]">
                      <Link href={`/teacher/vivas/results/${r._id}`} className="font-medium hover:text-rust hover:underline underline-offset-4">{r.title}</Link>
                      <p className="text-[11px] text-stone mt-0.5 truncate max-w-[320px]">{r.doc} · {r.section}</p>
                      <p className="text-[11px] text-stone">{r.count} questions · {r.difficulty} · {Math.round(r.answerTimeSec / 6) / 10} min/answer · set {new Date(r.createdAt).toLocaleDateString()}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 max-w-[220px]">
                        {r.classes.length ? [
                          // first classroom + "+N" (hover shows the rest)
                          <button key={r.classes[0]} onClick={() => setCls(r.classes[0])} title={r.classes[0]} className="text-[11px] rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2 py-0.5 cursor-pointer whitespace-nowrap max-w-[150px] truncate">{r.classes[0]}</button>,
                          r.classes.length > 1 && (
                            <span key="more" className="relative">
                              <button type="button" onClick={() => setMoreFor(moreFor === r._id ? "" : r._id)} aria-expanded={moreFor === r._id}
                                className="text-[11px] rounded-full bg-line text-stone px-1.5 py-0.5 font-label cursor-pointer hover:bg-char hover:text-paper-2">+{r.classes.length - 1}</button>
                              {moreFor === r._id && (
                                <div className="absolute left-0 top-full mt-1 z-50 w-56 card popover-solid p-2 shadow-[0_18px_40px_rgba(28,26,23,0.18)]">
                                  <p className="font-label text-[10px] uppercase tracking-wider text-stone px-1.5 mb-1">All {r.classes.length} classrooms</p>
                                  {r.classes.map((c) => (
                                    <button key={c} type="button" onClick={() => { setCls(c); setMoreFor(""); }} title="Show only this classroom"
                                      className="block w-full text-left truncate text-xs rounded px-1.5 py-1 hover:bg-paper hover:text-rust cursor-pointer">{c}</button>
                                  ))}
                                </div>
                              )}
                            </span>
                          ),
                        ] : <span className="text-[11px] text-stone">Individual students</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <input type="date" value={toInput(r.dueAt)} disabled={busy === r._id} onChange={(e) => patch(r._id, { dueAt: e.target.value || null })}
                        className="rounded-md border border-line bg-paper-2 px-2 py-1 text-xs outline-none focus:border-rust" />
                      {r.dueAt && <p className={`text-[11px] mt-1 ${r.status === "overdue" ? "text-rust" : "text-stone"}`}>{dueText(r.dueAt)}</p>}
                    </td>
                    <td className="px-4 py-3 min-w-[180px]">
                      <div className="h-2 rounded-full bg-line overflow-hidden flex" title={`${r.completed} completed · ${r.started} in progress · ${r.notStarted} not started`}>
                        <div className="bg-[#2f6f6a]" style={{ width: `${pc(r.completed)}%` }} />
                        <div className="bg-[#d9a441]" style={{ width: `${pc(r.started)}%` }} />
                      </div>
                      <p className="text-[11px] text-stone mt-1"><b className="text-char">{r.completed}</b>/{r.target} done{r.started ? ` · ${r.started} in progress` : ""}</p>
                    </td>
                    <td className={`px-4 py-3 font-label whitespace-nowrap ${r.avgScore != null && r.avgScore < 50 ? "text-rust" : ""}`}>{r.avgScore == null ? "—" : `${r.avgScore}%`}</td>
                    <td className="px-4 py-3">
                      <span className={`text-[11px] font-label rounded-full px-2 py-0.5 whitespace-nowrap ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                      {r.newSubmissions > 0 && <p className="text-[11px] text-[#6b5ca5] mt-1">{r.newSubmissions} new</p>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="inline-flex gap-1.5">
                        {r.newSubmissions > 0 && (
                          <button onClick={() => patch(r._id, { reviewed: true })} disabled={busy === r._id} title="Mark submissions as reviewed"
                            className="font-label text-xs rounded-lg border border-line bg-paper-2 px-2.5 py-1.5 inline-flex items-center gap-1 hover:border-[#2f6f6a] hover:text-[#2f6f6a] cursor-pointer"><CheckCheck size={13} /> Reviewed</button>
                        )}
                        <Link href={`/teacher/vivas/results/${r._id}`} className="font-label text-xs rounded-lg bg-rust text-white px-2.5 py-1.5 inline-flex items-center gap-1 hover:bg-rust-dark"><BarChart3 size={13} /> Results</Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {meta && <LoadMore page={meta.page} pages={meta.pages} total={meta.total} loading={page > meta.page} onMore={() => setPage(meta.page + 1)} />}
          </>
          {!shown.length && <p className="p-6 text-sm text-stone">No vivas match these filters.</p>}
        </section>
      )}
    </div>
  );
}
