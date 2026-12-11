"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { BookOpen, FileText, GraduationCap, Activity, BarChart3, TrendingUp, AlertTriangle } from "lucide-react";
import { useGet } from "@/lib/admin";
import { Badge, Card, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { BarChart, Donut, LineChart } from "@/components/charts";

type CourseDetail = {
  batch: { _id: string; name: string; code: string; year: string };
  course: {
    _id: string;
    subject: string;
    subjectCode: string;
    credits: number | null;
    hoursPerWeek: number | null;
    startDate: string | null;
    endDate: string | null;
    teacherId: string | null;
    teacherName: string | null;
    classroomId: string | null;
  };
  summary: { students: number; tested?: number; participationPct?: number; docs: number; vivas: number; avg: number | null };
  weeklyTrend?: { label: string; avg: number | null }[];
  daily?: { date: string; vivas: number; chats: number }[];
  weakTopics?: { topic: string; count: number }[];
  docs: { _id: string; fileName: string; uploadedAt: string }[];
  vivas: { _id: string; title: string; dueAt: string | null; createdAt: string }[];
  students: { email: string; name: string; vivas: number; avg: number | null; lastAt: string | null }[];
};

const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : null);

export default function CourseDetailPage() {
  const { id, subjectId } = useParams<{ id: string; subjectId: string }>();
  const { data, error, loading } = useGet<CourseDetail>(`/api/admin/batches/${id}/courses/${subjectId}`);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error || "Course not found"}</ErrorNote>;

  const { batch, course, summary, docs, vivas, students, weeklyTrend = [], daily = [], weakTopics = [] } = data;
  const maxWeak = Math.max(1, ...weakTopics.map((w) => w.count));

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Classes", href: "/batches" },
          { label: batch.name, href: `/batches/${batch._id}` },
          { label: "Courses", href: `/batches/${batch._id}?tab=teachers` },
          { label: course.subject },
        ]}
        title={course.subject}
        sub={[
          course.subjectCode,
          batch.name,
          course.credits != null ? `${course.credits} credits` : "",
          course.hoursPerWeek != null ? `${course.hoursPerWeek} h/wk` : "",
          course.startDate || course.endDate ? `${fmt(course.startDate) || "?"} – ${fmt(course.endDate) || "?"}` : "",
        ].filter(Boolean).join(" · ")}
        action={
          course.teacherId ? (
            <Link href={`/teachers/${course.teacherId}`} className="text-xs border border-line px-3 py-1.5 rounded hover:border-brand hover:text-brand">
              Teacher: {course.teacherName || "View"}
            </Link>
          ) : null
        }
      />

      {/* Subject-focused KPIs (no redundant student headcount card) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><FileText className="size-3.5" /> Shared docs</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.docs}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><BookOpen className="size-3.5" /> Vivas completed</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.vivas}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><GraduationCap className="size-3.5" /> Avg score</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.avg != null ? `${summary.avg}%` : "—"}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><Activity className="size-3.5" /> Participation</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.participationPct ?? 0}%</p></Card>
      </div>

      {/* Subject Analytics Graphs Row 1 */}
      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <TrendingUp className="size-4 text-brand" /> Viva score trend
            </h2>
            <span className="text-xs text-stone">last 8 weeks</span>
          </div>
          <LineChart
            labels={weeklyTrend.map((w) => w.label)}
            series={[{ name: "Avg score", values: weeklyTrend.map((w) => w.avg), color: "#4f46e5" }]}
            height={200}
          />
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
              <Activity className="size-4 text-brand" /> Engagement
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
            height={200}
          />
        </Card>
      </div>

      {/* Subject Analytics Graphs Row 2 */}
      <div className="grid lg:grid-cols-3 gap-4 mb-6">
        <Card className="p-5 space-y-4">
          <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
            <Activity className="size-4 text-brand" /> Score distribution
          </h2>
          <Donut
            center={summary.avg != null ? `${summary.avg}%` : "—"}
            sub="avg"
            parts={[
              { label: "85–100%", value: students.filter((s) => s.avg != null && s.avg >= 85).length, color: "#09090b" },
              { label: "70–84%", value: students.filter((s) => s.avg != null && s.avg >= 70 && s.avg < 85).length, color: "#0f766e" },
              { label: "50–69%", value: students.filter((s) => s.avg != null && s.avg >= 50 && s.avg < 70).length, color: "#4f46e5" },
              { label: "Below 50%", value: students.filter((s) => s.avg != null && s.avg < 50).length, color: "#71717a" },
            ]}
          />
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
            <AlertTriangle className="size-4 text-brand" /> Weakest topics
          </h2>
          {weakTopics.length ? (
            <div className="space-y-3">
              {weakTopics.map((w) => (
                <div key={w.topic}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-char truncate">{w.topic}</span>
                    <span className="font-mono text-stone tabular-nums shrink-0">{w.count} flags</span>
                  </div>
                  <div className="h-2 rounded-full bg-line overflow-hidden">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((w.count / maxWeak) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-stone">No weak topic flags yet.</p>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="font-label font-semibold text-sm inline-flex items-center gap-2">
            <BarChart3 className="size-4 text-brand" /> Top student scores
          </h2>
          {students.some((s) => s.avg != null) ? (
            <div className="space-y-3">
              {[...students]
                .filter((s) => s.avg != null)
                .sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0))
                .slice(0, 5)
                .map((s) => (
                  <Link key={s.email} href={`/students/${encodeURIComponent(s.email)}`} className="block group">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-char truncate group-hover:text-brand">
                        {s.name || s.email.split("@")[0]} <span className="text-stone font-normal">· {s.vivas} vivas</span>
                      </span>
                      <span className="font-mono text-char tabular-nums shrink-0">{s.avg}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-line overflow-hidden">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${s.avg ?? 0}%` }} />
                    </div>
                  </Link>
                ))}
            </div>
          ) : (
            <p className="text-xs text-stone">Appears once students complete vivas in this subject.</p>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line font-label font-semibold text-sm">Shared docs ({docs.length})</div>
          {!docs.length ? <p className="px-5 py-6 text-sm text-stone text-center">No docs shared in this course yet.</p> : (
            <ul className="divide-y divide-line">
              {docs.map((d) => (
                <li key={d._id} className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{d.fileName}</span>
                  <Badge>{fmt(d.uploadedAt)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line font-label font-semibold text-sm">Viva assignments ({vivas.length})</div>
          {!vivas.length ? <p className="px-5 py-6 text-sm text-stone text-center">No viva assignments yet.</p> : (
            <ul className="divide-y divide-line">
              {vivas.map((v) => (
                <li key={v._id} className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{v.title}</span>
                  {v.dueAt && <span className="text-xs text-stone shrink-0">Due {fmt(v.dueAt)}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
