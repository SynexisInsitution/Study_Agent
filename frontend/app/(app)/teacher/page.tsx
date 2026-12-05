"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Users, FileText, Mic, Activity, School, Sparkles, MessageSquare, AlertTriangle, Trophy, TrendingUp, Plus, Upload, ClipboardList } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { errMsg } from "@/components/teacher/classrooms";
import { bandParts, type Band } from "@/components/teacher/bandParts";
import { LineChart, BarChart, Donut, PALETTE } from "@/components/teacher/charts";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import JoinWithCode from "@/components/JoinWithCode";

type Student = { email: string; name: string; classes: string[]; avgScore: number | null; vivas: number; chats: number; lastActive: string | null; delta: number | null; reasons?: string[] };
type Overview = {
  kpis: { classrooms: number; students: number; active7: number; docs: number; vivas: number; vivasThisWeek: number; vivasLastWeek: number; avgScore: number | null; assignments: number; chats: number };
  classrooms: { _id: string; name: string; description: string; students: number; avgScore: number | null; active7: number; completion: number; docs: number; trend: (number | null)[] }[];
  matrix: { topics: string[]; rows: { classroom: string; cells: (number | null)[] }[] };
  hardestTopics: { topic: string; score: number; answers: number }[];
  distribution: Band[];
  topStudents: Student[];
  improved: Student[];
  needsHelp: Student[];
  activity: { kind: "viva" | "chat"; email: string; name: string; doc: string; score?: number | null; title?: string; at: string }[];
  weeks: number;
  daily: { date: string; vivas: number; chats: number; active: number }[];
};

const href = (e: string) => `/teacher/students/${encodeURIComponent(e)}`;
const ago = (d?: string | null) => {
  if (!d) return "never";
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 6e4);
  return m < 60 ? `${Math.max(m, 1)}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};
// heat: low = rust, high = char, empty = line
const heat = (v: number | null) =>
  v == null ? { background: "var(--color-line)", color: "var(--color-stone)" }
  : { background: `color-mix(in srgb, var(--color-rust) ${Math.round(85 - v * 0.75)}%, var(--color-paper-2))`, color: v < 55 ? "var(--color-paper-2)" : "var(--color-char)" };

function Card({ title, icon, action, children, className = "" }: { title: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card flex flex-col min-w-0 ${className}`}>
      <header className="h-12 px-5 flex items-center justify-between">
        <h2 className="font-semibold text-[15px] flex items-center gap-2"><span className="text-rust">{icon}</span>{title}</h2>
        {action}
      </header>
      <div className="px-5 pb-5 flex-1 min-h-0">{children}</div>
    </section>
  );
}

function Spark({ data }: { data: (number | null)[] }) {
  const pts = data.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 2) return <div className="h-8 flex items-center text-[11px] text-stone font-label">no trend yet</div>;
  const W = 120, H = 32;
  const x = (i: number) => (i / (data.length - 1)) * W, y = (v: number) => H - (v / 100) * H;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-8" preserveAspectRatio="none" aria-hidden>
      <path d={pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} fill="none" className="stroke-rust" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Kpi({ label, value, sub, icon, delta, href, detail }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; delta?: number | null; href: string; detail?: React.ReactNode }) {
  const card = (
    <Link href={href} className="card p-4 flex flex-col gap-2 min-w-0 group transition hover:border-rust/40 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(28,26,23,0.08)]">
      <div className="flex items-center justify-between text-stone">
        <span className="text-xs font-medium truncate group-hover:text-rust">{label} <span className="opacity-0 group-hover:opacity-100 transition">→</span></span>
        <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center">{icon}</span>
      </div>
      <div className="flex items-end gap-2">
        <span className="font-label font-bold text-[28px] leading-none">{value}</span>
        {delta != null && delta !== 0 && (
          <span className={`font-label text-xs flex items-center ${delta > 0 ? "text-char" : "text-rust"}`}>
            {delta > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(delta)} vs last wk
          </span>
        )}
      </div>
      {sub && <span className="text-[11px] text-stone truncate">{sub}</span>}
    </Link>
  );
  if (!detail) return card;
  // Hover the card → list popover (pt-1 bridge keeps it open while moving in)
  return (
    <div className="relative group/kpi min-w-0">
      {card}
      <div role="tooltip" className="invisible opacity-0 group-hover/kpi:visible group-hover/kpi:opacity-100 transition absolute left-0 top-full z-30 pt-1 w-72">
        <div className="card p-3 max-h-72 overflow-y-auto shadow-[0_18px_40px_rgba(28,26,23,0.18)] text-sm">{detail}</div>
      </div>
    </div>
  );
}

