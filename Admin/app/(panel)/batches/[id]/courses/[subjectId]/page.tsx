"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, FileText, GraduationCap, Users } from "lucide-react";
import { useGet } from "@/lib/admin";
import { Badge, Card, Empty, ErrorNote, PageHeader, Spinner, Table } from "@/components/ui";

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
  summary: { students: number; docs: number; vivas: number; avg: number | null };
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

  const { batch, course, summary, docs, vivas, students } = data;

  return (
    <>
      <div className="mb-3">
        <Link href={`/batches/${batch._id}?tab=teachers`} className="inline-flex items-center gap-1.5 text-xs text-stone hover:text-brand">
          <ArrowLeft className="size-3.5" /> Back to {batch.name}
        </Link>
      </div>

      <PageHeader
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><Users className="size-3.5" /> Students</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.students}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><FileText className="size-3.5" /> Shared docs</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.docs}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><BookOpen className="size-3.5" /> Vivas completed</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.vivas}</p></Card>
        <Card className="p-4"><p className="text-xs text-stone flex items-center gap-1.5"><GraduationCap className="size-3.5" /> Avg score</p><p className="text-2xl font-semibold mt-1 tabular-nums">{summary.avg != null ? `${summary.avg}%` : "—"}</p></Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line font-label font-semibold text-sm">Students ({students.length})</div>
          {!students.length ? <Empty>No students in this class yet.</Empty> : (
            <Table head={["Student", "Vivas", "Avg score"]}>
              {students.map((s) => (
                <tr key={s.email} className="hover:bg-paper/50">
                  <td className="px-5 py-3">
                    <Link href={`/students/${encodeURIComponent(s.email)}`} className="font-medium hover:text-brand">{s.name || s.email.split("@")[0]}</Link>
                    <p className="text-xs text-stone">{s.email}</p>
                  </td>
                  <td className="px-5 py-3 tabular-nums">{s.vivas}</td>
                  <td className="px-5 py-3 tabular-nums font-medium text-right">{s.avg != null ? `${s.avg}%` : "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>

        <div className="space-y-4">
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
      </div>
    </>
  );
}
