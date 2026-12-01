"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowDownRight, Search, Download, ChevronUp, ChevronDown, Users, AlertTriangle, Moon, CircleDashed, CheckCircle2, UserPlus } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty, errMsg, btn } from "./classrooms";
import { pageList, usePageState } from "@/components/ui/Pager";
import AddStudentsModal from "./AddStudentsModal";

type Row = { email: string; name: string; classes: string[]; groups?: { _id: string; name: string }[]; avgScore: number | null; vivas: number; chats: number; lastActive: string | null; delta: number | null };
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

export default function StudentsTable({ title, sub, crumb, preset = {} }: {
  title: string; sub?: string; crumb: string;
  preset?: { status?: "needs" | Status; classId?: string };
}) {
  const pageState = usePageState();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [classes, setClasses] = useState<{ _id: string; name: string; students: number }[]>([]);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("all");
  const [status, setStatus] = useState<"all" | "needs" | Status>(preset.status || "all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "avgScore", dir: -1 });
  const [band, setBand] = useState<[number, number] | null>(null);
  const [adding, setAdding] = useState(false);
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState("");
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("band")?.match(/^(\d+)-(\d+)$/);
    if (m) setTimeout(() => setBand([Number(m[1]), Number(m[2])]), 0);
  }, []);

  useEffect(() => {
    api.get("/api/teacher/overview", { params: { full: "1" } })
      .then((r) => {
        setRows(r.data.students || []);
        setClasses(r.data.classrooms || []);
        if (preset.classId) {
          const c = (r.data.classrooms || []).find((x: { _id: string }) => x._id === preset.classId);
          if (c) setCls(c.name);
        }
      })
      .catch((e) => setError(errMsg(e, "Couldn't load students")));
  }, [preset.classId, tick]);

  const withStatus = useMemo(() => (rows || []).map((r) => ({ ...r, status: statusOf(r) })), [rows]);
  const inBand = (r: Row) => !band || (r.avgScore != null && r.avgScore >= band[0] && (band[1] >= 100 ? r.avgScore <= 100 : r.avgScore < band[1]));
  const inClass = withStatus.filter((r) => (cls === "all" || r.classes.includes(cls)) && inBand(r));
  const count = (s: "all" | "needs" | Status) =>
    s === "all" ? inClass.length : s === "needs" ? inClass.filter((r) => ["struggling", "inactive", "never_active"].includes(r.status)).length : inClass.filter((r) => r.status === s).length;

  const shown = inClass
    .filter((r) => status === "all" || (status === "needs" ? ["struggling", "inactive", "never_active"].includes(r.status) : r.status === status))
    .filter((r) => `${r.name} ${r.email}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const k = sort.key;
      const av = k === "lastActive" ? (a.lastActive ? new Date(a.lastActive).getTime() : null) : k === "name" ? (a.name || a.email).toLowerCase() : a[k];
      const bv = k === "lastActive" ? (b.lastActive ? new Date(b.lastActive).getTime() : null) : k === "name" ? (b.name || b.email).toLowerCase() : b[k];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av > bv ? 1 : av < bv ? -1 : 0) * sort.dir;
    });

  const ranked = [...withStatus].filter((r) => r.avgScore != null).sort((a, b) => b.avgScore! - a.avgScore!);
  const scored = inClass.filter((r) => r.avgScore != null);
  const classAvg = scored.length ? Math.round(scored.reduce((n, r) => n + r.avgScore!, 0) / scored.length) : null;

  const exportCsv = () => {
    const data = [["Name", "Email", "Classrooms", "Status", "Avg %", "Change", "Vivas", "Chats", "Last active"],
      ...shown.map((r) => [r.name, r.email, r.classes.join("; "), STATUS[r.status].label, r.avgScore ?? "", r.delta ?? "", r.vivas, r.chats, r.lastActive ? new Date(r.lastActive).toLocaleDateString() : "never"])];
    const csv = data.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `students${cls === "all" ? "" : "-" + cls}.csv`; a.click();
  };

  const Th = ({ k, children, className = "" }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={`font-medium px-4 py-3 ${className}`}>
      <button onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : k === "name" ? 1 : -1 }))} className="inline-flex items-center gap-1 hover:text-char cursor-pointer">
        {children}{sort.key === k && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </button>
    </th>
  );

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!rows) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const tiles: { key: "all" | "needs" | Status; label: string; icon: React.ReactNode }[] = [
    { key: "all", label: "All students", icon: <Users size={15} /> },
    { key: "on_track", label: "On track", icon: <CheckCircle2 size={15} /> },
    { key: "needs", label: "Needs help", icon: <AlertTriangle size={15} /> },
    { key: "inactive", label: "Inactive 14+ days", icon: <Moon size={15} /> },
    { key: "never_active", label: "Never active", icon: <CircleDashed size={15} /> },
  ];

  const paged = pageList(shown, pageState);
  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, ...(crumb !== "Students" ? [{ label: crumb }] : [])]}
        title={title}
        sub={sub || `${inClass.length} students${cls === "all" ? ` across ${classes.length} classrooms` : ` in ${cls}`}${classAvg != null ? ` · class average ${classAvg}%` : ""}`}
        actions={<>
          <Link href="/teacher/students/groups" className={btn.ghost}>Groups</Link>
          <button onClick={() => setAdding(true)} className={btn.primary}><UserPlus size={15} /> Add students</button>
        </>}
      />
      <AddStudentsModal open={adding} onClose={() => setAdding(false)} onDone={(m) => { setNote(m); setTick((t) => t + 1); }} />
      {note && <p className="rounded-lg border border-[#2f6f6a]/30 bg-[#2f6f6a]/5 text-[#2f6f6a] px-4 py-2.5 text-sm flex justify-between">{note}<button onClick={() => setNote("")} className="cursor-pointer">×</button></p>}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {tiles.map((t) => (
          <button key={t.key} onClick={() => setStatus(t.key)}
            className={`card p-4 text-left cursor-pointer transition-colors ${status === t.key ? "!border-rust ring-1 ring-rust/30" : "hover:border-char/20"}`}>
            <div className="flex items-center justify-between text-stone"><span className="text-xs font-medium">{t.label}</span><span className="text-rust">{t.icon}</span></div>
            <p className="font-label font-bold text-[26px] leading-none mt-2">{count(t.key)}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Classroom"
          className="rounded-lg border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer">
          <option value="all">All classrooms</option>
          {classes.map((c) => <option key={c._id} value={c.name}>{c.name} ({c.students})</option>)}
        </select>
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
        <section className="card overflow-x-auto">
          <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-stone text-left border-b border-line">
                <Th k="name">Student</Th>
                <th className="font-medium px-4 py-3 hidden lg:table-cell">Classes &amp; groups</th>
                <th className="font-medium px-4 py-3">Status</th>
                <Th k="avgScore">Avg score</Th>
                <Th k="delta" className="hidden md:table-cell">Trend</Th>
                <Th k="vivas" className="hidden md:table-cell">Vivas</Th>
                <Th k="chats" className="hidden md:table-cell">Chats</Th>
                <Th k="lastActive" className="hidden sm:table-cell">Last active</Th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((r) => {
                const st = STATUS[r.status];
                const rank = ranked.findIndex((x) => x.email === r.email);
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
                    <td className="px-4 py-3"><span className={`text-[11px] font-label rounded-full px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap ${st.cls}`}><st.icon size={11} />{st.label}</span></td>
                    <td className="px-4 py-3">
                      {r.avgScore == null ? <span className="text-stone">—</span> : (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${r.avgScore}%` }} /></div>
                          <span className={`font-label ${r.avgScore < 50 ? "text-rust" : ""}`}>{r.avgScore}%</span>
                          {rank >= 0 && <span className="text-[10px] text-stone">#{rank + 1}</span>}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell font-label text-xs">
                      {r.delta == null ? <span className="text-stone">—</span> : <span className={`inline-flex items-center ${r.delta < 0 ? "text-rust" : "text-[#2f6f6a]"}`}>{r.delta < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{Math.abs(r.delta)}</span>}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell font-label">{r.vivas}</td>
                    <td className="px-4 py-3 hidden md:table-cell font-label">{r.chats}</td>
                    <td className="px-4 py-3 hidden sm:table-cell text-xs text-stone">{ago(r.lastActive)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {paged.pager}
          </>
          {!shown.length && <p className="p-6 text-sm text-stone">No students match these filters.</p>}
        </section>
      )}
    </div>
  );
}
