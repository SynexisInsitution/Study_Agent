"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Users,
  FileText,
  Mic,
  Activity,
  School,
  Sparkles,
  MessageSquare,
  AlertTriangle,
  Trophy,
  TrendingUp,
  Plus,
  Upload,
} from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { errMsg } from "@/components/teacher/classrooms";
import { bandParts, type Band } from "@/components/teacher/bandParts";
import { LineChart, BarChart, Donut, PALETTE } from "@/components/teacher/charts";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import BlurText from "@/components/reactbits/BlurText";

type Student = {
  email: string;
  name: string;
  classes: string[];
  avgScore: number | null;
  vivas: number;
  chats: number;
  lastActive: string | null;
  delta: number | null;
  reasons?: string[];
};

type Overview = {
  kpis: {
    classrooms: number;
    students: number;
    active7: number;
    docs: number;
    vivas: number;
    vivasThisWeek: number;
    vivasLastWeek: number;
    avgScore: number | null;
    assignments: number;
    chats: number;
  };
  classrooms: {
    _id: string;
    name: string;
    description: string;
    students: number;
    avgScore: number | null;
    active7: number;
    completion: number;
    docs: number;
    trend: (number | null)[];
  }[];
  matrix: { topics: string[]; rows: { classroom: string; cells: (number | null)[] }[] };
  hardestTopics: { topic: string; score: number; answers: number }[];
  distribution: Band[];
  topStudents: Student[];
  improved: Student[];
  needsHelp: Student[];
  activity: {
    kind: "viva" | "chat";
    email: string;
    name: string;
    doc: string;
    score?: number | null;
    title?: string;
    at: string;
  }[];
  weeks: number;
  daily: { date: string; vivas: number; chats: number; active: number }[];
};