const PER_PAGE = 5;
function HoverList({ title, items, empty }: { title: string; items: { key: string; label: string; sub?: string; more?: string[]; href: string }[] | null; empty: string }) {
  const [page, setPage] = useState(0);
  const pages = items ? Math.max(1, Math.ceil(items.length / PER_PAGE)) : 1;
  const p = Math.min(page, pages - 1);
  const shown = items ? items.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE) : [];
  return (
    <>
      <p className="font-label text-[10px] uppercase tracking-wider text-stone mb-1.5">{title}{items ? ` · ${items.length}` : ""}</p>
      {items === null ? <p className="text-xs text-stone">Loading…</p> : items.length ? (
        <>
          <ul className="space-y-0.5">
            {shown.map((x) => (
              <li key={x.key}>
                <Link href={x.href} className="block rounded px-1.5 py-1 -mx-1.5 hover:bg-paper hover:text-rust" title={[x.label, x.sub, ...(x.more || [])].filter(Boolean).join(" · ")}>
                  <span className="block truncate">{x.label}</span>
                  {(x.sub || x.more?.length) && (
                    <span className="flex items-center gap-1 text-[11px] text-stone min-w-0">
                      <span className="truncate">{x.sub}</span>
                      {!!x.more?.length && <span className="shrink-0 rounded bg-line px-1 font-label">+{x.more.length}</span>}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="mt-2 pt-2 border-t border-line flex items-center justify-between text-xs text-stone">
              <button onClick={() => setPage(p - 1)} disabled={p === 0} className="px-1.5 py-0.5 rounded hover:bg-paper hover:text-char disabled:opacity-30 cursor-pointer disabled:cursor-default">← Prev</button>
              <span className="font-label">{p + 1} / {pages}</span>
              <button onClick={() => setPage(p + 1)} disabled={p >= pages - 1} className="px-1.5 py-0.5 rounded hover:bg-paper hover:text-char disabled:opacity-30 cursor-pointer disabled:cursor-default">Next →</button>
            </div>
          )}
        </>
      ) : <p className="text-xs text-stone">{empty}</p>}
    </>
  );
}

function StudentLine({ s, right }: { s: Student; right: React.ReactNode }) {
  return (
    <li>
      <Link href={href(s.email)} className="flex items-center gap-3 py-2 px-2 -mx-2 rounded-lg hover:bg-paper group">
        <span className="w-8 h-8 shrink-0 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-xs">{(s.name || s.email)[0]?.toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm truncate group-hover:text-rust">{s.name || s.email}</span>
          <span className="block text-[11px] text-stone truncate">{s.classes.join(", ") || "Shared doc"}</span>
        </span>
        {right}
      </Link>
    </li>
  );
}

export default function TeacherHome() {
  const { can, independent, loading: policyLoading } = useTeacherPolicy();
  const [d, setD] = useState<Overview | null>(null);
  const [allStudents, setAllStudents] = useState<{ email: string; name: string; classes: string[] }[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    try { setTimeout(() => setName((JSON.parse(localStorage.getItem("user") || "{}").name || "").split(" ")[0]), 0); } catch {}
    api.get("/api/teacher/overview").then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load your dashboard")));
    // full student list, only for the Students card hover
    api.get("/api/teacher/overview", { params: { full: "1" } })
      .then((r) => setAllStudents((r.data.students || []).map((x: { email: string; name?: string; classes?: string[] }) => ({ email: x.email, name: x.name || "", classes: x.classes || [] }))))
      .catch(() => setAllStudents([]));
  }, []);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (error) return <div className="p-6"><p role="alert" className="border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} label="Loading dashboard" /></div>;

  const k = d.kpis;
  const maxDist = Math.max(1, ...d.distribution.map((b) => b.count));

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      {!policyLoading && independent && <JoinWithCode role="teacher" />}
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Teacher · Overview</p>
          <h1 className="font-label font-bold text-2xl tracking-tight mt-1">{greet}{name ? `, ${name}` : ""}.</h1>
          <p className="text-sm text-stone">
            {k.vivasThisWeek} vivas this week · {k.active7} of {k.students} students active · {d.needsHelp.length} need attention
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("classrooms.create") && <Link href="/teacher/classrooms/new" className="font-label text-xs inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper-2 px-3 py-2 hover:border-rust hover:text-rust"><Plus size={14} /> Classroom</Link>}
          <Link href="/teacher/docs/upload" className="font-label text-xs inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper-2 px-3 py-2 hover:border-rust hover:text-rust"><Upload size={14} /> Upload doc</Link>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi label="Avg score" href="/teacher/home/performance" value={k.avgScore == null ? "—" : `${k.avgScore}%`} sub="across all students" icon={<TrendingUp size={15} />} />
        <Kpi label="Students" href="/teacher/students" value={k.students} sub={`${k.active7} active this week`} icon={<Users size={15} />}
          detail={<HoverList title="Students" empty="No students yet." items={allStudents && allStudents.map((x) => ({ key: x.email, label: x.name || x.email, sub: [x.name ? x.email : "", x.classes[0] || ""].filter(Boolean).join(" · "), more: x.classes.slice(1), href: href(x.email) }))} />} />
        <Kpi label="Classrooms" href="/teacher/classrooms" value={k.classrooms} sub={`${k.assignments} assignments`} icon={<School size={15} />}
          detail={<HoverList title="Classrooms" empty="No classrooms yet." items={d.classrooms.map((c) => ({ key: c._id, label: c.name, sub: `${c.students} students · ${c.docs} docs`, href: `/teacher/classrooms/${c._id}` }))} />} />
        <Kpi label="Vivas this week" href="/teacher/home/activity" value={k.vivasThisWeek} sub={`${k.vivas} all time`} delta={k.vivasThisWeek - k.vivasLastWeek} icon={<Mic size={15} />} />
        <Kpi label="AI chats" href="/teacher/home/activity" value={k.chats} sub="by students on your docs" icon={<MessageSquare size={15} />} />
        <Kpi label="Docs" href="/teacher/docs" value={k.docs} sub="uploaded" icon={<FileText size={15} />} />
      </div>


      {/* Charts */}
      <div className="grid xl:grid-cols-2 gap-4">
        <Card title="Class learning curves" icon={<TrendingUp size={15} />} action={<span className="text-xs text-stone">avg viva score · last {d.weeks} weeks</span>}>
          <LineChart
            labels={Array.from({ length: d.weeks }, (_, i) => (i === d.weeks - 1 ? "This wk" : `W-${d.weeks - 1 - i}`))}
            series={d.classrooms.map((c, i) => ({ name: c.name, values: c.trend, color: PALETTE[i % PALETTE.length] }))}
          />
        </Card>
        <Card title="Engagement" icon={<Activity size={15} />} action={<span className="text-xs text-stone">last 14 days</span>}>
          <BarChart
            labels={d.daily.map((x) => new Date(x.date).toLocaleDateString(undefined, { day: "numeric", month: "short" }))}
            series={[
              { name: "Vivas", values: d.daily.map((x) => x.vivas), color: "#c4622d" },
              { name: "AI chats", values: d.daily.map((x) => x.chats), color: "#2f6f6a" },
            ]}
          />
        </Card>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        {/* Main column */}
        <div className="space-y-4 min-w-0">
          {/* Classroom cards */}
          <Card title="Classrooms" icon={<School size={15} />} action={<Link href="/teacher/classrooms" className="font-label text-[11px] text-rust hover:underline">All →</Link>}>
            {d.classrooms.length ? (
              <div className="grid sm:grid-cols-2 2xl:grid-cols-3 gap-3">
                {d.classrooms.map((c) => (
                  <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="group rounded-xl border border-line bg-paper/60 p-4 hover:border-rust/60 hover:bg-paper-2 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-label font-bold truncate group-hover:text-rust">{c.name}</p>
                        <p className="text-[11px] text-stone truncate">{c.description || `${c.docs} docs shared`}</p>
                      </div>
                      <span className={`font-label font-bold text-xl leading-none ${c.avgScore != null && c.avgScore < 50 ? "text-rust" : ""}`}>{c.avgScore == null ? "—" : `${c.avgScore}%`}</span>
                    </div>
                    <div className="mt-2"><Spark data={c.trend} /></div>
                    <div className="mt-2 grid grid-cols-3 gap-2 font-label text-[11px] text-stone">
                      <span><b className="text-char">{c.students}</b> students</span>
                      <span><b className="text-char">{c.active7}</b> active</span>
                      <span><b className="text-char">{c.completion}%</b> tried viva</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${c.completion}%` }} /></div>
                  </Link>
                ))}
              </div>
            ) : <p className="text-sm text-stone">No classrooms yet. {can("classrooms.create") && <Link href="/teacher/classrooms/new" className="text-rust">Create one →</Link>}</p>}
          </Card>

          <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
            {/* Class vs average score */}
            <Card title="Classrooms · average score" icon={<Sparkles size={15} />}>
              {d.classrooms.some((c) => c.avgScore != null) ? (
                <div className="space-y-3">
                  {[...d.classrooms].sort((x, y) => (y.avgScore ?? -1) - (x.avgScore ?? -1)).map((c) => {
                    const v = c.avgScore;
                    const tone = v == null ? "bg-line" : v >= 75 ? "bg-[#2f6f6a]" : v >= 50 ? "bg-[#d39b3a]" : "bg-rust";
                    return (
                      <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="group block" title={`${c.name}: ${v ?? "no vivas yet"}${v != null ? "%" : ""} · ${c.students} students · ${c.completion}% tried viva`}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="truncate group-hover:text-rust">{c.name}</span>
                          <span className="font-label text-xs text-stone shrink-0">{c.students} students · <b className="text-char">{v == null ? "—" : `${v}%`}</b></span>
                        </div>
                        <div className="h-2.5 rounded-full bg-paper mt-1.5 overflow-hidden"><div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${v ?? 0}%` }} /></div>
                      </Link>
                    );
                  })}
                  {k.avgScore != null && <p className="text-[11px] text-stone pt-1">Overall average <b className="text-char">{k.avgScore}%</b> · green ≥75, amber 50–74, rust &lt;50. Click a class to open it.</p>}
                </div>
              ) : <p className="text-sm text-stone">Fills in once students complete vivas on your docs.</p>}
            </Card>

            {/* Distribution + hardest topics */}
            <div className="space-y-4 min-w-0">
              <Card title="Score distribution" icon={<Activity size={15} />}>
                <Donut
                  center={k.avgScore == null ? "—" : `${k.avgScore}%`}
                  sub="avg"
                  parts={bandParts(d.distribution)}
                />
              </Card>
              <Card title="Hardest topics" icon={<AlertTriangle size={15} />}>
                {d.hardestTopics.length ? (
                  <ul className="space-y-2">
                    {d.hardestTopics.map((t) => (
                      <li key={t.topic} className="text-sm">
                        <div className="flex justify-between gap-2"><span className="truncate">{t.topic}</span><span className="font-label text-rust">{t.score}%</span></div>
                        <div className="h-1.5 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-rust" style={{ width: `${t.score}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-stone">No topic data yet.</p>}
              </Card>
            </div>
          </div>

          {/* Activity */}
          <Card title="Recent activity" icon={<Activity size={15} />}>
            {d.activity.length ? (
              <ul className="divide-y divide-line">
                {d.activity.map((a, i) => (
                  <li key={i}>
                    <Link href={href(a.email)} className="flex items-center gap-3 py-2 text-sm hover:text-rust">
                      <span className={`w-7 h-7 shrink-0 flex items-center justify-center border ${a.kind === "viva" ? "border-rust text-rust" : "border-line text-stone"}`}>
                        {a.kind === "viva" ? <Mic size={13} /> : <MessageSquare size={13} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        <b className="font-medium">{a.name}</b>{" "}
                        {a.kind === "viva" ? <>completed a viva on <span className="text-stone">{a.doc}</span></> : <>chatted about <span className="text-stone">{a.doc}</span></>}
                      </span>
                      {a.kind === "viva" && a.score != null && <span className={`font-label text-xs ${a.score < 50 ? "text-rust" : ""}`}>{a.score}%</span>}
                      <span className="font-label text-[11px] text-stone w-16 text-right">{ago(a.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-stone">No student activity yet.</p>}
          </Card>
        </div>

        {/* Right rail */}
        <div className="space-y-4 min-w-0">
          <Card title="Needs attention" icon={<AlertTriangle size={15} className="text-rust" />} action={<span className="font-label text-[11px] text-stone">{d.needsHelp.length}</span>}>
            {d.needsHelp.length ? (
              <ul>
                {d.needsHelp.map((s) => (
                  <StudentLine key={s.email} s={s} right={<span className="text-[10.5px] font-label text-rust text-right max-w-[110px] leading-tight">{s.reasons?.join(" · ")}</span>} />
                ))}
              </ul>
            ) : <p className="text-sm text-stone">Everyone is on track.</p>}
          </Card>
          <Card title="Top students" icon={<Trophy size={15} />}>
            {d.topStudents.length ? (
              <ul>{d.topStudents.map((s, i) => <StudentLine key={s.email} s={s} right={<span className="font-label text-sm"><span className="text-stone text-[11px] mr-1">#{i + 1}</span>{s.avgScore}%</span>} />)}</ul>
            ) : <p className="text-sm text-stone">Appears after the first vivas.</p>}
          </Card>
          <Card title="Most improved" icon={<TrendingUp size={15} />}>
            {d.improved.length ? (
              <ul>{d.improved.map((s) => <StudentLine key={s.email} s={s} right={<span className="font-label text-sm flex items-center"><ArrowUpRight size={13} />{s.delta}</span>} />)}</ul>
            ) : <p className="text-sm text-stone">Needs 2+ vivas per student.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
