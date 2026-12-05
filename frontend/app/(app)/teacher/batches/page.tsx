"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Layers, Users, Star } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty } from "@/components/teacher/classrooms";

type B = { _id: string; classroomId?: string | null; name: string; code: string; year: string; isAdvisor: boolean; advisor: string | null; groups: { _id: string; name: string; members: number }[]; studentCount: number; teachers: string[] };

// Institution batches the admin assigned this teacher to (teachers can't create these)
export default function AssignedBatchesPage() {
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);
  useEffect(() => { api.get("/api/teacher/batches").then((r) => setData(r.data)).catch(() => setData({ batches: [], institution: null })); }, []);
  if (!data) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "Assigned classes" }]}
        title="Assigned classes"
        sub={data.institution ? `Classes ${data.institution.name} assigned you to. Open one to see results for the whole class.` : "Classes come from your institution's admin panel."} />

      {!data.institution ? (
        <Empty title="You're teaching independently">Join an institution with its code (on your home page) to get assigned to its classes.</Empty>
      ) : !data.batches.length ? (
        <Empty title="No classes yet">Your institution hasn&apos;t assigned you to a class. Ask an admin to add you from the class&apos;s page.</Empty>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.batches.map((b) => (
            <Link key={b._id} href={b.classroomId ? `/teacher/classrooms/${b.classroomId}` : `/teacher/batches/${b._id}`} className="group card p-5 hover:border-rust transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-label font-bold text-lg truncate group-hover:text-rust">{b.name}</p>
                  <p className="text-xs text-stone">{[b.code, b.year].filter(Boolean).join(" · ") || "—"}</p>
                </div>
                {b.isAdvisor && <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap"><Star size={11} /> Advisor</span>}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 font-label text-xs text-stone">
                <span className="inline-flex items-center gap-1.5"><Users size={13} /><b className="text-char">{b.studentCount}</b> students</span>
                <span className="inline-flex items-center gap-1.5"><Layers size={13} /><b className="text-char">{b.groups.length}</b> sections</span>
              </div>
              <p className="mt-3 text-xs text-stone truncate">{b.advisor ? `Advisor: ${b.advisor}` : "No advisor"} · {b.teachers.length} teacher{b.teachers.length === 1 ? "" : "s"}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
