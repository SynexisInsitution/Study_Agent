"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Star, Users, Layers } from "lucide-react";
import api from "@/lib/axios/api";

type B = { _id: string; classroomId?: string | null; name: string; code: string; year: string; isAdvisor: boolean; advisor: string | null; groups: { _id: string }[]; studentCount: number; teachers: string[] };

/** Institution batches assigned to this teacher, shown inside Classes with an "Assigned by <college>" tag. */
export default function AssignedBatches({ q = "", onCount }: { q?: string; onCount?: (n: number) => void }) {
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);
  useEffect(() => { if (data) onCount?.(data.institution ? data.batches.length : 0); }, [data, onCount]);
  useEffect(() => { api.get("/api/teacher/batches").then((r) => setData(r.data)).catch(() => setData(null)); }, []);
  if (!data?.institution || !data.batches.length) return null;
  const list = data.batches.filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase()));
  if (!list.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Building2 size={15} className="text-rust" />
        <h2 className="font-label font-semibold">Assigned by {data.institution.name}</h2>
        <span className="text-xs text-stone">({list.length})</span>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {list.map((b) => (
          <Link key={b._id} href={b.classroomId ? `/teacher/classrooms/${b.classroomId}` : `/teacher/batches/${b._id}`} className="group card min-w-0 p-6 hover:border-rust transition-colors">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium max-w-full">
                <Building2 size={11} className="shrink-0" /><span className="truncate">Assigned by {data.institution!.name}</span>
              </span>
              {b.isAdvisor && <span className="inline-flex items-center gap-1 rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-0.5 text-[11px] font-medium"><Star size={11} /> Faculty advisor</span>}
            </div>
            <p className="font-semibold text-lg truncate mt-3 group-hover:text-rust">{b.name}</p>
            <p className="text-xs text-stone">{[b.code, b.year].filter(Boolean).join(" · ") || "Batch"}</p>
            <div className="mt-4 flex gap-4 font-label text-xs text-stone">
              <span className="inline-flex items-center gap-1.5"><Users size={13} /><b className="text-char">{b.studentCount}</b> students</span>
              <span className="inline-flex items-center gap-1.5"><Layers size={13} /><b className="text-char">{b.groups.length}</b> sections</span>
            </div>
            <p className="mt-3 text-xs text-stone truncate">{b.advisor ? `Advisor: ${b.advisor}` : "No advisor yet"}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
