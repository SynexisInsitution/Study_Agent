"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowUpRight, ArrowDownRight, Mic, MessageSquare, Search, Download, Trophy, AlertTriangle, TrendingUp, PlayCircle, FileUp, KeyRound, Lock, ClipboardList, School, Archive } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, errMsg } from "@/components/teacher/classrooms";
import { bandParts, type Band } from "@/components/teacher/bandParts";
import { LineChart, Donut, PALETTE } from "@/components/teacher/charts";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import Dropdown from "@/components/ui/Dropdown";

type Student = { email: string; name: string; classes: string[]; avgScore: number | null; vivas: number; chats: number; lastActive: string | null; delta: number | null; reasons?: string[] };
type Data = {
  kpis: { students: number; avgScore: number | null };
  classrooms: { _id: string; name: string; students: number; avgScore: number | null; active7: number; completion: number; trend: (number | null)[] }[];
  matrix: { topics: string[]; rows: { classroom: string; cells: (number | null)[] }[] };
  topics: { topic: string; score: number; answers: number; docs?: string[]; parents?: string[]; students?: number; vivas?: number; low?: number }[];
  distribution: Band[];
  students: Student[];
  improved: Student[];
  needsHelp: Student[];
  activity: { kind: "viva" | "chat"; email: string; name: string; doc: string; score?: number | null; title?: string; at: string }[];
  weeks: number;
  log?: LogItem[];
  logClasses?: { name: string; archived: boolean }[];
};
type LogKind = "viva" | "viva_started" | "chat" | "access" | "access_revoked" | "assignment" | "doc" | "class" | "class_archived";
type LogItem = { kind: LogKind; email: string; name: string; archived?: boolean; doc: string; detail?: string; score?: number | null; classId?: string; classes?: string[]; at: string };

const LOG: Record<LogKind, { icon: typeof Mic; cls: string; verb: string; group: string }> = {
  viva: { icon: Mic, cls: "bg-rust/10 text-rust", verb: "completed a viva on", group: "vivas" },
  viva_started: { icon: PlayCircle, cls: "bg-rust/5 text-rust/80", verb: "started a viva on", group: "vivas" },
  chat: { icon: MessageSquare, cls: "bg-[#2f6f6a]/10 text-[#2f6f6a]", verb: "chatted about", group: "chats" },
  access: { icon: KeyRound, cls: "bg-[#d9a441]/15 text-[#8a6417]", verb: "was given access to", group: "access" },
  access_revoked: { icon: Lock, cls: "bg-line text-stone", verb: "lost access to", group: "access" },
  assignment: { icon: ClipboardList, cls: "bg-[#6b5ca5]/10 text-[#6b5ca5]", verb: "assigned a viva on", group: "teaching" },
  doc: { icon: FileUp, cls: "bg-char/5 text-char", verb: "uploaded", group: "teaching" },
  class: { icon: School, cls: "bg-char/5 text-char", verb: "created classroom", group: "teaching" },
  class_archived: { icon: Archive, cls: "bg-line text-stone", verb: "archived classroom", group: "teaching" },
};

const VIEWS: Record<string, { title: string; sub: string }> = {
  performance: { title: "Performance", sub: "How each classroom is trending, and where every topic stands" },
  matrix: { title: "Performance", sub: "How each classroom is trending, and where every topic stands" },
  curves: { title: "Performance", sub: "How each classroom is trending, and where every topic stands" },
  top: { title: "Top students", sub: "Every student ranked by average viva score" },
  "needs-help": { title: "Needs help", sub: "Students who are struggling, slipping or inactive" },
  activity: { title: "Activity log", sub: "Everything that happened across your classrooms, docs and students, newest first" },
};

