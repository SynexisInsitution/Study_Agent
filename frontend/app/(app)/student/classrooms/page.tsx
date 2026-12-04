"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { School, Users, FileText, Mic, ArrowRight } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { STUDENT_CHANGED } from "@/components/student/StudentShell";

type Classroom = {
  _id: string;
  name: string;
  description: string;
  teacher: string;
  students: number;
  docsCount: number;
  assignmentsCount: number;
  pendingCount: number;
  avgMarks: number | null;
  round?: number | null; // set when the class is part of a round pipeline
};

const COLORS = ["#c4622d", "#2f6f6a", "#6b5ca5", "#d9a441", "#1c1a17"];

export default function StudentClassroomsPage() {
  const [classes, setClasses] = useState<Classroom[] | null>(null);

  const load = useCallback(() => {
    api.get("/api/student/overview")
      .then((r) => setClasses(r.data.classrooms || []))
      .catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(STUDENT_CHANGED, load);
    return () => window.removeEventListener(STUDENT_CHANGED, load);
  }, [load]);

  if (!classes) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading classes" /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Classes</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">My Classrooms</h1>
        <p className="text-stone text-sm mt-1">Open any classroom to view its stream, average marks, performance, and assigned docs.</p>
      </div>

      {classes.length === 0 ? (
        <div className="card p-10 text-center text-sm text-stone">
          You haven&apos;t joined any classrooms yet. Check your notification bell for invitations.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.map((c, i) => (
            <Link key={c._id} href={`/student/classrooms/${c._id}`} className="card overflow-hidden hover:border-rust/40 transition group flex flex-col">
              <div className="h-24 px-5 py-4 text-white flex flex-col justify-between" style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}cc)` }}>
                <p className="font-semibold text-lg truncate group-hover:underline">{c.name}</p>
                <p className="text-xs opacity-90 truncate">
                  {c.teacher}
                  {c.round ? <span className="ml-2 font-label rounded-full bg-white/20 px-2 py-0.5">Round {c.round}</span> : null}
                </p>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                {c.description ? <p className="text-xs text-stone line-clamp-2">{c.description}</p> : <p className="text-xs text-stone">Classroom</p>}
                <div className="space-y-2">
                  <div className="flex items-center gap-4 text-xs text-stone">
                    <span className="inline-flex items-center gap-1"><Users size={12} /> {c.students}</span>
                    <span className="inline-flex items-center gap-1"><FileText size={12} /> {c.docsCount} docs</span>
                    <span className="inline-flex items-center gap-1"><Mic size={12} /> {c.assignmentsCount} tasks</span>
                  </div>
                  <div className="pt-2 border-t border-line flex items-center justify-between text-xs">
                    <span className="font-label text-char">{c.avgMarks != null ? `Avg Marks: ${c.avgMarks}%` : "No marks yet"}</span>
                    <span className="text-rust inline-flex items-center gap-1 font-label">Open <ArrowRight size={12} /></span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
