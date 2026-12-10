"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { School, Users, FileText, Mic, ArrowRight, Building2 } from "lucide-react";
import api from "@/lib/axios/api";
import { STUDENT_CHANGED } from "@/components/student/StudentShell";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import BlurText from "@/components/reactbits/BlurText";

type Classroom = {
  _id: string;
  name: string;
  description: string;
  teacher: string;
  institution?: string | null;
  students: number;
  docsCount: number;
  assignmentsCount: number;
  pendingCount: number;
  avgMarks: number | null;
  round?: number | null; // set when the class is part of a round pipeline
  pipelineId?: string | null;
};
type Card = Classroom & { rounds: Classroom[] };

/** One card per class: later rounds of the same class fold into its card as round chips. */
function groupRounds(list: Classroom[]): Card[] {
  const byPipe = new Map<string, Classroom[]>();
  const out: Card[] = [];
  for (const c of list) {
    if (!c.pipelineId) { out.push({ ...c, rounds: [] }); continue; }
    if (!byPipe.has(c.pipelineId)) byPipe.set(c.pipelineId, []);
    byPipe.get(c.pipelineId)!.push(c);
  }
  for (const rounds of byPipe.values()) {
    rounds.sort((a, b) => (a.round || 1) - (b.round || 1));
    // card = the class's name, but numbers (marks, tasks) of the furthest round reached
    out.push({ ...rounds[rounds.length - 1], name: rounds[0].name, description: rounds[0].description, rounds });
  }
  return out;
}

const COLORS = ["#09090b", "#18181b", "#312e81", "#0f766e", "#27272a"];

export default function StudentClassroomsPage() {
  const router = useRouter();
  const [classes, setClasses] = useState<Classroom[] | null>(null);

  const load = useCallback(() => {
    api.get("/api/student/overview", { headers: { "Cache-Control": "no-cache" } })
      .then((r) => setClasses(r.data.classrooms || []))
      .catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(STUDENT_CHANGED, load);
    return () => window.removeEventListener(STUDENT_CHANGED, load);
  }, [load]);

  if (!classes) {
    return (
      <div className="w-full px-5 lg:px-8 py-6 space-y-6 animate-pulse" aria-label="Loading classes">
        <div className="space-y-2">
          <div className="h-5 w-20 rounded-full bg-line/70" />
          <div className="h-8 w-48 rounded-lg bg-line" />
          <div className="h-3.5 w-80 max-w-full rounded bg-line/60" />
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card overflow-hidden">
              <div className="h-24 bg-line/60" />
              <div className="p-4 space-y-3">
                <div className="h-4 w-36 rounded bg-line" />
                <div className="h-3 w-24 rounded bg-line/60" />
                <div className="h-3 w-full rounded bg-line/50" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6 font-sans">
      <div>
        <span className="inline-flex items-center rounded-full border border-line bg-paper-2 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-[0.16em] text-rust">Classes</span>
        <BlurText
          text="My Classrooms"
          delay={45}
          animateBy="words"
          direction="bottom"
          className="text-3xl font-semibold tracking-tight text-char mt-2"
        />
        <p className="text-stone text-sm mt-1">Open any classroom to view its stream, average marks, performance, and assigned docs.</p>
      </div>

      {classes.length === 0 ? (
        <SpotlightCard variant="surface" className="p-10 text-center text-sm text-stone">
          You haven&apos;t joined any classrooms yet. Check your notification bell for invitations.
        </SpotlightCard>
      ) : (
        <AnimatedContent>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {groupRounds(classes).map((c, i) => {
              const latest = c.rounds.length ? c.rounds[c.rounds.length - 1] : c; // open the furthest round
              return (
              <Link key={c._id} href={`/student/classrooms/${latest._id}`} className="block group">
                <SpotlightCard variant="surface" className="h-full overflow-hidden transition-transform duration-200 group-hover:-translate-y-0.5 flex flex-col">
                  <div className="h-24 px-5 py-4 text-white flex flex-col justify-between rounded-t-2xl" style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}cc)` }}>
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <p className="font-semibold text-lg truncate group-hover:underline">{c.name}</p>
                  {c.institution && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium shrink-0 max-w-[45%]" title={c.institution}>
                      <Building2 size={10} className="shrink-0" />
                      <span className="truncate">{c.institution}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs opacity-90 truncate">
                  {c.teacher}
                  {c.rounds.length > 1 ? <span className="ml-2 font-label rounded-full bg-white/20 px-2 py-0.5">Round {latest.round}</span> : null}
                </p>
              </div>
              {c.rounds.length > 1 && (
                // Rounds of this class: each chip opens that round
                <div className="px-4 pt-3 flex flex-wrap items-center gap-1.5">
                  {c.rounds.map((r, k) => (
                    <span key={r._id} className="inline-flex items-center gap-1.5">
                      {k > 0 && <ArrowRight size={11} className="text-stone" />}
                      <span role="link" tabIndex={0}
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/student/classrooms/${r._id}`); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); router.push(`/student/classrooms/${r._id}`); } }}
                        className={`font-label text-[11px] rounded-full px-2 py-0.5 cursor-pointer border ${
                          r._id === latest._id ? "bg-char text-paper-2 border-char" : "border-rust/40 text-rust hover:bg-rust/10"
                        }`}>
                        {r._id === latest._id ? "●" : "✓"} Round {r.round}
                      </span>
                    </span>
                  ))}
                </div>
              )}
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
                </SpotlightCard>
              </Link>
              );
            })}
          </div>
        </AnimatedContent>
      )}
    </div>
  );
}
