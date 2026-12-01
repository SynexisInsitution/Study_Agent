"use client";

// Classroom analytics views (Overview, Assignments, Usage) fed by
// GET /api/teacher/classrooms/:id/overview.

import Link from "next/link";
import { Users, TrendingUp, Mic, MessageSquare, Target, CheckCircle2, AlertTriangle, Trophy, FileText, Activity } from "lucide-react";
import { LineChart, BarChart, Donut } from "./charts";
import { Empty } from "./classrooms";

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
  docs: { _id: string; fileName: string; students: number; topics: number; testedTopics: number; coverage: number; avgScore: number | null; vivas: number; chats: number }[];
  assignments: { _id: string; title: string; doc: string; section: string; difficulty: string; assignedAt: string; target: number; completed: number; avgScore: number | null; pending: { email: string; name: string }[]; wholeClass?: boolean; groups?: { _id: string; name: string }[] }[];
  trend: (number | null)[]; weeks: number;
  daily: { date: string; vivas: number; chats: number }[];
  distribution: { band: string; count: number }[];
  statusCount: Record<string, number>;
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
    <section className={`card flex flex-col min-w-0 ${className}`}>
      <header className="h-12 px-5 flex items-center justify-between">
        <h3 className="font-semibold text-[15px] flex items-center gap-2"><span className="text-rust">{icon}</span>{title}</h3>
        {action}
      </header>
      <div className="px-5 pb-5 flex-1">{children}</div>
    </section>
  );
}

function Kpi({ label, value, sub, icon }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode }) {
  return (
    <div className="card p-4 min-w-0">
      <div className="flex items-center justify-between text-stone">
        <span className="text-xs font-medium truncate">{label}</span>
        <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center">{icon}</span>
      </div>
      <p className="font-label font-bold text-[26px] leading-none mt-2">{value}</p>
      {sub && <p className="text-[11px] text-stone mt-1.5 truncate">{sub}</p>}
    </div>
  );
}

export function Avatar({ s, size = 32 }: { s: { name: string; email: string; picture?: string | null }; size?: number }) {
  return s.picture ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.picture} alt="" referrerPolicy="no-referrer" className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />
  ) : (
    <span className="rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs shrink-0" style={{ width: size, height: size }}>
      {(s.name || s.email)[0]?.toUpperCase()}
    </span>
  );
}

export function ClassOverviewTab({ d }: { d: ClassOverview }) {
  const k = d.kpis;
  const needs = d.students.filter((s) => s.status === "struggling" || s.status === "inactive" || s.status === "never_active");
  const top = d.students.filter((s) => s.rank).sort((a, b) => (a.rank! - b.rank!)).slice(0, 5);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi label="Class average" value={k.avgScore == null ? "—" : `${k.avgScore}%`} sub={`${k.triedViva} of ${k.students} tested`} icon={<TrendingUp size={15} />} />
        <Kpi label="Students" value={k.students} sub={`${k.joined} signed up · ${k.active7} active this week`} icon={<Users size={15} />} />
        <Kpi label="Syllabus coverage" value={k.coverage == null ? "—" : `${k.coverage}%`} sub="avg of open topics tested" icon={<Target size={15} />} />
        <Kpi label="Key points covered" value={k.keyPoints == null ? "—" : `${k.keyPoints}%`} sub="in viva answers" icon={<CheckCircle2 size={15} />} />
        <Kpi label="Vivas" value={k.vivas} sub={`${k.assignments} assignments`} icon={<Mic size={15} />} />
        <Kpi label="AI chats" value={k.chats} sub={`${k.questionsAsked} questions asked`} icon={<MessageSquare size={15} />} />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <Panel title="Class learning curve" icon={<TrendingUp size={15} />} action={<span className="text-xs text-stone">weekly avg · {d.weeks} weeks</span>}>
          <LineChart labels={Array.from({ length: d.weeks }, (_, i) => (i === d.weeks - 1 ? "This wk" : `W-${d.weeks - 1 - i}`))} series={[{ name: "Class average", values: d.trend }]} height={200} />
        </Panel>
        <Panel title="Student status" icon={<Activity size={15} />}>
          <Donut center={k.students} sub="students" size={140} parts={(Object.keys(STATUS) as ClassStudent["status"][]).map((s, i) => ({
            label: STATUS[s].label, value: d.statusCount[s] || 0, color: ["#2f6f6a", "#c4622d", "#d9a441", "#b9b2a8", "#8a8178"][i],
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
        <Panel title="Students × topics" icon={<Target size={15} />} action={<span className="text-xs text-stone">avg viva score</span>}>
          {d.heatmap.topics.length ? (
            <div className="overflow-x-auto">
              <table className="border-separate border-spacing-1 text-xs w-full">
                <thead>
                  <tr>
                    <th />
                    {d.heatmap.topics.map((t) => <th key={t} className="font-normal text-stone text-left align-bottom px-1 max-w-[90px]"><span className="line-clamp-2" title={t}>{t}</span></th>)}
                  </tr>
                </thead>
                <tbody>
                  {d.heatmap.rows.map((r) => (
                    <tr key={r.email}>
                      <td className="pr-2 whitespace-nowrap"><Link href={sHref(r.email)} className="hover:text-rust">{r.name}</Link></td>
                      {r.cells.map((v, i) => <td key={i} className="h-8 min-w-[42px] rounded-md text-center font-label font-semibold" style={heat(v)} title={`${r.name} · ${d.heatmap.topics[i]}: ${v ?? "not tested"}`}>{v ?? "·"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-stone">Fills in once students in this class complete vivas.</p>}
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
          series={[{ name: "Vivas", values: d.daily.map((x) => x.vivas), color: "#c4622d" }, { name: "AI chats", values: d.daily.map((x) => x.chats), color: "#2f6f6a" }]} />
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
