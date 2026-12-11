"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users, FileText, Mic, ArrowRight, Building2 } from "lucide-react";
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
        <div className="grid md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-20 rounded bg-line/60" />
                  <div className="h-5 w-44 rounded bg-line" />
                  <div className="h-3 w-28 rounded bg-line/50" />
                </div>
                <div className="w-11 h-11 rounded-full bg-line/60 shrink-0" />
              </div>
              <div className="pt-3 border-t border-line flex justify-between">
                <div className="h-3 w-24 rounded bg-line/50" />
                <div className="h-3 w-10 rounded bg-line/50" />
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
          <div className="grid md:grid-cols-2 gap-4">
            {groupRounds(classes).map((c) => {
              const latest = c.rounds.length ? c.rounds[c.rounds.length - 1] : c; // open the furthest round
              return (
                <Link
                  key={c._id}
                  href={`/student/classrooms/${latest._id}`}
                  className="group card p-5 flex flex-col justify-between hover:-translate-y-0.5 transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone">
                        {c.institution ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-line/60 px-2 py-0.5 font-medium text-char">
                            <Building2 size={10} className="shrink-0" />
                            <span className="truncate">{c.institution}</span>
                          </span>
                        ) : (
                          <span className="rounded-md bg-line/60 px-2 py-0.5 font-medium text-char">Classroom</span>
                        )}
                        <span>{c.teacher}</span>
                        {c.rounds.length > 1 && (
                          <span className="rounded-full bg-rust/10 text-rust px-2 py-0.5 font-medium">
                            Round {latest.round}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-[15px] text-char truncate mt-2 group-hover:text-rust transition-colors">
                        {c.name}
                      </p>
                      {c.description && (
                        <p className="text-xs text-stone truncate mt-0.5">{c.description}</p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-stone">
                        <span className="inline-flex items-center gap-1"><Users size={12} /> {c.students}</span>
                        <span className="inline-flex items-center gap-1"><FileText size={12} /> {c.docsCount} docs</span>
                        <span className="inline-flex items-center gap-1"><Mic size={12} /> {c.assignmentsCount} tasks</span>
                        {c.pendingCount > 0 && (
                          <span className="text-rust font-medium">{c.pendingCount} pending</span>
                        )}
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-full border-2 border-rust/30 bg-rust/[0.06] flex items-center justify-center shrink-0 text-rust group-hover:bg-rust group-hover:text-paper-2 transition-colors">
                      <ArrowRight size={15} />
                    </div>
                  </div>

                  {c.rounds.length > 1 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {c.rounds.map((r, k) => (
                        <span key={r._id} className="inline-flex items-center gap-1.5">
                          {k > 0 && <ArrowRight size={11} className="text-stone" />}
                          <span
                            role="link"
                            tabIndex={0}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              router.push(`/student/classrooms/${r._id}`);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                router.push(`/student/classrooms/${r._id}`);
                              }
                            }}
                            className={`font-label text-[11px] rounded-full px-2 py-0.5 cursor-pointer border ${
                              r._id === latest._id ? "bg-char text-paper-2 border-char" : "border-rust/40 text-rust hover:bg-rust/10"
                            }`}
                          >
                            {r._id === latest._id ? "●" : "✓"} Round {r.round}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs">
                    <span className="text-stone font-medium">
                      {c.avgMarks != null ? (
                        <>Avg Marks: <b className="text-char tabular-nums">{c.avgMarks}%</b></>
                      ) : (
                        "No marks yet"
                      )}
                    </span>
                    <span className="font-medium text-char group-hover:text-rust">Open</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </AnimatedContent>
      )}
    </div>
  );
}