const href = (e: string) => `/teacher/students/${encodeURIComponent(e)}`;
const ago = (d?: string | null) => {
  if (!d) return "never";
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 6e4);
  return m < 60 ? `${Math.max(m, 1)}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};

function Card({
  title,
  icon,
  action,
  children,
  className = "",
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <SpotlightCard variant="surface" className={`flex flex-col min-w-0 ${className}`}>
      <header className="h-12 px-5 flex items-center justify-between border-b border-line/60">
        <h2 className="font-semibold text-[14px] tracking-tight text-char flex items-center gap-2">
          <span className="text-stone">{icon}</span>
          {title}
        </h2>
        {action}
      </header>
      <div className="p-5 flex-1 min-h-0">{children}</div>
    </SpotlightCard>
  );
}

function Spark({ data }: { data: (number | null)[] }) {
  const pts = data.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 2) {
    return <div className="h-7 flex items-center text-[11px] text-stone">No trend yet</div>;
  }
  const W = 120;
  const H = 28;
  const x = (i: number) => (i / (data.length - 1)) * W;
  const y = (v: number) => H - (v / 100) * H;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-7 cursor-pointer" preserveAspectRatio="none" aria-hidden>
      <path
        d={pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i)},${y(v)}`).join(" ")}
        fill="none"
        className="stroke-char"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Kpi({
  label,
  value,
  sub,
  icon,
  delta,
  href,
  detail,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  icon: React.ReactNode;
  delta?: number | null;
  href: string;
  detail?: React.ReactNode;
}) {
  const card = (
    <Link href={href} className="block group">
      <SpotlightCard
        variant="surface"
        className="p-4 flex flex-col gap-2.5 min-w-0 transition-transform duration-200 group-hover:-translate-y-0.5"
      >
        <div className="flex items-center justify-between text-stone">
          <span className="text-xs font-medium truncate group-hover:text-char transition-colors">
            {label} <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
          </span>
          <span className="w-8 h-8 rounded-xl border border-line bg-paper text-char flex items-center justify-center shrink-0">
            {icon}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-semibold text-[26px] leading-none tracking-tight tabular-nums text-char">
            {value}
          </span>
          {delta != null && delta !== 0 && (
            <span
              className={`text-[11px] font-medium inline-flex items-center ${
                delta > 0 ? "text-emerald-600" : "text-red-500"
              }`}
            >
              {delta > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              {Math.abs(delta)} vs last wk
            </span>
          )}
        </div>
        {sub && <span className="text-[11px] text-stone truncate">{sub}</span>}
      </SpotlightCard>
    </Link>
  );

  if (!detail) return card;
  return (
    <div className="relative group/kpi hover:z-40 min-w-0">
      {card}
      <div
        role="tooltip"
        className="invisible opacity-0 group-hover/kpi:visible group-hover/kpi:opacity-100 transition-all duration-150 absolute left-0 top-full z-50 pt-1.5 w-72"
      >
        <div className="rounded-2xl border border-line popover-solid p-3 shadow-[0_18px_40px_rgba(9,9,11,0.14)] text-sm">
          {detail}
        </div>
      </div>
    </div>
  );
}

const PER_PAGE = 5;
function HoverList({
  title,
  items,
  empty,
  server,
}: {
  title: string;
  items: { key: string; label: string; sub?: string; more?: string[]; href: string }[] | null;
  empty: string;
  server?: { page: number; pages: number; total: number; loading: boolean; onPage: (p: number) => void };
}) {
  const [page, setPage] = useState(0);
  const pages = server ? server.pages : items ? Math.max(1, Math.ceil(items.length / PER_PAGE)) : 1;
  const p = server ? server.page - 1 : Math.min(page, pages - 1);
  const shown = server ? (items || []) : items ? items.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE) : [];
  const totalCount = server ? server.total : items?.length;
  return (
    <>
      <p className="text-[10px] font-mono uppercase tracking-wider text-stone mb-1.5">
        {title}
        {totalCount != null ? ` · ${totalCount}` : ""}
      </p>
      {items === null || (server?.loading && !shown.length) ? (
        <p className="text-xs text-stone">Loading…</p>
      ) : shown.length ? (
        <>
          <ul className={`space-y-0.5 ${server?.loading ? "opacity-60 transition-opacity" : ""}`}>
            {shown.map((x) => (
              <li key={x.key}>
                <Link
                  href={x.href}
                  className="block rounded-lg px-2 py-1.5 -mx-1 hover:bg-line/40 transition-colors"
                  title={[x.label, x.sub, ...(x.more || [])].filter(Boolean).join(" · ")}
                >
                  <span className="block truncate text-char font-medium text-xs">{x.label}</span>
                  {(x.sub || x.more?.length) && (
                    <span className="flex items-center gap-1 text-[11px] text-stone min-w-0">
                      <span className="truncate">{x.sub}</span>
                      {!!x.more?.length && (
                        <span className="shrink-0 rounded bg-line px-1 text-[10px] font-mono">+{x.more.length}</span>
                      )}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="mt-2 pt-2 border-t border-line flex items-center justify-between text-xs text-stone">
              <button
                type="button"
                onClick={() => (server ? server.onPage(server.page - 1) : setPage(p - 1))}
                disabled={p === 0 || server?.loading}
                className="px-2 py-0.5 rounded-md hover:bg-line/40 hover:text-char disabled:opacity-30 cursor-pointer disabled:cursor-default"
              >
                ← Prev
              </button>
              <span className="font-mono text-[11px]">
                {p + 1} / {pages}
              </span>
              <button
                type="button"
                onClick={() => (server ? server.onPage(server.page + 1) : setPage(p + 1))}
                disabled={p >= pages - 1 || server?.loading}
                className="px-2 py-0.5 rounded-md hover:bg-line/40 hover:text-char disabled:opacity-30 cursor-pointer disabled:cursor-default"
              >
                Next →
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-stone">{empty}</p>
      )}
    </>
  );
}

function StudentLine({ s, right }: { s: Student; right: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href(s.email)}
        className="flex items-center gap-3 py-2 px-2 -mx-2 rounded-xl hover:bg-line/40 transition-colors group"
      >
        <span className="w-8 h-8 shrink-0 rounded-full border border-line bg-paper text-char flex items-center justify-center text-xs font-semibold">
          {(s.name || s.email)[0]?.toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium truncate text-char">{s.name || s.email}</span>
          <span className="block text-[11px] text-stone truncate">{s.classes.join(", ") || "Shared doc"}</span>
        </span>
        {right}
      </Link>
    </li>
  );
}

export default function TeacherHome() {
  const { can } = useTeacherPolicy();
  const [d, setD] = useState<Overview | null>(null);
  const [studentsPaged, setStudentsPaged] = useState<{
    items: { email: string; name: string; classes: string[] }[] | null;
    page: number;
    pages: number;
    total: number;
    loading: boolean;
  }>({ items: null, page: 1, pages: 1, total: 0, loading: false });
  const [error, setError] = useState("");
  const [name, setName] = useState("");

  const loadStudentsPage = (pageNum: number) => {
    setStudentsPaged((prev) => ({ ...prev, loading: true }));
    api
      .get("/api/teacher/students", { params: { page: pageNum, limit: PER_PAGE, sort: "name", dir: "1" } })
      .then((r) => {
        const pg = r.data.pagination || { page: pageNum, pages: 1, total: (r.data.students || []).length };
        setStudentsPaged({
          items: (r.data.students || []).map((x: { email: string; name?: string; classes?: string[] }) => ({
            email: x.email,
            name: x.name || "",
            classes: x.classes || [],
          })),
          page: pg.page,
          pages: pg.pages,
          total: pg.total,
          loading: false,
        });
      })
      .catch(() => setStudentsPaged((prev) => ({ ...prev, items: prev.items || [], loading: false })));
  };

  useEffect(() => {
    try {
      setTimeout(() => setName((JSON.parse(localStorage.getItem("user") || "{}").name || "").split(" ")[0]), 0);
    } catch {}
    api
      .get("/api/teacher/overview")
      .then((r) => setD(r.data))
      .catch((e) => setError(errMsg(e, "Couldn't load your dashboard")));
    const t = setTimeout(() => loadStudentsPage(1), 0);
    return () => clearTimeout(t);
  }, []);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (error) {
    return (
      <div className="p-6">
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 px-4 py-3 text-sm">
          {error}
        </p>
      </div>
    );
  }
  if (!d) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader size={48} label="Loading dashboard" />
      </div>
    );
  }

  const k = d.kpis;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5 font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-2 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-[0.16em] text-stone">
            Teacher · Overview
          </span>
          <BlurText
            text={`${greet}${name ? `, ${name}` : ""}.`}
            delay={45}
            animateBy="words"
            direction="bottom"
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-char mt-2"
          />
          <p className="text-sm text-stone mt-1">
            {k.vivasThisWeek} vivas this week · {k.active7} of {k.students} students active · {d.needsHelp.length} need attention
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("classrooms.create") && (
            <Link
              href="/teacher/classrooms/new"
              className="text-xs font-medium inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-2 px-4 py-2 text-char hover:border-char/30 transition-all"
            >
              <Plus size={14} /> Classroom
            </Link>
          )}
          <Link
            href="/teacher/docs/upload"
            className="text-xs font-semibold inline-flex items-center gap-1.5 rounded-full bg-rust text-paper-2 px-4 py-2 hover:bg-rust-dark transition-all"
          >
            <Upload size={14} /> Upload doc
          </Link>
        </div>
      </div>

      {/* KPI strip */}
      <AnimatedContent className="relative z-30">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          <Kpi
            label="Avg score"
            href="/teacher/home/performance"
            value={k.avgScore == null ? "—" : `${k.avgScore}%`}
            sub="across all students"
            icon={<TrendingUp size={15} />}
          />
          <Kpi
            label="Students"
            href="/teacher/students"
            value={k.students}
            sub={`${k.active7} active this week`}
            icon={<Users size={15} />}
            detail={
              <HoverList
                title="Students"
                empty="No students yet."
                server={{
                  page: studentsPaged.page,
                  pages: studentsPaged.pages,
                  total: studentsPaged.total || k.students,
                  loading: studentsPaged.loading,
                  onPage: loadStudentsPage,
                }}
                items={
                  studentsPaged.items &&
                  studentsPaged.items.map((x) => ({
                    key: x.email,
                    label: x.name || x.email,
                    sub: [x.name ? x.email : "", x.classes[0] || ""].filter(Boolean).join(" · "),
                    more: x.classes.slice(1),
                    href: href(x.email),
                  }))
                }
              />
            }
          />
          <Kpi
            label="Classrooms"
            href="/teacher/classrooms"
            value={k.classrooms}
            sub={`${k.assignments} assignments`}
            icon={<School size={15} />}
            detail={
              <HoverList
                title="Classrooms"
                empty="No classrooms yet."
                items={d.classrooms.map((c) => ({
                  key: c._id,
                  label: c.name,
                  sub: `${c.students} students · ${c.docs} docs`,
                  href: `/teacher/classrooms/${c._id}`,
                }))}
              />
            }
          />
          <Kpi
            label="Vivas this week"
            href="/teacher/home/activity"
            value={k.vivasThisWeek}
            sub={`${k.vivas} all time`}
            delta={k.vivasThisWeek - k.vivasLastWeek}
            icon={<Mic size={15} />}
          />
          <Kpi
            label="AI chats"
            href="/teacher/home/activity"
            value={k.chats}
            sub="by students on your docs"
            icon={<MessageSquare size={15} />}
          />
          <Kpi label="Docs" href="/teacher/docs" value={k.docs} sub="uploaded" icon={<FileText size={15} />} />
        </div>
      </AnimatedContent>

      {/* Charts */}
      <AnimatedContent delay={0.04}>
        <div className="grid xl:grid-cols-2 gap-4">
          <Card
            title="Class learning curves"
            icon={<TrendingUp size={15} />}
            action={<span className="text-xs text-stone">avg viva score · last {d.weeks} weeks</span>}
          >
            <LineChart
              labels={Array.from({ length: d.weeks }, (_, i) => (i === d.weeks - 1 ? "This wk" : `W-${d.weeks - 1 - i}`))}
              series={d.classrooms.map((c, i) => ({ name: c.name, values: c.trend, color: PALETTE[i % PALETTE.length] }))}
            />
          </Card>
          <Card title="Engagement" icon={<Activity size={15} />} action={<span className="text-xs text-stone">last 14 days</span>}>
            <BarChart
              labels={d.daily.map((x, i) => (i === 0 || i === 4 || i === 8 || i === d.daily.length - 1 ? new Date(`${x.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""))}
              series={[
                { name: "Vivas", values: d.daily.map((x) => x.vivas), color: "#18181b" },
                { name: "AI chats", values: d.daily.map((x) => x.chats), color: "#a1a1aa" },
              ]}
            />
          </Card>
        </div>
      </AnimatedContent>

      {/* Full-width horizontally scrollable Classrooms row */}
      <AnimatedContent delay={0.08}>
        <Card
          title="Classrooms"
          icon={<School size={15} />}
          action={
            <Link href="/teacher/classrooms" className="text-xs font-medium text-stone hover:text-char transition-colors">
              All classrooms →
            </Link>
          }
        >
          {d.classrooms.length ? (
            <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
              {d.classrooms.map((c) => {
                const nums = (c.trend || []).filter((v): v is number => v != null);
                const ptsDelta = nums.length >= 2 ? nums[nums.length - 1] - nums[0] : null;
                const badgeCls =
                  c.avgScore == null
                    ? "bg-line/60 text-stone"
                    : c.avgScore >= 80
                      ? "bg-emerald-500/12 text-emerald-600"
                      : c.avgScore >= 65
                        ? "bg-indigo-500/12 text-indigo-600"
                        : "bg-amber-500/15 text-amber-600";
                return (
                  <Link
                    key={c._id}
                    href={`/teacher/classrooms/${c._id}`}
                    className="group shrink-0 w-[260px] sm:w-[275px] snap-start rounded-xl border border-line bg-paper p-4 hover:border-char/30 hover:-translate-y-0.5 transition-all flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate text-char">{c.name}</p>
                        <p className="text-[11px] text-stone truncate mt-0.5">
                          {c.description || `${c.docs} docs shared`}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${badgeCls}`}>
                        {c.avgScore == null ? "—" : `${c.avgScore}%`}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <Spark data={c.trend} />
                      </div>
                      {ptsDelta != null && (
                        <span className={`shrink-0 text-[11px] font-medium tabular-nums ${ptsDelta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                          {ptsDelta >= 0 ? `+${ptsDelta}` : ptsDelta} pts 8w
                        </span>
                      )}
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-line grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-stone">
                      <span><b className="text-char font-medium tabular-nums">{c.students}</b> students</span>
                      <span className="text-right"><b className="text-char font-medium tabular-nums">{c.active7}</b> active 7d</span>
                      <span><b className="text-char font-medium tabular-nums">{c.completion}%</b> complete</span>
                      <span className="text-right"><b className="text-char font-medium tabular-nums">{c.docs}</b> docs</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-stone">
              No classrooms yet.{" "}
              {can("classrooms.create") && (
                <Link href="/teacher/classrooms/new" className="text-char underline underline-offset-4">
                  Create one →
                </Link>
              )}
            </p>
          )}
        </Card>
      </AnimatedContent>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        {/* Main column */}
        <div className="space-y-4 min-w-0">
          <AnimatedContent delay={0.1}>
            <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
              <Card title="Classrooms · average score" icon={<Sparkles size={15} />}>
                {d.classrooms.some((c) => c.avgScore != null) ? (
                  <div className="space-y-3">
                    {[...d.classrooms]
                      .sort((x, y) => (y.avgScore ?? -1) - (x.avgScore ?? -1))
                      .map((c) => {
                        const v = c.avgScore;
                        const tone =
                          v == null ? "bg-line" : v >= 75 ? "bg-emerald-500" : v >= 50 ? "bg-amber-500" : "bg-red-500";
                        return (
                          <Link
                            key={c._id}
                            href={`/teacher/classrooms/${c._id}`}
                            className="group block"
                            title={`${c.name}: ${v ?? "no vivas yet"}${v != null ? "%" : ""} · ${c.students} students · ${c.completion}% tried viva`}
                          >
                            <div className="flex justify-between gap-2 text-sm">
                              <span className="truncate font-medium text-char group-hover:underline">{c.name}</span>
                              <span className="text-xs text-stone shrink-0 tabular-nums">
                                {c.students} students · <b className="text-char">{v == null ? "—" : `${v}%`}</b>
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-line mt-1.5 overflow-hidden">
                              <div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${v ?? 0}%` }} />
                            </div>
                          </Link>
                        );
                      })}
                    {k.avgScore != null && (
                      <p className="text-[11px] text-stone pt-1">
                        Overall average <b className="text-char">{k.avgScore}%</b> · green ≥75, amber 50–74, red &lt;50.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-stone">Fills in once students complete vivas on your docs.</p>
                )}
              </Card>

              <div className="space-y-4 min-w-0">
                <Card title="Score distribution" icon={<Activity size={15} />}>
                  <Donut center={k.avgScore == null ? "—" : `${k.avgScore}%`} sub="avg" parts={bandParts(d.distribution)} />
                </Card>
                <Card title="Hardest topics" icon={<AlertTriangle size={15} />}>
                  {d.hardestTopics.length ? (
                    <ul className="space-y-2.5">
                      {d.hardestTopics.map((t) => (
                        <li key={t.topic} className="text-sm">
                          <div className="flex justify-between gap-2">
                            <span className="truncate text-char">{t.topic}</span>
                            <span className="font-mono text-xs text-stone tabular-nums">{t.score}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-line mt-1.5 overflow-hidden">
                            <div className="h-full rounded-full bg-char" style={{ width: `${t.score}%` }} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-stone">No topic data yet.</p>
                  )}
                </Card>
              </div>
            </div>
          </AnimatedContent>

          <AnimatedContent delay={0.12}>
            <Card title="Recent activity" icon={<Activity size={15} />}>
              {d.activity.length ? (
                <ul className="divide-y divide-line">
                  {d.activity.map((a, i) => (
                    <li key={i}>
                      <Link
                        href={href(a.email)}
                        className="flex items-center gap-3 py-2.5 text-sm hover:bg-line/30 px-2 -mx-2 rounded-lg transition-colors"
                      >
                        <span className="w-7 h-7 shrink-0 rounded-lg border border-line bg-paper flex items-center justify-center text-char">
                          {a.kind === "viva" ? <Mic size={13} /> : <MessageSquare size={13} />}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          <b className="font-medium text-char">{a.name}</b>{" "}
                          {a.kind === "viva" ? (
                            <>
                              completed a viva on <span className="text-stone">{a.doc}</span>
                            </>
                          ) : (
                            <>
                              chatted about <span className="text-stone">{a.doc}</span>
                            </>
                          )}
                        </span>
                        {a.kind === "viva" && a.score != null && (
                          <span className="font-mono text-xs text-char tabular-nums">{a.score}%</span>
                        )}
                        <span className="font-mono text-[11px] text-stone w-16 text-right">{ago(a.at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-stone">No student activity yet.</p>
              )}
            </Card>
          </AnimatedContent>
        </div>

        {/* Right rail */}
        <AnimatedContent delay={0.08} className="space-y-4 min-w-0">
          <Card
            title="Needs attention"
            icon={<AlertTriangle size={15} />}
            action={
              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-mono text-stone">
                {d.needsHelp.length}
              </span>
            }
          >
            {d.needsHelp.length ? (
              <ul>
                {d.needsHelp.map((s) => (
                  <StudentLine
                    key={s.email}
                    s={s}
                    right={
                      <span className="text-[11px] font-medium text-red-500 text-right max-w-[110px] leading-tight">
                        {s.reasons?.join(" · ")}
                      </span>
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone">Everyone is on track.</p>
            )}
          </Card>
          <Card title="Top students" icon={<Trophy size={15} />}>
            {d.topStudents.length ? (
              <ul>
                {d.topStudents.map((s, i) => (
                  <StudentLine
                    key={s.email}
                    s={s}
                    right={
                      <span className="text-sm font-semibold tabular-nums text-char">
                        <span className="text-stone text-[11px] font-normal mr-1">#{i + 1}</span>
                        {s.avgScore}%
                      </span>
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone">Appears after the first vivas.</p>
            )}
          </Card>
          <Card title="Most improved" icon={<TrendingUp size={15} />}>
            {d.improved.length ? (
              <ul>
                {d.improved.map((s) => (
                  <StudentLine
                    key={s.email}
                    s={s}
                    right={
                      <span className="text-sm font-medium text-emerald-600 flex items-center tabular-nums">
                        <ArrowUpRight size={13} />
                        {s.delta}
                      </span>
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone">Needs 2+ vivas per student.</p>
            )}
          </Card>
        </AnimatedContent>
      </div>
    </div>
  );
}
