"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Mic, FilePen } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import StudentHomework from "@/components/student/StudentHomework";

type VivaItem = {
  _id: string;
  title: string;
  classroom: string;
  fileName?: string;
  sectionTitle?: string;
  dueAt: string | null;
  status: string;
  score: number | null;
  maxScore: number;
  pct: number | null;
};

export default function StudentAssignmentsPage() {
  const [vivas, setVivas] = useState<VivaItem[] | null>(null);

  useEffect(() => {
    api.get("/api/student/overview")
      .then((r) => setVivas((r.data.assignments || []).filter((a: { kind: string }) => a.kind === "viva")))
      .catch(() => setVivas([]));
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-10 py-8 space-y-8">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Assignments</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">All Assignments</h1>
        <p className="text-stone text-sm mt-1">Submit written homework and track assigned voice vivas.</p>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><FilePen size={16} className="text-rust" /> Written Homework</h2>
        <StudentHomework />
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><Mic size={16} className="text-[#6b5ca5]" /> Voice Vivas</h2>
        {vivas === null ? (
          <div className="py-8 flex justify-center"><Loader size={28} /></div>
        ) : vivas.length === 0 ? (
          <div className="card p-6 text-sm text-stone flex items-center gap-2"><ClipboardList size={15} /> No voice vivas assigned yet.</div>
        ) : (
          <div className="card divide-y divide-line">
            {vivas.map((v) => (
              <div key={v._id} className="p-4 flex items-center gap-3 text-sm">
                <span className="w-9 h-9 rounded-xl bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center shrink-0"><Mic size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{v.title}</p>
                  <p className="text-xs text-stone truncate">
                    {v.classroom}{v.fileName ? ` · ${v.fileName}` : ""}{v.sectionTitle ? ` · ${v.sectionTitle}` : ""}
                    {v.dueAt ? ` · due ${new Date(v.dueAt).toLocaleDateString()}` : ""}
                  </p>
                </div>
                {v.pct != null ? (
                  <span className="font-label text-xs px-2.5 py-1 rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a]">
                    {v.score}/{v.maxScore} ({v.pct}%)
                  </span>
                ) : (
                  <span className="font-label text-[11px] uppercase tracking-wider text-rust">{v.status}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
