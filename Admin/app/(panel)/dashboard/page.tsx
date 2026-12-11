"use client";

import Link from "next/link";
import { Users, GraduationCap, Layers, Mail, AlertTriangle, BookOpen, TrendingUp, Activity, BarChart3 } from "lucide-react";
import { useAdmin, useGet, useTeachers } from "@/lib/admin";
import { Card, PageHeader, Spinner, ErrorNote, Badge, Stat } from "@/components/ui";
import { LineChart, BarChart, Donut } from "@/components/charts";

type Overview = {
  stats: {
    teachers: number;
    students: number;
    groups: number;
    courses?: number;
    batches: number;
    pendingInvites: number;
    admins: number;
    batchesWithoutAdvisor: number;
    avgScore?: number | null;
    vivasTotal?: number;
  };
  daily?: { date: string; vivas: number; chats: number }[];
  weeklyTrend?: { label: string; avg: number | null }[];
  distribution?: { band: string; count: number }[];
  classBreakdown?: { _id: string; name: string; students: number; vivas: number; avgScore: number | null }[];
  recentBatches: { _id: string; name: string; groups: number; teachers: number; advisorId: string | null }[];
};

const BAND_COLORS = ["#4f46e5", "#71717a", "#a1a1aa", "#0f766e", "#09090b"];

export default function Dashboard() {
  const { me, can } = useAdmin();
  const { data, error, loading } = useGet<Overview>(can("dashboard.view") ? "/api/admin/overview" : null);
  const { nameOf } = useTeachers();

  if (!can("dashboard.view")) return <PageHeader title={`Welcome, ${me.user.name}`} sub="Use the sidebar to get started." />;
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const s = data.stats;

  const tiles = [
    { label: "Students", value: s.students, icon: GraduationCap, href: "/students" },
    { label: "Courses", value: s.courses ?? 0, icon: BookOpen, href: "/batches/courses" },
    { label: "Classes", value: s.batches, icon: Layers, href: "/batches" },
    { label: "Teachers", value: s.teachers, icon: Users, href: "/teachers" },
    { label: "Pending invites", value: s.pendingInvites, icon: Mail, href: "/teachers" },
  ];

  const weekly = data.weeklyTrend || [];
  const daily = data.daily || [];
  const distParts = (data.distribution || []).map((b, i) => ({
    label: b.band,
    value: b.count,
    color: BAND_COLORS[i % BAND_COLORS.length],
  }));
  const breakdown = data.classBreakdown || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={me.institution.name}
        sub={`Signed in as ${me.role.name}${s.vivasTotal ? ` · ${s.vivasTotal} completed vivas` : ""}`}
        crumbs={[{ label: "Admin" }, { label: "Overview" }]}
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <Stat key={label} label={label} value={value} icon={Icon} href={href} />
        ))}
      </div>

      {s.batchesWithoutAdvisor > 0 && (
        <Card className="p-4 flex items-center gap-3 border-amber-200 bg-amber-50">
          <AlertTriangle className="size-4 text-amber-700 shrink-0" />
          <p className="text-sm text-amber-900">
            {s.batchesWithoutAdvisor} batch{s.batchesWithoutAdvisor > 1 ? "es have" : " has"} no faculty advisor.{" "}
            <Link href="/batches" className="underline">Assign one</Link>
          </p>
        </Card>
      )}

      {/* Analytics graphs row 1 */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-sans font-semibold text-[15px] tracking-tight inline-flex items-center gap-2">
              <TrendingUp size={15} className="text-brand" /> Viva score trend
            </h2>
            <span className="text-xs text-stone">avg viva score · last 8 weeks</span>
          </div>
          <LineChart
            labels={weekly.map((w) => w.label)}
            series={[{ name: "Avg score", values: weekly.map((w) => w.avg), color: "#4f46e5" }]}
            height={210}
          />
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-sans font-semibold text-[15px] tracking-tight inline-flex items-center gap-2">
              <Activity size={15} className="text-brand" /> Engagement
            </h2>
            <span className="text-xs text-stone">last 14 days</span>
          </div>
          <BarChart
            labels={daily.map((x, i) =>
              i === 0 || i === 4 || i === 8 || i === daily.length - 1
                ? new Date(`${x.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                : ""
            )}
            series={[
              { name: "Vivas", values: daily.map((x) => x.vivas), color: "#4f46e5" },
              { name: "AI chats", values: daily.map((x) => x.chats), color: "#a1a1aa" },
            ]}
            height={210}
          />
        </Card>
      </div>

      {/* Analytics graphs row 2 */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-sans font-semibold text-[15px] tracking-tight inline-flex items-center gap-2">
              <Activity size={15} className="text-brand" /> Score distribution
            </h2>
            <span className="text-xs text-stone">across scoped students</span>
          </div>
          <Donut
            center={s.avgScore == null ? "—" : `${s.avgScore}%`}
            sub="avg"
            parts={distParts}
          />
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-sans font-semibold text-[15px] tracking-tight inline-flex items-center gap-2">
              <BarChart3 size={15} className="text-brand" /> Class performance
            </h2>
            <Link href="/batches" className="text-xs text-brand hover:underline">All classes →</Link>
          </div>
          {breakdown.length ? (
            <div className="space-y-3">
              {breakdown.map((b) => (
                <Link key={b._id} href={`/batches/${b._id}`} className="block group">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-char truncate group-hover:text-brand transition-colors">
                      {b.name} <span className="text-stone font-normal">· {b.students} students</span>
                    </span>
                    <span className="font-mono text-char tabular-nums shrink-0">
                      {b.avgScore == null ? "—" : `${b.avgScore}%`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-line overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand transition-all"
                      style={{ width: `${b.avgScore ?? 0}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone">No class data yet.</p>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-sans font-semibold text-[15px] tracking-tight">Recently updated classes</h2>
          <Link href="/batches" className="text-sm text-brand hover:underline">All classes →</Link>
        </div>
        {data.recentBatches.length === 0 ? (
          <p className="text-sm text-stone">No classes yet.</p>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
            {data.recentBatches.map((b) => (
              <Link
                key={b._id}
                href={`/batches/${b._id}`}
                className="group shrink-0 w-[260px] sm:w-[275px] snap-start rounded-xl border border-line bg-paper p-4 hover:border-brand/40 hover:-translate-y-0.5 transition-all flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate text-char group-hover:text-brand transition-colors">{b.name}</p>
                    <p className="text-[11px] text-stone truncate mt-0.5">
                      {b.advisorId ? `Advisor: ${nameOf(b.advisorId)}` : "No advisor assigned"}
                    </p>
                  </div>
                  {!b.advisorId && <Badge tone="warn">No advisor</Badge>}
                </div>
                <div className="mt-4 pt-2.5 border-t border-line grid grid-cols-2 gap-2 text-[11px] text-stone">
                  <span><b className="text-char font-medium tabular-nums">{b.groups}</b> groups</span>
                  <span className="text-right"><b className="text-char font-medium tabular-nums">{b.teachers}</b> teachers</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
