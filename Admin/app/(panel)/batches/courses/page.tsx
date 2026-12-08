"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useAdmin, useDepartments, useGet, useTeachers, type Batch } from "@/lib/admin";
import { Badge, Card, Empty, ErrorNote, Input, PageHeader, Select, Spinner, Table } from "@/components/ui";

const fmt = (v?: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : null);

export default function CoursesPage() {
  const { me } = useAdmin();
  const isFa = me.role.key === "faculty_advisor";
  const isHod = me.role.key === "hod";
  const { data, error, loading } = useGet<{ batches: Batch[] }>("/api/admin/batches");
  const { departments } = useDepartments();
  const { nameOf } = useTeachers();
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  const courses = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.batches || [])
      .filter((b) => !deptFilter || (deptFilter === "__none" ? !b.departmentId : b.departmentId === deptFilter))
      .filter((b) => !batchFilter || b._id === batchFilter)
      .flatMap((b) =>
        (b.subjects || []).map((sub, i) => ({
          key: `${b._id}:${sub._id || i}`,
          batch: b,
          sub,
          teacherName: sub.teacherId ? nameOf(sub.teacherId) : "",
        }))
      )
      .filter(({ batch, sub, teacherName }) => {
        if (!s) return true;
        return (
          sub.subject.toLowerCase().includes(s) ||
          (sub.subjectCode || "").toLowerCase().includes(s) ||
          batch.name.toLowerCase().includes(s) ||
          teacherName.toLowerCase().includes(s)
        );
      });
  }, [data?.batches, deptFilter, batchFilter, q, nameOf]);

  return (
    <>
      <PageHeader
        title="All courses"
        sub={
          isFa
            ? "Courses assigned to your advised class(es)."
            : isHod
              ? "All courses across your department's classes."
              : "All courses assigned across your institution's classes."
        }
      />
      <ErrorNote>{error}</ErrorNote>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search course, code, class or teacher…" className="pl-9" />
        </div>
        {!isFa && (
          <div className="w-44 shrink-0">
            <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="py-1.5">
              <option value="">All departments</option>
              <option value="__none">No department</option>
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          </div>
        )}
        <div className="w-48 shrink-0">
          <Select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="py-1.5">
            <option value="">All classes</option>
            {(data?.batches || []).map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </Select>
        </div>
      </div>

      <Card>
        {loading ? (
          <Spinner />
        ) : !courses.length ? (
          <Empty>{(data?.batches || []).some((b) => b.subjects?.length) ? "No courses match." : "No courses assigned yet."}</Empty>
        ) : (
          <Table head={["Course", "Class", "Department", "Teacher", "Credits", "Hours/wk", "Duration"]}>
            {courses.map(({ key, batch, sub, teacherName }) => (
              <tr key={key} className="hover:bg-paper/50">
                <td className="px-5 py-3">
                  {sub._id ? (
                    <Link href={`/batches/${batch._id}/courses/${sub._id}`} className="font-medium hover:text-brand hover:underline">
                      {sub.subject}
                    </Link>
                  ) : (
                    <span className="font-medium">{sub.subject}</span>
                  )}
                  {sub.subjectCode && <p className="text-xs text-stone">{sub.subjectCode}</p>}
                </td>
                <td className="px-5 py-3">
                  <Link href={`/batches/${batch._id}`} className="hover:text-brand hover:underline font-medium">
                    {batch.name}
                  </Link>
                </td>
                <td className="px-5 py-3">
                  {batch.departmentName ? <Badge tone="brand">{batch.departmentName}</Badge> : <span className="text-stone text-xs">—</span>}
                </td>
                <td className="px-5 py-3">
                  {sub.teacherId ? (
                    <Link href={`/teachers/${sub.teacherId}`} className="text-brand hover:underline font-medium">
                      {teacherName}
                    </Link>
                  ) : (
                    <span className="text-xs text-stone">Not assigned</span>
                  )}
                </td>
                <td className="px-5 py-3 tabular-nums">{sub.credits ?? "—"}</td>
                <td className="px-5 py-3 tabular-nums">{sub.hoursPerWeek ?? "—"}</td>
                <td className="px-5 py-3 text-xs text-right">
                  {sub.startDate || sub.endDate ? `${fmt(sub.startDate) || "?"} – ${fmt(sub.endDate) || "?"}` : <span className="text-stone">—</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