const sHref = (e: string) => `/teacher/students/${encodeURIComponent(e)}`;
const ago = (d?: string | null) => {
  if (!d) return "never";
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 6e4);
  return m < 60 ? `${Math.max(m, 1)}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};
const heat = (v: number | null) =>
  v == null ? { background: "var(--color-paper)", color: "var(--color-stone)" }
  : { background: `color-mix(in srgb, var(--color-rust) ${Math.round(85 - v * 0.75)}%, var(--color-paper-2))`, color: v < 55 ? "#fff" : "var(--color-char)" };

function Av({ s }: { s: { name: string; email: string } }) {
  return <span className="w-8 h-8 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs shrink-0">{(s.name || s.email)[0]?.toUpperCase()}</span>;
}
function Chip({ children, on, onClick }: { children: React.ReactNode; on: boolean; onClick: () => void }) {
  return <button onClick={onClick} className={`text-xs rounded-full px-3 py-1.5 border transition-colors cursor-pointer ${on ? "bg-char text-paper border-char" : "border-line bg-paper-2 hover:border-char/30"}`}>{children}</button>;
}
function exportCsv(name: string, rows: (string | number | null)[][]) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `${name}.csv`; a.click();
}

export default function HomeView() {
  const { view } = useParams<{ view: string }>();
  const meta = VIEWS[view] || { title: view, sub: "" };
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("all");
  const [kind, setKind] = useState<"all" | "vivas" | "chats" | "access" | "teaching">("all");
  const [reason, setReason] = useState("all");

  useEffect(() => {
    api.get("/api/teacher/overview", { params: { full: "1" } }).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load data")));
  }, []);

  const match = (s: { name: string; email: string; classes?: string[] }) =>
    `${s.name} ${s.email}`.toLowerCase().includes(q.trim().toLowerCase()) && (cls === "all" || (s.classes || []).includes(cls));

  const isPerf = view === "performance" || view === "matrix" || view === "curves";
  const ranked = useMemo(() => (d?.students || []).filter((s) => s.avgScore != null).sort((a, b) => b.avgScore! - a.avgScore!), [d]);

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const classFilter = (
    <div className="flex flex-wrap gap-2">
      <Chip on={cls === "all"} onClick={() => setCls("all")}>All classes</Chip>
      {d.classrooms.map((c) => <Chip key={c._id} on={cls === c.name} onClick={() => setCls(c.name)}>{c.name}</Chip>)}
    </div>
  );
  const searchBox = (
    <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-2 w-full sm:w-64 focus-within:border-rust">
      <Search size={14} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="bg-transparent outline-none text-sm w-full" />
    </label>
  );

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Home", href: "/teacher" }, { label: meta.title }]} title={meta.title} sub={meta.sub} />

      {isPerf && (
        <AnimatedContent className="space-y-4">
          <SpotlightCard variant="surface" className="p-5">
            <h3 className="font-semibold text-[15px] tracking-tight mb-3">All classrooms</h3>
            <LineChart height={260} labels={Array.from({ length: d.weeks }, (_, i) => (i === d.weeks - 1 ? "This wk" : `W-${d.weeks - 1 - i}`))}
              series={d.classrooms.map((c, i) => ({ name: c.name, values: c.trend, color: PALETTE[i % PALETTE.length] }))} />
          </SpotlightCard>
          <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4 items-stretch">
            <>
              {d.classrooms.map((c, i) => {
                const pts = c.trend.filter((v): v is number => v != null);
                const change = pts.length >= 2 ? pts[pts.length - 1] - pts[0] : null;
                return (
                  <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="block group">
                    <SpotlightCard variant="surface" className="p-5 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-semibold text-[15px] text-char group-hover:text-rust transition-colors">{c.name}</p>
                          <p className="text-xs text-stone mt-0.5">{c.students} students · {c.active7} active · {c.completion}% tried viva</p>
                        </div>
                        <div className="text-right">
                          <p className={`font-semibold tabular-nums text-2xl leading-none ${c.avgScore == null ? "text-stone/60" : "text-char"}`}>{c.avgScore == null ? "n/a" : `${c.avgScore}%`}</p>
                          {change != null && <p className={`text-xs font-medium mt-1 flex items-center justify-end tabular-nums ${change < 0 ? "text-rust" : "text-[#2f6f6a]"}`}>{change < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{Math.abs(change)} pts</p>}
                        </div>
                      </div>
                      <div className="mt-4"><LineChart height={150} labels={c.trend.map((_, j) => `W${j + 1}`)} series={[{ name: c.name, values: c.trend, color: PALETTE[i % PALETTE.length] }]} /></div>
                    </SpotlightCard>
                  </Link>
                );
              })}
              {!d.classrooms.length && <SpotlightCard variant="surface" className="p-6 text-sm text-stone">No active classrooms.</SpotlightCard>}
            </>
            <SpotlightCard variant="surface" className="p-5 flex flex-col">
              <h3 className="font-semibold text-[15px] tracking-tight mb-1">Score distribution</h3>
              <p className="text-xs text-stone mb-4">Students by average viva score</p>
              <div className="flex-1 flex items-center"><Donut center={d.kpis.avgScore == null ? "—" : `${d.kpis.avgScore}%`} sub="avg" size={150}
                parts={bandParts(d.distribution)} /></div>
            </SpotlightCard>
          </div>
        </AnimatedContent>
      )}

      {isPerf && (
        <AnimatedContent delay={0.05} className="space-y-4">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-stone pt-2">Class × topic matrix</h2>
          <SpotlightCard variant="surface" className="p-5">
            {d.matrix.topics.length && !d.matrix.rows.length ? (
              <p className="text-sm text-stone">Topic scores exist, but there are no active classrooms to compare. Restore or create a classroom to see the matrix.</p>
            ) : d.matrix.topics.length ? (
              <div className="overflow-x-auto">
                <table className="border-separate border-spacing-1 text-xs">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-paper-2" />
                      {d.matrix.topics.map((t) => (
                        <th key={t} className="font-normal text-stone align-bottom text-left px-1 pb-1"><span className="block w-[104px] text-[11px] leading-tight line-clamp-3" title={t}>{t}</span></th>
                      ))}
                      <th className="font-label font-normal text-stone align-bottom px-2">Avg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.matrix.rows.map((r) => {
                      const vals = r.cells.filter((v): v is number => v != null);
                      const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
                      return (
                        <tr key={r.classroom}>
                          <td className="sticky left-0 bg-paper-2 pr-3 text-sm font-medium whitespace-nowrap">{r.classroom}</td>
                          {r.cells.map((v, i) => <td key={i} className="h-10 w-[104px] rounded-md text-center font-label font-semibold" style={heat(v)} title={`${r.classroom} · ${d.matrix.topics[i]}: ${v ?? "no data"}`}>{v ?? "·"}</td>)}
                          <td className="px-2 font-label font-bold text-sm">{avg ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="flex flex-wrap items-center gap-2 mt-4 text-[11px] text-stone">
                  <span>Weaker</span>{[20, 40, 60, 80, 100].map((v) => <span key={v} className="w-6 h-3 rounded" style={heat(v)} />)}<span>Stronger</span>
                  <span className="ml-4 w-6 h-3 rounded border border-line" style={heat(null)} /><span>Not tested</span>
                </div>
              </div>
            ) : <p className="text-sm text-stone">Fills in once students complete vivas on your docs.</p>}
          </SpotlightCard>
          <SpotlightCard variant="surface" className="p-5">
            <h3 className="font-semibold text-[15px] tracking-tight">All topics, weakest first</h3>
            <p className="text-xs text-stone mb-4 mt-0.5">Each topic is the concept a viva question tested. Score = average of every student answer on it (0–10 → %). Click a topic for its questions, answers and students.</p>
            <ul className="grid md:grid-cols-2 gap-x-8 gap-y-3">
              {[...(d.topics || [])].sort((a, b) => a.score - b.score).map((t) => (
                <li key={t.topic}>
                  <Link href={`/teacher/topics/${encodeURIComponent(t.topic)}`} className="block rounded-xl p-3 -m-1 hover:bg-line/35 transition-colors group">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="font-medium truncate group-hover:text-rust transition-colors">{t.topic} <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span></span>
                      <span className={`font-mono text-xs shrink-0 tabular-nums ${t.score < 50 ? "text-rust" : ""}`}>{t.score}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-line mt-1.5"><div className={`h-full rounded-full ${t.score < 50 ? "bg-rust" : t.score < 80 ? "bg-[#d9a441]" : "bg-[#2f6f6a]"}`} style={{ width: `${t.score}%` }} /></div>
                    <p className="text-[11px] text-stone mt-1.5 truncate">
                      {t.students ?? 0} student{t.students === 1 ? "" : "s"} · {t.answers} answer{t.answers === 1 ? "" : "s"} in {t.vivas ?? 0} viva{t.vivas === 1 ? "" : "s"}
                      {t.low ? <span className="text-rust"> · {t.low} below 50%</span> : null}
                    </p>
                    {(t.parents?.length || t.docs?.length) ? (
                      <p className="text-[11px] text-stone truncate" title={[...(t.parents || []), ...(t.docs || [])].join(" · ")}>
                        From {t.parents?.length ? `“${t.parents.join(", ")}” in ` : ""}{t.docs?.join(", ")}
                      </p>
                    ) : null}
                  </Link>
                </li>
              ))}
              {!d.topics?.length && <li className="text-sm text-stone">No topic data yet.</li>}
            </ul>
          </SpotlightCard>
        </AnimatedContent>
      )}

      {view === "top" && (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            {ranked.slice(0, 3).map((s, i) => (
              <Link key={s.email} href={sHref(s.email)} className="block group">
                <SpotlightCard variant="surface" className="p-5 flex items-center gap-4 transition-transform duration-200 group-hover:-translate-y-0.5">
                  <span className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${["bg-[#d9a441]/20 text-[#8a6417]", "bg-line text-char", "bg-rust/10 text-rust"][i]}`}><Trophy size={20} /></span>
                  <div className="min-w-0 flex-1"><p className="font-mono text-xs text-stone">#{i + 1}</p><p className="font-semibold truncate text-char group-hover:text-rust transition-colors">{s.name || s.email}</p><p className="text-xs text-stone truncate">{s.classes.join(", ")}</p></div>
                  <span className="font-semibold tabular-nums text-2xl text-char">{s.avgScore}%</span>
                </SpotlightCard>
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 justify-between">
            {classFilter}
            <div className="flex gap-2">
              {searchBox}
              <button onClick={() => exportCsv("top-students", [["Rank", "Name", "Email", "Classes", "Avg %", "Vivas", "Chats", "Change"], ...ranked.map((s, i) => [i + 1, s.name, s.email, s.classes.join("; "), s.avgScore, s.vivas, s.chats, s.delta])])}
                className="font-label text-xs rounded-lg border border-line bg-paper-2 px-3 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust cursor-pointer"><Download size={14} /> CSV</button>
            </div>
          </div>
          <SpotlightCard variant="surface" className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-stone text-left">{["#", "Student", "Classes", "Avg score", "Trend", "Vivas", "Chats", "Last active"].map((h) => <th key={h} className="font-medium px-4 py-3">{h}</th>)}</tr></thead>
              <tbody>
                {ranked.filter(match).map((s) => (
                  <tr key={s.email} className="border-t border-line hover:bg-paper/60">
                    <td className="px-4 py-3 font-label text-stone">{ranked.indexOf(s) + 1}</td>
                    <td className="px-4 py-3"><Link href={sHref(s.email)} className="flex items-center gap-3 hover:text-rust"><Av s={s} /><span className="truncate">{s.name || s.email}</span></Link></td>
                    <td className="px-4 py-3 text-stone text-xs">{s.classes.join(", ") || "—"}</td>
                    <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="w-20 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${s.avgScore}%` }} /></div><span className="font-label">{s.avgScore}%</span></div></td>
                    <td className="px-4 py-3 font-label text-xs">{s.delta == null ? "—" : <span className={`flex items-center ${s.delta < 0 ? "text-rust" : "text-[#2f6f6a]"}`}>{s.delta < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{Math.abs(s.delta)}</span>}</td>
                    <td className="px-4 py-3 font-label">{s.vivas}</td>
                    <td className="px-4 py-3 font-label">{s.chats}</td>
                    <td className="px-4 py-3 text-xs text-stone">{ago(s.lastActive)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!ranked.length && <p className="p-6 text-sm text-stone">Rankings appear once students complete vivas.</p>}
          </SpotlightCard>
          {d.improved.length > 0 && (
            <SpotlightCard variant="surface" className="p-5">
              <h3 className="font-semibold mb-3 flex items-center gap-2"><TrendingUp size={15} className="text-rust" /> Most improved</h3>
              <div className="flex flex-wrap gap-3">{d.improved.map((s) => <Link key={s.email} href={sHref(s.email)} className="rounded-full border border-line px-3 py-1.5 text-sm hover:border-rust">{s.name || s.email} <span className="font-label text-[#2f6f6a]">+{s.delta}</span></Link>)}</div>
            </SpotlightCard>
          )}
        </>
      )}

      {view === "needs-help" && (() => {
        const rows = d.needsHelp.filter(match).filter((s) => reason === "all" || s.reasons?.some((r) => r.startsWith(reason)));
        const count = (r: string) => d.needsHelp.filter((s) => s.reasons?.some((x) => x.startsWith(r))).length;
        return (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[["Low average (<50%)", "Avg"], ["Dropping 10+ pts", "Down"], ["Inactive 14+ days", "Inactive"], ["Never active", "Never active"]].map(([label, key]) => (
                <button key={key} onClick={() => setReason(reason === key ? "all" : key)} className={`card p-4 text-left cursor-pointer transition-colors ${reason === key ? "!border-rust" : "hover:border-char/20"}`}>
                  <p className="text-xs text-stone">{label}</p><p className="font-label font-bold text-[26px] leading-none mt-2">{count(key)}</p>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 justify-between">{classFilter}{searchBox}</div>
            <section className="card divide-y divide-line">
              {rows.map((s) => (
                <Link key={s.email} href={sHref(s.email)} className="p-4 flex flex-wrap items-center gap-4 hover:bg-paper/60">
                  <Av s={s} />
                  <div className="min-w-0 flex-1"><p className="font-medium truncate">{s.name || s.email}</p><p className="text-xs text-stone truncate">{s.classes.join(", ") || "Shared doc"} · last active {ago(s.lastActive)}</p></div>
                  <div className="flex flex-wrap gap-1.5">{s.reasons?.map((r) => <span key={r} className="text-[11px] font-label rounded-full bg-rust/10 text-rust px-2 py-0.5">{r}</span>)}</div>
                  <span className="font-label w-14 text-right">{s.avgScore == null ? "—" : `${s.avgScore}%`}</span>
                </Link>
              ))}
              {!rows.length && <p className="p-6 text-sm text-stone flex items-center gap-2"><AlertTriangle size={15} /> Nobody matches. Everyone in this view is on track.</p>}
            </section>
          </>
        );
      })()}

      {view === "activity" && (() => {
        const log = d.log || [];
        const groups = [["all", "All"], ["vivas", "Vivas"], ["chats", "AI chats"], ["access", "Access"], ["teaching", "Your actions"]] as const;
        const inClass = (a: LogItem) => cls === "all" || (a.classes || []).includes(cls);
        const scoped = log.filter(inClass);
        const rows = scoped.filter((a) => (kind === "all" || LOG[a.kind].group === kind) && `${a.name} ${a.email} ${a.doc} ${a.detail || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
        const byDay: Record<string, LogItem[]> = {};
        rows.forEach((a) => { const k = new Date(a.at).toDateString(); (byDay[k] ||= []).push(a); });
        const today = new Date().toDateString(), yesterday = new Date(Date.now() - 864e5).toDateString();
        return (
          <>
            <div className="flex flex-wrap items-center gap-3 justify-between">
              <div className="flex flex-wrap gap-2">
                {groups.map(([k, label]) => (
                  <Chip key={k} on={kind === k} onClick={() => setKind(k as typeof kind)}>
                    {label} <span className="opacity-60 ml-1">{k === "all" ? scoped.length : scoped.filter((x) => LOG[x.kind].group === k).length}</span>
                  </Chip>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <Dropdown
                  value={cls}
                  onChange={setCls}
                  label="Filter by classroom"
                  align="right"
                  className="w-48"
                  options={[
                    { value: "all", label: "All classrooms" },
                    ...(d.logClasses || []).map((c) => ({
                      value: c.name,
                      label: c.name,
                      sub: c.archived ? "Archived" : undefined,
                    })),
                  ]}
                />
                {searchBox}
                <button onClick={() => exportCsv(`activity-log${cls === "all" ? "" : "-" + cls}`, [["When", "Event", "Who", "Email", "Classrooms", "Doc / class", "Detail", "Score"], ...rows.map((a) => [new Date(a.at).toLocaleString(), a.kind, a.name, a.email, (a.classes || []).join("; "), a.doc, a.detail || "", a.score ?? ""])])}
                  className="font-mono text-xs rounded-xl border border-line bg-paper-2 px-3 py-2 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust cursor-pointer"><Download size={14} /> CSV</button>
              </div>
            </div>
            {Object.entries(byDay).map(([day, items]) => (
              <section key={day} className="card">
                <header className="px-5 py-3 border-b border-line flex justify-between text-sm">
                  <span className="font-semibold">{day === today ? "Today" : day === yesterday ? "Yesterday" : new Date(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
                  <span className="text-stone text-xs">{items.length} event{items.length > 1 ? "s" : ""}</span>
                </header>
                <ul className="divide-y divide-line">
                  {items.map((a, i) => {
                    const m = LOG[a.kind];
                    const I = m.icon;
                    const href = a.email ? sHref(a.email) : a.classId ? `/teacher/classrooms/${a.classId}` : null;
                    const body = (
                      <>
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${m.cls}`}><I size={14} /></span>
                        <span className="flex-1 min-w-0 truncate">
                          <b className="font-medium">{a.name}</b>{a.archived && <span className="ml-1 text-[10px] font-label rounded-full bg-line text-stone px-1.5 py-0.5 align-middle">archived class</span>}{" "}
                          <span className="text-stone">{m.verb}</span> <span>{a.doc}</span>
                          {a.detail ? <span className="text-stone"> · {a.detail}</span> : null}
                        </span>
                        {a.score != null && <span className={`font-label ${a.score < 50 ? "text-rust" : ""}`}>{a.score}%</span>}
                        <span className="font-label text-[11px] text-stone w-16 text-right shrink-0">{new Date(a.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      </>
                    );
                    return (
                      <li key={i}>
                        {href ? <Link href={href} className="px-5 py-3 flex items-center gap-3 text-sm hover:bg-paper/60">{body}</Link>
                          : <div className="px-5 py-3 flex items-center gap-3 text-sm">{body}</div>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {!rows.length && <p className="card p-6 text-sm text-stone">{log.length ? "No events match these filters." : "No activity yet. Uploading a doc or creating a class will show up here."}</p>}
          </>
        );
      })()}

      {!VIEWS[view] && <p className="text-sm text-stone">Unknown view.</p>}
    </div>
  );
}
