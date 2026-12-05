"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useGet } from "@/lib/admin";
import { Card, PageHeader, Input, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

type Row = { email: string; name: string; batches: { _id: string; name: string }[]; classrooms: { _id: string; name: string }[] };

// Every student in the institution: batch rosters + classrooms run by institution teachers.
// Students are added through batches (and teachers' own classrooms).
export default function StudentsPage() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, loading } = useGet<{ students: Row[]; total: number }>(
    `/api/admin/students${search ? `?search=${encodeURIComponent(search)}` : ""}`
  );

  return (
    <>
      <PageHeader title="Students" sub="Everyone enrolled in your batches and your teachers' classrooms." />
      <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }} className="relative mb-4 max-w-sm">
        <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-9" />
      </form>
      <ErrorNote>{error}</ErrorNote>
      <Card>
        {loading ? <Spinner /> : !data?.students.length ? (
          <Empty>No students yet. Add them from a <Link href="/batches" className="text-brand underline">batch</Link>.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone uppercase tracking-wide">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Batches</th>
                <th className="px-5 py-3 font-medium">Teacher classrooms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.students.map((s) => (
                <tr key={s.email}>
                  <td className="px-5 py-3">
                    <p className="font-medium">{s.name || "—"}</p>
                    <p className="text-xs text-stone">{s.email}</p>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {s.batches.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge tone="brand">{b.name}</Badge></Link>)}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">{s.classrooms.map((c) => <Badge key={c._id}>{c.name}</Badge>)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {data && <p className="text-xs text-stone mt-3">{data.total} students</p>}
    </>
  );
}
