"use client";

// Classroom analytics views (Overview, Assignments, Usage) fed by
// GET /api/teacher/classrooms/:id/overview.

import { useState } from "react";
import Link from "next/link";
import { Undo2, Users, TrendingUp, Mic, MessageSquare, Target, CheckCircle2, AlertTriangle, Trophy, FileText, Activity, Printer, Download, Search, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { LineChart, BarChart, Donut } from "./charts";
import { Empty } from "./classrooms";
import { PromoteModal, DemoteModal, type Pipeline, type PromoteStudent } from "./ClassPipeline";
import { ROUNDS_ENABLED } from "@/lib/features";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

export type ClassStudent = {
  email: string; name: string; picture: string | null; joined: boolean; avgScore: number | null; vivas: number; chats: number;
  lastActive: string | null; delta: number | null; status: "on_track" | "struggling" | "inactive" | "never_active" | "not_tested";
  coverage: number; openTopics: number; testedTopics: number; keyPoints: number | null; integrityFlags: number; rank?: number;
};
export type ClassOverview = {
  kpis: { students: number; joined: number; avgScore: number | null; active7: number; triedViva: number; vivas: number; chats: number; questionsAsked: number; coverage: number | null; docs: number; assignments: number; keyPoints: number | null };
  students: ClassStudent[];
  topics: { topic: string; score: number; answers: number; students: number }[];
  heatmap: { topics: string[]; rows: { email: string; name: string; cells: (number | null)[] }[] };
  heatmapByViva?: Record<string, { topics: string[]; rows: { email: string; name: string; cells: (number | null)[] }[] }>;
  docs: { _id: string; fileName: string; students: number; topics: number; testedTopics: number; coverage: number; avgScore: number | null; vivas: number; chats: number }[];
  assignments: { _id: string; title: string; doc: string; section: string; difficulty: string; assignedAt: string; target: number; completed: number; avgScore: number | null; pending: { email: string; name: string }[]; wholeClass?: boolean; groups?: { _id: string; name: string }[] }[];
  trend: (number | null)[]; weeks: number;
  daily: { date: string; vivas: number; chats: number }[];
  distribution: { band: string; count: number }[];
  statusCount: Record<string, number>;
  results?: {
    vivas: { _id: string; title: string; topics: string[]; rows: { email: string; name: string; sessionId: string | null; score: number | null; maxScore: number; pct: number | null; topicScores: Record<string, number | null> }[] }[];
    homework: { _id: string; title: string; maxMarks: number }[];
    overall: { email: string; name: string; vivaScores: Record<string, { pct: number | null; score: number | null; maxScore: number; sessionId: string | null } | null>; hwScores: Record<string, { pct: number | null; marks: number | null; maxMarks: number } | null>; overallPct: number | null }[];
  };
};

export const STATUS: Record<ClassStudent["status"], { label: string; cls: string }> = {
  on_track: { label: "On track", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]" },
  struggling: { label: "Struggling", cls: "bg-rust/12 text-rust" },
  inactive: { label: "Inactive", cls: "bg-[#d9a441]/20 text-[#8a6417]" },
  never_active: { label: "Never active", cls: "bg-line text-stone" },
  not_tested: { label: "Not tested", cls: "bg-line text-stone" },
};

export const sHref = (e: string) => `/teacher/students/${encodeURIComponent(e)}`;
export const ago = (d?: string | null) => {
  if (!d) return "never";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 864e5);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days}d ago`;
};
const heat = (v: number | null) =>
  v == null ? { background: "var(--color-paper)", color: "var(--color-stone)" }
  : { background: `color-mix(in srgb, var(--color-rust) ${Math.round(85 - v * 0.75)}%, var(--color-paper-2))`, color: v < 55 ? "#fff" : "var(--color-char)" };

function Panel({ title, icon, action, children, className = "" }: { title: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <SpotlightCard variant="surface" className={`flex flex-col min-w-0 ${className}`}>
      <header className="h-12 px-5 flex items-center justify-between border-b border-line/60">
        <h3 className="font-semibold text-[14px] tracking-tight flex items-center gap-2"><span className="text-rust">{icon}</span>{title}</h3>
        {action}
      </header>
      <div className="p-5 flex-1">{children}</div>
    </SpotlightCard>
  );
}

function Kpi({ label, value, sub, icon, href }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; href: string }) {
  return (
    <Link href={href} className="block group min-w-0 cursor-pointer">
      <SpotlightCard variant="surface" className="p-4 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
        <div className="flex items-center justify-between text-stone">
          <span className="text-xs font-medium truncate group-hover:text-rust transition-colors">
            {label} <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
          </span>
          <span className="w-8 h-8 rounded-xl border border-line bg-paper text-rust flex items-center justify-center shrink-0">{icon}</span>
        </div>
        <p className="font-semibold text-[26px] leading-none tracking-tight tabular-nums text-char mt-2.5">{value}</p>
        {sub && <p className="text-[11px] text-stone mt-1.5 truncate">{sub}</p>}
      </SpotlightCard>
    </Link>
  );
}

export function Avatar({ s, size = 32 }: { s: { name: string; email: string; picture?: string | null }; size?: number }) {
  return s.picture ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" decoding="async" src={s.picture} alt="" referrerPolicy="no-referrer" className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />
  ) : (
    <span className="rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs shrink-0" style={{ width: size, height: size }}>
      {(s.name || s.email)[0]?.toUpperCase()}
    </span>
  );
}

export function ClassOverviewTab({ d }: { d: ClassOverview }) {
  const [vivaId, setVivaId] = useState(() => d.assignments[0]?._id || "");
  const k = d.kpis;
  const currentVivaId = d.assignments.some((a) => a._id === vivaId) ? vivaId : (d.assignments[0]?._id || "");
  const activeHeatmap = (currentVivaId && d.heatmapByViva?.[currentVivaId]) ? d.heatmapByViva[currentVivaId] : d.heatmap;
  const needs = d.students.filter((s) => s.status === "struggling" || s.status === "inactive" || s.status === "never_active");
  const top = d.students.filter((s) => s.rank).sort((a, b) => (a.rank! - b.rank!)).slice(0, 5);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi href="?tab=Results" label="Class average" value={k.avgScore == null ? "—" : `${k.avgScore}%`} sub={`${k.triedViva} of ${k.students} tested`} icon={<TrendingUp size={15} />} />
        <Kpi href="?tab=Students" label="Students" value={k.students} sub={`${k.joined} signed up · ${k.active7} active this week`} icon={<Users size={15} />} />
        <Kpi href="?tab=Results" label="Syllabus coverage" value={k.coverage == null ? "—" : `${k.coverage}%`} sub="avg of open topics tested" icon={<Target size={15} />} />
        <Kpi href="?tab=Results" label="Key points covered" value={k.keyPoints == null ? "—" : `${k.keyPoints}%`} sub="in viva answers" icon={<CheckCircle2 size={15} />} />
        <Kpi href="?tab=Results" label="Vivas" value={k.vivas} sub={`${k.assignments} assignments`} icon={<Mic size={15} />} />
        <Kpi href="?tab=Usage" label="AI chats" value={k.chats} sub={`${k.questionsAsked} questions asked`} icon={<MessageSquare size={15} />} />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <Panel title="Class learning curve" icon={<TrendingUp size={15} />} action={<span className="text-xs text-stone">weekly avg · {d.weeks} weeks</span>}>
          <LineChart labels={Array.from({ length: d.weeks }, (_, i) => (i === d.weeks - 1 ? "This wk" : `W-${d.weeks - 1 - i}`))} series={[{ name: "Class average", values: d.trend }]} height={200} />
        </Panel>
        <Panel title="Student status" icon={<Activity size={15} />}>
          <Donut center={k.students} sub="students" size={140} parts={(Object.keys(STATUS) as ClassStudent["status"][]).map((s, i) => ({
            label: STATUS[s].label, value: d.statusCount[s] || 0, color: ["#0f766e", "#4f46e5", "#71717a", "#a1a1aa", "#52525b"][i],
            // hover a legend row → list of students in that status
            detail: (() => {
              const list = d.students.filter((x) => x.status === s);
              return (
                <>
                  <p className="font-label text-[10px] uppercase tracking-wider text-stone mb-1.5">{STATUS[s].label} · {list.length}</p>
                  {list.length ? (
                    <ul className="space-y-0.5">
                      {list.map((x) => (
                        <li key={x.email}>
                          <Link href={sHref(x.email)} className="block truncate rounded px-1.5 py-1 -mx-1.5 hover:bg-paper hover:text-rust" title={x.email}>
                            {x.name || x.email}
                            {x.name && <span className="block text-[11px] text-stone truncate">{x.email}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-stone">No students here.</p>}
                </>
              );
            })(),
          }))} />
        </Panel>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <Panel
          title="Students × topics"
          icon={<Target size={15} />}
          action={
            <div className="flex items-center gap-2">
              {d.assignments.length > 0 && (
                <select
                  value={currentVivaId}
                  onChange={(e) => setVivaId(e.target.value)}
                  className="border border-line bg-paper-2 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-rust max-w-[180px] cursor-pointer"
                >
                  {d.assignments.map((a) => (
                    <option key={a._id} value={a._id}>{a.title.replace(/^viva:\s*/i, "")}</option>
                  ))}
                </select>
              )}
              <span className="text-xs text-stone hidden sm:inline">avg score (%)</span>
            </div>
          }
        >
          {activeHeatmap.topics.length ? (
            <div className="overflow-x-auto pb-2">
              <table className="border-separate border-spacing-1 text-xs min-w-max w-full">
                <thead>
                  <tr>
                    <th />
                    {activeHeatmap.topics.map((t) => <th key={t} className="font-normal text-stone text-left align-bottom px-1.5 min-w-[96px] max-w-[120px]"><span className="line-clamp-2" title={t}>{t}</span></th>)}
                  </tr>
                </thead>
                <tbody>
                  {activeHeatmap.rows.map((r) => (
                    <tr key={r.email}>
                      <td className="pr-2 whitespace-nowrap"><Link href={sHref(r.email)} className="hover:text-rust">{r.name}</Link></td>
                      {r.cells.map((v, i) => <td key={i} className="h-8 min-w-[54px] px-1.5 rounded-md text-center font-label font-semibold" style={heat(v)} title={`${r.name} · ${activeHeatmap.topics[i]}: ${v != null ? `${v}%` : "not tested"}`}>{v != null ? `${v}%` : "·"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-stone">Fills in once students complete {vivaId ? "this viva" : "vivas"}.</p>}
        </Panel>
        <Panel title="Weakest topics" icon={<AlertTriangle size={15} />}>
          {d.topics.length ? (
            <ul className="space-y-2.5">
              {d.topics.slice(0, 8).map((t) => (
                <li key={t.topic} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="truncate">{t.topic}</span><span className={`font-label ${t.score < 50 ? "text-rust" : ""}`}>{t.score}%</span></div>
                  <div className="h-1.5 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-rust" style={{ width: `${t.score}%` }} /></div>
                  <p className="text-[11px] text-stone mt-0.5">{t.students} students · {t.answers} answers</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-stone">No topic data yet.</p>}
        </Panel>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title="Needs attention" icon={<AlertTriangle size={15} />} action={<span className="text-xs text-stone">{needs.length}</span>}>
          {needs.length ? (
            <ul className="space-y-1">
              {needs.map((s) => (
                <li key={s.email}><Link href={sHref(s.email)} className="flex items-center gap-3 p-2 -mx-2 rounded-lg hover:bg-paper">
                  <Avatar s={s} /><span className="flex-1 min-w-0 truncate text-sm">{s.name || s.email}</span>
                  <span className={`text-[11px] font-label px-2 py-0.5 rounded-full ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="text-sm text-stone">Everyone is on track.</p>}
        </Panel>
        <Panel title="Leaderboard" icon={<Trophy size={15} />}>
          {top.length ? (
            <ol className="space-y-1">
              {top.map((s) => (
                <li key={s.email}><Link href={sHref(s.email)} className="flex items-center gap-3 p-2 -mx-2 rounded-lg hover:bg-paper">
                  <span className="font-label text-xs text-stone w-5">#{s.rank}</span><Avatar s={s} />
                  <span className="flex-1 min-w-0 truncate text-sm">{s.name || s.email}</span><span className="font-label text-sm">{s.avgScore}%</span>
                </Link></li>
              ))}
            </ol>
          ) : <p className="text-sm text-stone">Ranks appear after vivas.</p>}
        </Panel>
        <Panel title="Docs in this class" icon={<FileText size={15} />}>
          {d.docs.length ? (
            <ul className="space-y-3">
              {d.docs.map((doc) => (
                <li key={doc._id} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="truncate">{doc.fileName}</span><span className="font-label text-stone">{doc.coverage}%</span></div>
                  <div className="h-1.5 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-[#2f6f6a]" style={{ width: `${doc.coverage}%` }} /></div>
                  <p className="text-[11px] text-stone mt-0.5">{doc.testedTopics}/{doc.topics} topics tested · {doc.students} students · avg {doc.avgScore ?? "—"}%</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-stone">No docs shared yet.</p>}
        </Panel>
      </div>
    </div>
  );
}

/** Classroom Results tab: single-viva topic breakdown + overall across all vivas & written assignments + print/CSV. */
// ── Results sorting / shortlisting ─────────────────────────────────────────
type SortDir = "asc" | "desc";
type SortState = { key: string; dir: SortDir };
type Shortlist = "all" | "top5" | "top10" | "80" | "70" | "custom";

/** Sort rows by a numeric (or name) value. Missing scores always go last. */
function sortRows<T>(rows: T[], sort: SortState, valueOf: (r: T, key: string) => number | string | null | undefined): T[] {
  return [...rows].sort((a, b) => {
    const va = valueOf(a, sort.key), vb = valueOf(b, sort.key);
    const na = va == null || va === "", nb = vb == null || vb === "";
    if (na && nb) return 0;
    if (na) return 1;
    if (nb) return -1;
    const cmp = typeof va === "string" ? va.localeCompare(String(vb)) : (va as number) - (vb as number);
    return sort.dir === "asc" ? cmp : -cmp;
  });
}

/** Keep only the interview shortlist; `rank` is the row's 1-based position by score. */
function applyShortlist<T>(rows: T[], list: Shortlist, scoreOf: (r: T) => number | null | undefined): T[] {
  if (list === "all" || list === "custom") return rows; // custom is applied by the caller (needs ranks)
  const scored = [...rows].filter((r) => scoreOf(r) != null).sort((a, b) => (scoreOf(b) as number) - (scoreOf(a) as number));
  if (list === "top5" || list === "top10") {
    const keep = new Set(scored.slice(0, list === "top5" ? 5 : 10));
    return rows.filter((r) => keep.has(r));
  }
  const min = Number(list);
  return rows.filter((r) => (scoreOf(r) ?? -1) >= min);
}

/** Clickable column header with a sort arrow. */
function SortTh({ label, k, sort, setSort, align = "center", title }: {
  label: React.ReactNode; k: string; sort: SortState; setSort: (s: SortState) => void; align?: "left" | "center" | "right"; title?: string;
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <th className={`font-normal px-4 py-3 max-w-[160px] ${align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center"}`} title={title} aria-sort={active ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}>
      <button type="button"
        onClick={() => setSort({ key: k, dir: active && sort.dir === "desc" ? "asc" : k === "name" && !active ? "asc" : "desc" })}
        className={`inline-flex items-center gap-1 uppercase tracking-[0.06em] cursor-pointer hover:text-rust max-w-full ${active ? "text-rust" : ""}`}>
        <span className="truncate">{label}</span>
        <Icon size={11} className={`shrink-0 ${active ? "" : "opacity-40"}`} />
      </button>
    </th>
  );
}

const rankBadge = (i: number) =>
  i === 0 ? "bg-[#d9a441]/20 text-[#8a6417]" : i === 1 ? "bg-stone/15 text-ink" : i === 2 ? "bg-rust/12 text-rust" : "text-stone";

export function ClassResultsTab({ d, className = "", classId, pipeline = null, onPromoted }: {
  d: ClassOverview; className?: string;
  /** set to enable round pipelines (promote + reached) */
  classId?: string; pipeline?: Pipeline | null; onPromoted?: (newClassId: string) => void;
}) {
  const res = d.results;
  const [mode, setMode] = useState<"overall" | "viva">(res?.vivas.length ? "overall" : "viva");
  const [vivaId, setVivaId] = useState(() => res?.vivas[0]?._id || "");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "overall", dir: "desc" }); // best first
  const [shortlist, setShortlist] = useState<Shortlist>("all");
  const [custom, setCustom] = useState({ rankFrom: "1", rankTo: "10", minScore: "" });
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set()); // rows the teacher un-ticked
  const [reachedMin, setReachedMin] = useState(0); // 0 = everyone; N = reached round N or later
  const [promoting, setPromoting] = useState(false);
  const [demoting, setDemoting] = useState(false);

  if (!res) return <Empty title="No results yet">Results will appear here once assignments or vivas exist in this class.</Empty>;

  const activeViva = res.vivas.find((v) => v._id === vivaId) || res.vivas[0] || null;
  const term = q.trim().toLowerCase();

  type OverallRow = (typeof res.overall)[number];
  type VivaRow = NonNullable<typeof activeViva>["rows"][number];
  const matches = (r: { name: string; email: string }) => !term || `${r.name} ${r.email}`.toLowerCase().includes(term);

  const overallValue = (r: OverallRow, key: string) => {
    if (key === "name") return (r.name || r.email).toLowerCase();
    if (key === "overall") return r.overallPct;
    if (key.startsWith("viva:")) return r.vivaScores[key.slice(5)]?.pct;
    if (key.startsWith("hw:")) return r.hwScores[key.slice(3)]?.pct;
    return null;
  };
  const vivaValue = (r: VivaRow, key: string) => {
    if (key === "name") return (r.name || r.email).toLowerCase();
    if (key === "overall") return r.pct;
    if (key.startsWith("topic:")) return r.topicScores[key.slice(6)];
    return null;
  };

  // rank = position by overall score (independent of the column currently sorted)
  const rankOf = <T,>(rows: T[], scoreOf: (r: T) => number | null | undefined) => {
    const order = [...rows].filter((r) => scoreOf(r) != null).sort((a, b) => (scoreOf(b) as number) - (scoreOf(a) as number));
    return new Map(order.map((r, i) => [r, i]));
  };
  const overallRank = rankOf(res.overall, (r) => r.overallPct);
  const vivaRank = rankOf(activeViva?.rows || [], (r) => r.pct);

  // Custom shortlist: rank range (1-based, by overall) and/or minimum score
  const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const cFrom = num(custom.rankFrom), cTo = num(custom.rankTo), cMin = num(custom.minScore);
  const inCustom = <T,>(r: T, ranks: Map<T, number>, scoreOf: (r: T) => number | null | undefined) => {
    if (shortlist !== "custom") return true;
    const rk = ranks.has(r) ? ranks.get(r)! + 1 : null;
    if ((cFrom != null || cTo != null) && rk == null) return false;
    if (cFrom != null && rk! < cFrom) return false;
    if (cTo != null && rk! > cTo) return false;
    if (cMin != null && (scoreOf(r) ?? -1) < cMin) return false;
    return true;
  };
  // Pipeline: only students who reached round N (or later)
  const reached = pipeline?.reached || {};
  const inReached = (email: string) => !reachedMin || (reached[email]?.round ?? 1) >= reachedMin;

  const overallRows = sortRows(
    applyShortlist(res.overall.filter((r) => matches(r) && inReached(r.email) && inCustom(r, overallRank, (x) => x.overallPct)), shortlist, (r) => r.overallPct),
    sort, overallValue);
  const vivaRows = sortRows(
    applyShortlist((activeViva?.rows || []).filter((r) => matches(r) && inReached(r.email) && inCustom(r, vivaRank, (x) => x.pct)), shortlist, (r) => r.pct),
    sort, vivaValue);

  // Selected for promotion = visible rows the teacher hasn't un-ticked
  const visible = mode === "viva" && activeViva
    ? vivaRows.map((r) => ({ email: r.email, name: r.name, rank: vivaRank.has(r) ? vivaRank.get(r)! + 1 : null, overallPct: r.pct ?? null }))
    : overallRows.map((r) => ({ email: r.email, name: r.name, rank: overallRank.has(r) ? overallRank.get(r)! + 1 : null, overallPct: r.overallPct ?? null }));
  const picked: PromoteStudent[] = visible.filter((r) => !unchecked.has(r.email));
  const toggle = (email: string) => setUnchecked((prev) => { const n = new Set(prev); if (n.has(email)) n.delete(email); else n.add(email); return n; });
  const allTicked = visible.length > 0 && visible.every((r) => !unchecked.has(r.email));
  const toggleAll = () => setUnchecked(allTicked ? new Set(visible.map((r) => r.email)) : new Set());
  const canPromote = ROUNDS_ENABLED && !!classId;
  const canDemote = ROUNDS_ENABLED && !!classId && (pipeline?.round || 1) > 1;

  const maxRound = Math.max(1, ...(pipeline?.rounds || []).map((r) => r.round));
  const reachedChip = (email: string) => {
    const x = reached[email];
    if (!x || x.round <= (pipeline?.round || 1)) {
      return x?.withdrawn?.length ? <span className="font-label text-[11px] text-stone">withdrawn</span> : <span className="text-stone text-xs">—</span>;
    }
    return <span className="font-label text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#2f6f6a]/12 text-[#2f6f6a]" title={x.className || ""}>→ R{x.round}</span>;
  };
  const showReached = !!pipeline && maxRound > (pipeline.round || 1);

  const downloadCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    let header: string[] = [];
    let body: unknown[][] = [];
    if (mode === "viva" && activeViva) {
      header = ["Rank", "Student", "Email", ...activeViva.topics.map((t) => `${t} (%)`), "Total Score", "Max Score", "Overall (%)"];
      body = vivaRows
        .map((r) => [vivaRank.has(r) ? vivaRank.get(r)! + 1 : "", r.name, r.email, ...activeViva.topics.map((t) => r.topicScores[t] ?? ""), r.score ?? "", r.maxScore, r.pct ?? ""]);
    } else {
      header = ["Rank", "Student", "Email", ...res.vivas.map((v) => `${v.title} (%)`), ...res.homework.map((h) => `${h.title} (%)`), "Overall (%)", ...(showReached ? ["Reached Round"] : [])];
      body = overallRows
        .map((r) => [
          overallRank.has(r) ? overallRank.get(r)! + 1 : "",
          r.name,
          r.email,
          ...res.vivas.map((v) => r.vivaScores[v._id]?.pct ?? ""),
          ...res.homework.map((h) => r.hwScores[h._id]?.pct ?? ""),
          r.overallPct ?? "",
          ...(showReached ? [reached[r.email]?.round ?? 1] : []),
        ]);
    }
    const csv = [header.map(esc).join(","), ...body.map((row) => row.map(esc).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(className || "classroom").replace(/\s+/g, "_")}_${mode === "viva" && activeViva ? activeViva.title : "overall_results"}${shortlist !== "all" ? `_shortlist_${shortlist}` : ""}.csv`;
    a.click();
  };


  return (
    <div className="space-y-4">
      {/* Toolbar: row 1 = view + search + export; row 2 = shortlist filters + promote/demote */}
      <div className="card print:hidden divide-y divide-line">
        <div className="p-3 flex flex-wrap items-center gap-2">
          <div className="flex h-8 rounded-lg border border-line overflow-hidden shrink-0">
            <button type="button" onClick={() => { setMode("overall"); setSort({ key: "overall", dir: "desc" }); }}
              className={`font-label text-xs px-3 cursor-pointer ${mode === "overall" ? "bg-char text-paper-2" : "hover:bg-paper"}`}>
              Overall ({res.vivas.length + res.homework.length})
            </button>
            <button type="button" onClick={() => { setMode("viva"); setSort({ key: "overall", dir: "desc" }); }} disabled={!res.vivas.length}
              className={`font-label text-xs px-3 border-l border-line cursor-pointer disabled:opacity-40 ${mode === "viva" ? "bg-char text-paper-2" : "hover:bg-paper"}`}>
              Single Viva
            </button>
          </div>

          {mode === "viva" && res.vivas.length > 0 && (
            <select value={activeViva?._id || ""} onChange={(e) => setVivaId(e.target.value)} aria-label="Choose viva"
              className="h-8 border border-line bg-paper-2 rounded-lg px-2.5 text-xs outline-none focus:border-rust max-w-[220px] cursor-pointer">
              {res.vivas.map((v) => (
                <option key={v._id} value={v._id}>{v.title.replace(/^viva:\s*/i, "")}</option>
              ))}
            </select>
          )}

          <label className="h-8 flex items-center gap-2 border border-line bg-paper rounded-lg px-2.5 flex-1 min-w-[180px] max-w-sm focus-within:border-rust">
            <Search size={13} className="text-stone shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student…" className="bg-transparent outline-none text-xs w-full" />
          </label>

          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={downloadCsv}
              className="h-8 font-label text-xs rounded-lg border border-line bg-paper-2 px-3 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust cursor-pointer">
              <Download size={13} /> Export CSV
            </button>
            <button type="button" onClick={() => window.print()}
              className="h-8 font-label text-xs rounded-lg border border-line bg-paper-2 px-3 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust cursor-pointer">
              <Printer size={13} /> Print
            </button>
          </div>
        </div>

        <div className="p-3 flex flex-wrap items-center gap-2">
          <span className="font-label text-xs text-stone inline-flex items-center gap-1.5 shrink-0">
            <Trophy size={13} className="text-[#8a6417]" /> Shortlist
          </span>
          <select value={shortlist} onChange={(e) => setShortlist(e.target.value as Shortlist)} aria-label="Shortlist"
            className="h-8 border border-line bg-paper-2 rounded-lg px-2.5 font-label text-xs outline-none focus:border-rust cursor-pointer">
            <option value="all">All students</option>
            <option value="top5">Top 5</option>
            <option value="top10">Top 10</option>
            <option value="80">Score ≥ 80%</option>
            <option value="70">Score ≥ 70%</option>
            <option value="custom">Custom…</option>
          </select>

          {shortlist === "custom" && (
            <div className="h-8 flex items-center gap-1.5 rounded-lg border border-dashed border-rust/40 bg-rust/5 px-2 font-label text-xs text-stone">
              Rank
              <input type="number" min={1} value={custom.rankFrom} onChange={(e) => setCustom((c) => ({ ...c, rankFrom: e.target.value }))}
                className="w-12 h-6 border border-line bg-paper-2 rounded px-1.5 text-xs text-ink outline-none focus:border-rust" aria-label="Rank from" />
              –
              <input type="number" min={1} value={custom.rankTo} onChange={(e) => setCustom((c) => ({ ...c, rankTo: e.target.value }))}
                className="w-12 h-6 border border-line bg-paper-2 rounded px-1.5 text-xs text-ink outline-none focus:border-rust" aria-label="Rank to" />
              <span className="text-line">|</span> ≥
              <input type="number" min={0} max={100} value={custom.minScore} placeholder="any" onChange={(e) => setCustom((c) => ({ ...c, minScore: e.target.value }))}
                className="w-12 h-6 border border-line bg-paper-2 rounded px-1.5 text-xs text-ink outline-none focus:border-rust" aria-label="Minimum score" />%
            </div>
          )}

          {showReached && (
            <select value={reachedMin} onChange={(e) => setReachedMin(Number(e.target.value))} aria-label="Filter by round reached"
              className="h-8 border border-line bg-paper-2 rounded-lg px-2.5 font-label text-xs outline-none focus:border-rust cursor-pointer">
              <option value={0}>All rounds</option>
              {Array.from({ length: maxRound - (pipeline!.round || 1) }, (_, i) => (pipeline!.round || 1) + i + 1).map((r) => (
                <option key={r} value={r}>Reached Round {r}{r < maxRound ? "+" : ""}</option>
              ))}
            </select>
          )}

          {(canPromote || canDemote) && (
            <div className="ml-auto flex items-center gap-2">
              <span className="font-label text-xs text-stone hidden sm:inline">{picked.length} selected</span>
              {canDemote && (
                <button type="button" onClick={() => setDemoting(true)} disabled={!picked.length}
                  className="h-8 font-label text-xs rounded-lg border border-rust/50 text-rust px-3 inline-flex items-center gap-1.5 hover:bg-rust hover:text-white disabled:opacity-40 cursor-pointer"
                  title="Send the ticked students back to the previous round">
                  <Undo2 size={13} /> Demote
                </button>
              )}
              {canPromote && (
                <button type="button" onClick={() => setPromoting(true)} disabled={!picked.length}
                  className="h-8 font-label text-xs rounded-lg bg-rust text-white px-3 inline-flex items-center gap-1.5 hover:bg-rust-dark disabled:opacity-40 cursor-pointer"
                  title="Move the ticked students to the next round">
                  <Trophy size={13} /> Promote →
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {mode === "overall" ? (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-line flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm">{className ? `${className} — ` : ""}Overall Results</h3>
              <p className="text-xs text-stone">All voice vivas and written assignments combined</p>
            </div>
            <span className="font-label text-xs text-stone">{overallRows.length} students</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-max">
              <thead className="bg-paper/60">
                <tr className="font-label text-[11px] uppercase tracking-[0.06em] text-stone text-left">
                  {canPromote && <th className="pl-4 pr-0 py-3 w-8"><input type="checkbox" aria-label="Select all shown" checked={allTicked} onChange={toggleAll} className="cursor-pointer accent-[#c2612e]" /></th>}
                  <th className="font-normal pl-4 pr-1 py-3 w-10">#</th>
                  <SortTh label="Student" k="name" sort={sort} setSort={setSort} align="left" />
                  {res.vivas.map((v) => (
                    <SortTh key={v._id} label={v.title.replace(/^viva:\s*/i, "")} title={v.title} k={`viva:${v._id}`} sort={sort} setSort={setSort} />
                  ))}
                  {res.homework.map((h) => (
                    <SortTh key={h._id} label={h.title} title={h.title} k={`hw:${h._id}`} sort={sort} setSort={setSort} />
                  ))}
                  <SortTh label="Overall" k="overall" sort={sort} setSort={setSort} align="right" />
                  {showReached && <th className="font-normal px-4 py-3 text-center">Reached</th>}
                </tr>
              </thead>
              <tbody>
                {overallRows.length === 0 && (
                  <tr><td colSpan={res.vivas.length + res.homework.length + 5} className="px-4 py-8 text-center text-xs text-stone">No students match this filter.</td></tr>
                )}
                {overallRows.map((r) => (
                  <tr key={r.email} className={`border-t border-line ${canPromote && unchecked.has(r.email) ? "opacity-50" : ""}`}>
                    {canPromote && <td className="pl-4 pr-0 py-3"><input type="checkbox" aria-label={`Select ${r.name}`} checked={!unchecked.has(r.email)} onChange={() => toggle(r.email)} className="cursor-pointer accent-[#c2612e]" /></td>}
                    <td className="pl-4 pr-1 py-3">
                      {overallRank.has(r) ? (
                        <span className={`font-label text-[11px] font-bold px-1.5 py-0.5 rounded ${rankBadge(overallRank.get(r)!)}`}>{overallRank.get(r)! + 1}</span>
                      ) : <span className="text-stone text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={sHref(r.email)} className="font-medium hover:text-rust">{r.name}</Link>
                      {r.name !== r.email && <p className="text-[11px] text-stone">{r.email}</p>}
                    </td>
                    {res.vivas.map((v) => {
                      const sc = r.vivaScores[v._id];
                      return (
                        <td key={v._id} className="px-4 py-3 text-center font-label text-xs">
                          {sc?.pct != null ? (
                            sc.sessionId ? (
                              <Link href={`/teacher/vivas/${sc.sessionId}`} className="text-rust hover:underline font-semibold">
                                {sc.pct}% <span className="text-stone font-normal">({sc.score}/{sc.maxScore})</span>
                              </Link>
                            ) : `${sc.pct}%`
                          ) : <span className="text-stone">—</span>}
                        </td>
                      );
                    })}
                    {res.homework.map((h) => {
                      const sc = r.hwScores[h._id];
                      return (
                        <td key={h._id} className="px-4 py-3 text-center font-label text-xs">
                          {sc?.pct != null ? `${sc.pct}% (${sc.marks}/${sc.maxMarks})` : <span className="text-stone">—</span>}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-label font-bold">
                      {r.overallPct != null ? <span className={r.overallPct >= 80 ? "text-[#2f6f6a]" : r.overallPct < 50 ? "text-rust" : ""}>{r.overallPct}%</span> : <span className="text-stone">—</span>}
                    </td>
                    {showReached && <td className="px-4 py-3 text-center">{reachedChip(r.email)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeViva ? (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-line flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm">{activeViva.title.replace(/^viva:\s*/i, "")} — Topic-wise Results</h3>
              <p className="text-xs text-stone">{activeViva.topics.length} topic{activeViva.topics.length === 1 ? "" : "s"} · click a student&apos;s total score for the full viva report</p>
            </div>
            <span className="font-label text-xs text-stone">{vivaRows.length} students</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-max">
              <thead className="bg-paper/60">
                <tr className="font-label text-[11px] uppercase tracking-[0.06em] text-stone text-left">
                  {canPromote && <th className="pl-4 pr-0 py-3 w-8"><input type="checkbox" aria-label="Select all shown" checked={allTicked} onChange={toggleAll} className="cursor-pointer accent-[#c2612e]" /></th>}
                  <th className="font-normal pl-4 pr-1 py-3 w-10">#</th>
                  <SortTh label="Student" k="name" sort={sort} setSort={setSort} align="left" />
                  {activeViva.topics.map((t) => (
                    <SortTh key={t} label={t} title={t} k={`topic:${t}`} sort={sort} setSort={setSort} />
                  ))}
                  <SortTh label="Viva Score" k="overall" sort={sort} setSort={setSort} align="right" />
                  {showReached && <th className="font-normal px-4 py-3 text-center">Reached</th>}
                </tr>
              </thead>
              <tbody>
                {vivaRows.length === 0 && (
                  <tr><td colSpan={activeViva.topics.length + 5} className="px-4 py-8 text-center text-xs text-stone">No students match this filter.</td></tr>
                )}
                {vivaRows.map((r) => (
                  <tr key={r.email} className={`border-t border-line ${canPromote && unchecked.has(r.email) ? "opacity-50" : ""}`}>
                    {canPromote && <td className="pl-4 pr-0 py-3"><input type="checkbox" aria-label={`Select ${r.name}`} checked={!unchecked.has(r.email)} onChange={() => toggle(r.email)} className="cursor-pointer accent-[#c2612e]" /></td>}
                    <td className="pl-4 pr-1 py-3">
                      {vivaRank.has(r) ? (
                        <span className={`font-label text-[11px] font-bold px-1.5 py-0.5 rounded ${rankBadge(vivaRank.get(r)!)}`}>{vivaRank.get(r)! + 1}</span>
                      ) : <span className="text-stone text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={sHref(r.email)} className="font-medium hover:text-rust">{r.name}</Link>
                      {r.name !== r.email && <p className="text-[11px] text-stone">{r.email}</p>}
                    </td>
                    {activeViva.topics.map((t) => {
                      const v = r.topicScores[t];
                      return (
                        <td key={t} className="px-4 py-3 text-center font-label text-xs">
                          {v != null ? <span className={`px-2 py-0.5 rounded ${v >= 70 ? "bg-[#2f6f6a]/12 text-[#2f6f6a]" : v < 50 ? "bg-rust/12 text-rust" : "bg-[#d9a441]/15 text-[#8a6417]"}`}>{v}%</span> : <span className="text-stone">—</span>}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-label font-bold text-xs">
                      {r.pct != null ? (
                        r.sessionId ? (
                          <Link href={`/teacher/vivas/${r.sessionId}`} className="text-rust hover:underline">
                            {r.score}/{r.maxScore} ({r.pct}%)
                          </Link>
                        ) : `${r.score}/${r.maxScore} (${r.pct}%)`
                      ) : <span className="text-stone">—</span>}
                    </td>
                    {showReached && <td className="px-4 py-3 text-center">{reachedChip(r.email)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <Empty title="No vivas yet">Assign a viva in this classroom to view topic-wise results.</Empty>
      )}

      {demoting && classId && (
        <DemoteModal
          classId={classId}
          round={pipeline?.round || 2}
          students={picked}
          onClose={() => setDemoting(false)}
          onDone={() => { setDemoting(false); setUnchecked(new Set()); onPromoted?.(classId); }}
        />
      )}

      {promoting && classId && (
        <PromoteModal
          classId={classId}
          className={className}
          pipeline={pipeline}
          students={picked}
          criteria={shortlist === "custom"
            ? { rankFrom: cFrom, rankTo: cTo, minScore: cMin, manual: unchecked.size > 0 }
            : { rankFrom: shortlist === "top5" || shortlist === "top10" ? 1 : null, rankTo: shortlist === "top5" ? 5 : shortlist === "top10" ? 10 : null,
                minScore: shortlist === "80" ? 80 : shortlist === "70" ? 70 : null, manual: unchecked.size > 0 || shortlist === "all" }}
          onClose={() => setPromoting(false)}
          onDone={(r) => { setPromoting(false); setUnchecked(new Set()); onPromoted?.(r.classroom._id); }}
        />
      )}
    </div>
  );
}

export function ClassAssignmentsTab({ d }: { d: ClassOverview }) {
  if (!d.assignments.length) return <Empty title="No vivas for this class yet">Use Create viva to see completion and scores here.</Empty>;
  return (
    <div className="space-y-3">
      {d.assignments.map((a) => {
        const pct = a.target ? Math.round((a.completed / a.target) * 100) : 0;
        return (
          <details key={a._id} className="card group">
            <summary className="list-none cursor-pointer p-5 grid md:grid-cols-[minmax(0,1fr)_220px_90px] gap-4 items-center">
              <div className="min-w-0">
                <p className="font-semibold truncate">{a.title}</p>
                <p className="text-xs text-stone truncate">{a.doc}{a.section ? ` · ${a.section}` : ""} · {a.difficulty} · assigned {ago(a.assignedAt)}</p>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {a.wholeClass && <span className="text-[11px] rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2 py-0.5">Whole class</span>}
                  {(a.groups || []).map((g) => <Link key={g._id} href={`/teacher/students/groups/${g._id}`} onClick={(e) => e.stopPropagation()} className="text-[11px] rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] px-2 py-0.5 hover:bg-[#6b5ca5]/20">{g.name}</Link>)}
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs text-stone"><span>{a.completed}/{a.target} completed</span><span className="font-label">{pct}%</span></div>
                <div className="h-2 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-rust" style={{ width: `${pct}%` }} /></div>
              </div>
              <p className="font-label text-xl text-right">{a.avgScore == null ? "—" : `${a.avgScore}%`}</p>
            </summary>
            {a.pending.length > 0 && (
              <div className="px-5 pb-5 border-t border-line pt-4">
                <p className="text-xs text-stone mb-2">Not completed yet</p>
                <div className="flex flex-wrap gap-2">
                  {a.pending.map((p) => <Link key={p.email} href={sHref(p.email)} className="text-xs rounded-full border border-line px-2.5 py-1 hover:border-rust hover:text-rust">{p.name}</Link>)}
                </div>
              </div>
            )}
          </details>
        );
      })}
    </div>
  );
}

export function ClassUsageTab({ d }: { d: ClassOverview }) {
  const rows = [...d.students].sort((a, b) => (b.vivas + b.chats) - (a.vivas + a.chats));
  const max = Math.max(1, ...rows.map((r) => r.vivas + r.chats));
  return (
    <div className="space-y-4">
      <Panel title="Daily activity" icon={<Activity size={15} />} action={<span className="text-xs text-stone">last 14 days</span>}>
        <BarChart labels={d.daily.map((x) => new Date(x.date).toLocaleDateString(undefined, { day: "numeric", month: "short" }))}
          series={[{ name: "Vivas", values: d.daily.map((x) => x.vivas), color: "#4f46e5" }, { name: "AI chats", values: d.daily.map((x) => x.chats), color: "#0f766e" }]} />
      </Panel>
      <Panel title="Usage by student" icon={<Users size={15} />}>
        <ul className="divide-y divide-line">
          {rows.map((s) => (
            <li key={s.email} className="py-2.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_80px] gap-4 items-center text-sm">
              <Link href={sHref(s.email)} className="flex items-center gap-3 min-w-0 hover:text-rust"><Avatar s={s} size={28} /><span className="truncate">{s.name || s.email}</span></Link>
              <div className="h-2.5 rounded-full bg-line overflow-hidden flex">
                <div className="bg-rust" style={{ width: `${(s.vivas / max) * 100}%` }} title={`${s.vivas} vivas`} />
                <div className="bg-[#2f6f6a]" style={{ width: `${(s.chats / max) * 100}%` }} title={`${s.chats} chats`} />
              </div>
              <span className="font-label text-xs text-stone text-right">{s.vivas}v · {s.chats}c</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
