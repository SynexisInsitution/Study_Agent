"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowDownRight, Search, Download, ChevronUp, ChevronDown, Users, AlertTriangle, Moon, CircleDashed, CheckCircle2, UserPlus, Info } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty, errMsg, btn } from "./classrooms";
import { LoadMore, appendPage, type PageMeta } from "@/components/ui/Pager";
import { useUrlState } from "./useUrlState";
import AddStudentsModal from "./AddStudentsModal";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import Dropdown from "@/components/ui/Dropdown";

type Row = { status?: Status; rank?: number | null; email: string; name: string; classes: string[]; groups?: { _id: string; name: string }[]; avgScore: number | null; vivas: number; chats: number; lastActive: string | null; delta: number | null; integrityFlags?: number };
type Status = "on_track" | "struggling" | "inactive" | "never_active" | "not_tested";
type SortKey = "name" | "avgScore" | "vivas" | "chats" | "lastActive" | "delta";

const STATUS: Record<Status, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  on_track: { label: "On track", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]", icon: CheckCircle2 },
  struggling: { label: "Struggling", cls: "bg-rust/12 text-rust", icon: AlertTriangle },
  inactive: { label: "Inactive", cls: "bg-[#d9a441]/20 text-[#8a6417]", icon: Moon },
  never_active: { label: "Never active", cls: "bg-line text-stone", icon: CircleDashed },
  not_tested: { label: "Not tested", cls: "bg-line text-stone", icon: CircleDashed },
};
const DAY = 864e5;
const statusOf = (r: Row): Status => {
  if (!r.lastActive) return "never_active";
  if (r.avgScore != null && r.avgScore < 50) return "struggling";
  if (Date.now() - new Date(r.lastActive).getTime() > 14 * DAY) return "inactive";
  if (r.avgScore == null) return "not_tested";
  return "on_track";
};
const ago = (d?: string | null) => {
  if (!d) return "never";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days}d ago`;
};

type SortState = { key: "name" | "avgScore" | "delta" | "vivas" | "chats" | "lastActive"; dir: 1 | -1 };

function SortHeader({ k, sort, onSort, children, className = "" }: {
  k: SortState["key"];
  sort: SortState;
  onSort: (k: SortState["key"]) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th className={`font-medium px-3 py-3 ${className}`}>
      <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-char cursor-pointer">
        {children}{sort.key === k && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </button>
    </th>
  );
}

export default function StudentsTable({ title, sub, crumb, preset = {} }: {
  title: string; sub?: string; crumb: string;
  preset?: { status?: "needs" | Status; classId?: string };
}) {
  const policy = useTeacherPolicy();
  const [rows, setRows] = useState<(Row & { status: Status })[] | null>(null);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [classAvg, setClassAvg] = useState<number | null>(null);
  const [qDebounced, setQDebounced] = useState("");
  const [classes, setClasses] = useState<{ _id: string; name: string; students: number }[]>([]);
  const [error, setError] = useState("");
  const [q, setQ] = useUrlState<string>("q", "");
  const [cls, setCls] = useUrlState<string>("cls", "all");
  const [status, setStatus] = useUrlState<"all" | "needs" | Status>("status", preset.status || "all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "avgScore", dir: -1 });
  const [band, setBand] = useState<[number, number] | null>(null);
  const [adding, setAdding] = useState(false);
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState("");
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("band")?.match(/^(\d+)-(\d+)$/);
    if (m) setTimeout(() => setBand([Number(m[1]), Number(m[2])]), 0);
  }, []);

  useEffect(() => { const t = setTimeout(() => setQDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  // Server-side: GET /api/teacher/students?page&limit&q&cls&status&band&sort&dir
  const params = { q: qDebounced, cls, status, sort: sort.key, dir: String(sort.dir), ...(band ? { band: `${band[0]}-${band[1]}` } : {}) };
  const paramKey = JSON.stringify(params);
  const [lastKey, setLastKey] = useState(paramKey);
  if (lastKey !== paramKey) { setLastKey(paramKey); setPage(1); }

  useEffect(() => {
    let off = false;
    api.get("/api/teacher/students", { params: { ...JSON.parse(paramKey), page, limit: 20 } })
      .then((r) => {
        if (off) return;
        setRows((prev) => appendPage(page, prev, r.data.students || []));
        setMeta(r.data.pagination || null);
        setCounts(r.data.counts || {});
        setClassAvg(r.data.classAvg ?? null);
        setClasses(r.data.classrooms || []);
      })
      .catch((e) => !off && setError(errMsg(e, "Couldn't load students")));
    return () => { off = true; };
  }, [paramKey, page, tick]);

  // preset class (by id) → select its name once classrooms arrive
  const [presetDone, setPresetDone] = useState(false);
  if (!presetDone && preset.classId && classes.length) {
    const c = classes.find((x) => x._id === preset.classId);
    setPresetDone(true);
    if (c) setCls(c.name);
  }

  const shown = rows || [];
  const count = (k: "all" | "needs" | Status) => counts[k] ?? 0;

  const exportCsv = async () => {
    // export every matching student, not just this page
    const { data: all } = await api.get("/api/teacher/students", { params: { ...JSON.parse(paramKey), all: "1" } });
    const list: (Row & { status: Status })[] = all.students || [];
    const data = [["Name", "Email", "Classrooms", "Status", "Avg %", "Change", "Vivas", "Chats", "Last active"],
      ...list.map((r) => [r.name, r.email, r.classes.join("; "), STATUS[r.status].label, r.avgScore ?? "", r.delta ?? "", r.vivas, r.chats, r.lastActive ? new Date(r.lastActive).toLocaleDateString() : "never"])];
    const csv = data.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `students${cls === "all" ? "" : "-" + cls}.csv`; a.click();
  };

  const toggleSort = (k: SortKey) =>
    setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : k === "name" ? 1 : -1 }));

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!rows) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const tiles: { key: "all" | "needs" | Status; label: string; tip: string; icon: React.ReactNode }[] = [
    { key: "all", label: "All students", tip: "All students across your classrooms", icon: <Users size={15} /> },
    { key: "on_track", label: "On track", tip: "Active within 14 days and avg score ≥ 50%", icon: <CheckCircle2 size={15} /> },
    { key: "struggling", label: "Struggling", tip: "Average viva score is below 50%", icon: <AlertTriangle size={15} /> },
    { key: "needs", label: "Needs help", tip: "Students who are struggling (<50%), inactive (14+ days), or never active", icon: <AlertTriangle size={15} /> },
    { key: "inactive", label: "Inactive 14+ days", tip: "No viva or chat activity in the last 14+ days", icon: <Moon size={15} /> },
    { key: "never_active", label: "Never active", tip: "Has not started any viva or AI chat yet", icon: <CircleDashed size={15} /> },
    { key: "not_tested", label: "Not tested", tip: "Active in chats, but no graded viva yet", icon: <CircleDashed size={15} /> },
  ];

  const statusReasons = (r: Row & { status: Status }) => {
    const list: { tag: string; detail: string }[] = [];
    if (r.status === "struggling") list.push({ tag: "Struggling", detail: `Avg score is ${r.avgScore}% (below 50%)` });
    else if (r.status === "never_active") list.push({ tag: "Never active", detail: "Never started a viva or AI chat" });
    else if (r.status === "inactive") list.push({ tag: "Inactive 14+ days", detail: "No activity in the last 14+ days" });
    else if (r.status === "not_tested") list.push({ tag: "Not tested", detail: "Active in chats, no graded viva yet" });
    else list.push({ tag: "On track", detail: `Active within 14 days · ${r.avgScore}% avg` });

    if (r.status === "struggling" || r.status === "inactive" || r.status === "never_active") {
      list.push({ tag: "Needs help", detail: "Flagged for teacher follow-up" });
    }
    if ((r.integrityFlags || 0) > 0) {
      list.push({ tag: `${r.integrityFlags} integrity flag${r.integrityFlags === 1 ? "" : "s"}`, detail: "Tab switches or fullscreen exits recorded" });
    }
    return list;
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, ...(crumb !== "Students" ? [{ label: crumb }] : [])]}
        title={title}
        sub={sub || `${counts.all ?? 0} students${cls === "all" ? ` across ${classes.length} classrooms` : ` in ${cls}`}${classAvg != null ? ` · class average ${classAvg}%` : ""}`}
        actions={<>
          {policy.independent && <Link href="/teacher/students/groups" className={btn.ghost}>Batches</Link>}
          {policy.independent && <button onClick={() => setAdding(true)} className={btn.primary}><UserPlus size={15} /> Add students</button>}
        </>}
      />
      <AddStudentsModal open={adding} onClose={() => setAdding(false)} onDone={(m) => { setNote(m); setTick((t) => t + 1); }} />
      {note && <p className="rounded-lg border border-[#2f6f6a]/30 bg-[#2f6f6a]/5 text-[#2f6f6a] px-4 py-2.5 text-sm flex justify-between">{note}<button onClick={() => setNote("")} className="cursor-pointer">×</button></p>}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {tiles.map((t) => (
          <div key={t.key} className="relative group">
            <button onClick={() => setStatus(t.key)}
              className={`w-full card p-4 text-left cursor-pointer transition-colors ${status === t.key ? "!border-rust ring-1 ring-rust/30" : "hover:border-char/20"}`}>
              <div className="flex items-center justify-between gap-1 text-stone">
                <span className="text-xs font-medium truncate inline-flex items-center gap-1">
                  {t.label}
                  <Info size={12} className="opacity-70 shrink-0" />
                </span>
                <span className="text-rust shrink-0">{t.icon}</span>
              </div>
              <p className="font-label font-bold text-[26px] leading-none mt-2">{count(t.key)}</p>
            </button>
            <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition pointer-events-none absolute left-0 top-full mt-1.5 z-30 w-56 rounded-lg border border-line popover-solid p-2.5 text-[11px] text-char shadow-lg">
              {t.tip}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Dropdown
          value={cls}
          onChange={setCls}
          label="Classroom"
          options={[
            { value: "all", label: "All classrooms" },
            ...classes.map((c) => ({ value: c.name, label: `${c.name} (${c.students})` })),
          ]}
        />
        <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-2 flex-1 min-w-[200px] max-w-sm focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email…" className="bg-transparent outline-none text-sm w-full" />
        </label>
        {band && (
          <button onClick={() => { setBand(null); window.history.replaceState(null, "", window.location.pathname); }}
            className="text-xs rounded-full bg-rust/10 text-rust px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer">
            Avg score {band[0]}–{band[1] >= 100 ? 100 : band[1] - 1}% <span aria-hidden>✕</span>
          </button>
        )}
        <span className="text-xs text-stone ml-auto">{shown.length} shown</span>
        <button onClick={exportCsv} disabled={!shown.length} className={btn.ghost}><Download size={14} /> CSV</button>
      </div>

      {!rows.length ? (
        <Empty title="No students yet">Create a classroom and add students to see them here.</Empty>
      ) : (
        <section className="card overflow-visible">
          <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-stone text-left border-b border-line">
                <SortHeader k="name" sort={sort} onSort={toggleSort}>Student</SortHeader>
                <th className="font-medium px-3 py-3 hidden lg:table-cell">Classes &amp; batches</th>
                <th className="font-medium px-3 py-3">Status</th>
                <SortHeader k="avgScore" sort={sort} onSort={toggleSort}>Avg score</SortHeader>
                <SortHeader k="delta" sort={sort} onSort={toggleSort} className="hidden xl:table-cell">Trend</SortHeader>
                <SortHeader k="vivas" sort={sort} onSort={toggleSort} className="hidden md:table-cell">Vivas</SortHeader>
                <SortHeader k="chats" sort={sort} onSort={toggleSort} className="hidden xl:table-cell">Chats</SortHeader>
                <SortHeader k="lastActive" sort={sort} onSort={toggleSort} className="hidden sm:table-cell">Last active</SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, idx) => {
                const st = STATUS[r.status];
                const rank = (r.rank ?? 0) - 1;
                return (
                  <tr key={r.email} className="border-t border-line first:border-t-0 hover:bg-paper/60">
                    <td className="px-4 py-3">
                      <Link href={`/teacher/students/${encodeURIComponent(r.email)}`} className="flex items-center gap-3 group">
                        <span className="w-8 h-8 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs shrink-0">{(r.name || r.email)[0]?.toUpperCase()}</span>
                        <span className="min-w-0">
                          <span className="block truncate group-hover:text-rust">{r.name || r.email}</span>
                          <span className="block text-[11px] text-stone truncate">{r.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {r.classes.map((c) => (
                          <button key={c} onClick={() => setCls(c)} className="text-[11px] rounded-full border border-line px-2 py-0.5 hover:border-rust hover:text-rust cursor-pointer">{c}</button>
                        ))}
                        {(r.groups || []).map((g) => (
                          <Link key={g._id} href={`/teacher/students/groups/${g._id}`} className="text-[11px] rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] px-2 py-0.5 hover:bg-[#6b5ca5]/20">{g.name}</Link>
                        ))}
                        {!r.classes.length && !r.groups?.length && <span className="text-[11px] text-stone">Shared doc only</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const reasons = statusReasons(r);
                        const extra = reasons.length - 1;
                        return (
                          <div className="relative inline-flex items-center gap-1.5 group">
                            <span className={`text-[11px] font-label rounded-full px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap ${st.cls}`}>
                              <st.icon size={11} />{st.label}
                            </span>
                            {extra > 0 && (
                              <span className="text-[10px] font-label px-1.5 py-0.5 rounded-full bg-paper border border-line text-stone whitespace-nowrap">
                                +{extra}
                              </span>
                            )}
                            <Info size={13} className="text-stone hover:text-char cursor-help shrink-0" />
                            <div className={`invisible opacity-0 group-hover:visible group-hover:opacity-100 transition pointer-events-none absolute left-0 ${idx < 2 ? "top-full mt-1.5" : "bottom-full mb-1.5"} z-50 w-64 rounded-lg border border-line popover-solid p-3 text-xs shadow-xl space-y-1.5`}>
                              {reasons.map((item, i) => (
                                <div key={i}>
                                  <p className="font-semibold text-char">{item.tag}</p>
                                  <p className="text-[11px] text-stone">{item.detail}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {r.avgScore == null ? <span className="text-stone">—</span> : (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${r.avgScore}%` }} /></div>
                          <span className={`font-label ${r.avgScore < 50 ? "text-rust" : ""}`}>{r.avgScore}%</span>
                          {rank >= 0 && <span className="text-[10px] text-stone">#{rank + 1}</span>}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 hidden xl:table-cell font-label text-xs">
                      {r.delta == null ? <span className="text-stone">—</span> : <span className={`inline-flex items-center ${r.delta < 0 ? "text-rust" : "text-[#2f6f6a]"}`}>{r.delta < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{Math.abs(r.delta)}</span>}
                    </td>
                    <td className="px-3 py-3 hidden md:table-cell font-label">{r.vivas}</td>
                    <td className="px-3 py-3 hidden xl:table-cell font-label">{r.chats}</td>
                    <td className="px-3 py-3 hidden sm:table-cell text-xs text-stone">{ago(r.lastActive)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {meta && <LoadMore page={meta.page} pages={meta.pages} total={meta.total} loading={page > meta.page} onMore={() => setPage(meta.page + 1)} />}
          </>
          {!shown.length && <p className="p-6 text-sm text-stone">No students match these filters.</p>}
        </section>
      )}
    </div>
  );
}
