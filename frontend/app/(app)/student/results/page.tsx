"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Award, FilePen, Mic, BarChart3, CheckCircle2, Play } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import BlurText from "@/components/reactbits/BlurText";

type Tab = "all" | "homework" | "vivas" | "topics";

type Summary = {
  overallAvg: number | null;
  homeworkAvg: number | null;
  vivaAvg: number | null;
  gradedHomework: number;
  totalHomework: number;
  completedVivas: number;
};

type HomeworkResult = {
  _id: string; title: string; classroom: string; teacher: string;
  maxMarks: number; marks: number | null; pct: number | null;
  feedback: string; status: string; submittedAt: string | null; gradedAt: string | null;
};

type VivaResult = {
  sessionId: string; assignmentId: string | null; title: string; fileName: string;
  sectionTitle: string; classroom: string; difficulty: string; status: string;
  totalScore: number; maxScore: number; pct: number | null;
  summary: string; strengths: string[]; weakTopics: string[]; completedAt: string | null;
};

type TopicResult = { topic: string; fileName: string; avgPct: number | null; attempts: number };

export default function StudentResultsPage() {
  const [tab, setTab] = useState<Tab>("all");
  const [data, setData] = useState<{ summary: Summary; homework: HomeworkResult[]; vivas: VivaResult[]; topics: TopicResult[] } | null>(null);

  useEffect(() => {
    api.get("/api/student/results")
      .then((r) => setData(r.data))
      .catch(() => setData({
        summary: { overallAvg: null, homeworkAvg: null, vivaAvg: null, gradedHomework: 0, totalHomework: 0, completedVivas: 0 },
        homework: [],
        vivas: [],
        topics: [],
      }));
  }, []);

  if (!data) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading results" /></div>;

  const { summary, homework, vivas, topics } = data;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6 font-sans">
      <div>
        <span className="inline-flex items-center rounded-full border border-line bg-paper-2 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-[0.16em] text-rust">Results</span>
        <BlurText
          text="Marks & Performance"
          delay={45}
          animateBy="words"
          direction="bottom"
          className="text-3xl font-semibold tracking-tight text-char mt-2"
        />
        <p className="text-stone text-sm mt-1">Your grades, teacher feedback, viva scores, and topic mastery.</p>
      </div>

      {/* Summary KPIs */}
      <AnimatedContent>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SpotlightCard variant="surface" className="p-4">
            <p className="text-xs text-stone">Overall Average</p>
            <p className="font-semibold tabular-nums text-3xl mt-2 text-rust">{summary.overallAvg != null ? `${summary.overallAvg}%` : "—"}</p>
            <p className="text-[11px] text-stone mt-1">Combined score</p>
          </SpotlightCard>
          <SpotlightCard variant="surface" className="p-4">
            <p className="text-xs text-stone">Written Homework Avg</p>
            <p className="font-semibold tabular-nums text-3xl mt-2 text-char">{summary.homeworkAvg != null ? `${summary.homeworkAvg}%` : "—"}</p>
            <p className="text-[11px] text-stone mt-1">{summary.gradedHomework}/{summary.totalHomework} graded</p>
          </SpotlightCard>
          <SpotlightCard variant="surface" className="p-4">
            <p className="text-xs text-stone">Voice Viva Avg</p>
            <p className="font-semibold tabular-nums text-3xl mt-2 text-char">{summary.vivaAvg != null ? `${summary.vivaAvg}%` : "—"}</p>
            <p className="text-[11px] text-stone mt-1">{summary.completedVivas} completed</p>
          </SpotlightCard>
          <SpotlightCard variant="surface" className="p-4">
            <p className="text-xs text-stone">Topics Assessed</p>
            <p className="font-semibold tabular-nums text-3xl mt-2 text-char">{topics.length}</p>
            <p className="text-[11px] text-stone mt-1">From viva evaluations</p>
          </SpotlightCard>
        </div>
      </AnimatedContent>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {([
          ["all", "All Results", Award],
          ["homework", `Written Homework (${homework.length})`, FilePen],
          ["vivas", `Voice Vivas (${vivas.length})`, Mic],
          ["topics", `Topic Mastery (${topics.length})`, BarChart3],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`font-label text-xs px-3.5 py-2 rounded-lg inline-flex items-center gap-2 cursor-pointer transition ${
              tab === k ? "bg-rust text-white" : "border border-line bg-paper-2 text-char hover:border-rust"
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* Written Homework Marks */}
      {(tab === "all" || tab === "homework") && (
        <section className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><FilePen size={16} className="text-rust" /> Written Homework Marks</h2>
          <div className="card divide-y divide-line">
            {homework.length === 0 ? (
              <p className="p-6 text-sm text-stone">No written homework assigned yet.</p>
            ) : (
              homework.map((h) => (
                <div key={h._id} className="p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm">{h.title}</p>
                    <p className="text-xs text-stone mt-0.5">{h.classroom} · {h.teacher}</p>
                    {h.feedback && <p className="text-xs bg-paper border border-line rounded-lg px-3 py-2 mt-2">Feedback: {h.feedback}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    {h.pct != null ? (
                      <span className="inline-flex items-center gap-1 font-label text-xs rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-1">
                        <CheckCircle2 size={12} /> {h.marks}/{h.maxMarks} ({h.pct}%)
                      </span>
                    ) : (
                      <span className="font-label text-[11px] px-2.5 py-1 rounded-full bg-rust/10 text-rust">{h.status}</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Voice Viva Results */}
      {(tab === "all" || tab === "vivas") && (
        <section className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><Mic size={16} className="text-[#6b5ca5]" /> Voice Viva Results</h2>
          <div className="card divide-y divide-line">
            {vivas.length === 0 ? (
              <p className="p-6 text-sm text-stone">No voice viva attempts yet.</p>
            ) : (
              vivas.map((v) => (
                <div key={v.sessionId} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-medium text-sm">{v.title}</p>
                      <p className="text-xs text-stone">{v.classroom} · {v.fileName}{v.sectionTitle ? ` · ${v.sectionTitle}` : ""} · {v.difficulty}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {v.pct != null ? (
                        <>
                          <span className="font-label text-xs rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-1">
                            {v.totalScore}/{v.maxScore} ({v.pct}%)
                          </span>
                          <Link href={`/student/vivas/${v.sessionId}/report`} className="font-label text-xs rounded-lg border border-line bg-paper px-3 py-1.5 hover:border-rust hover:text-rust">
                            View Report
                          </Link>
                        </>
                      ) : (
                        <>
                          <span className="font-label text-[11px] px-2.5 py-1 rounded-full bg-rust/10 text-rust">{v.status}</span>
                          <Link href={`/student/vivas/${v.sessionId}`} className="font-label text-xs rounded-lg bg-[#6b5ca5] text-white px-3 py-1.5 inline-flex items-center gap-1 hover:opacity-90">
                            <Play size={12} /> Resume
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                  {v.summary && <p className="text-xs text-stone bg-paper border border-line rounded-lg px-3 py-2">{v.summary}</p>}
                  {(v.strengths.length > 0 || v.weakTopics.length > 0) && (
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {v.strengths.map((s, i) => <span key={i} className="px-2 py-0.5 rounded bg-[#2f6f6a]/10 text-[#2f6f6a]">+ {s}</span>)}
                      {v.weakTopics.map((w, i) => <span key={i} className="px-2 py-0.5 rounded bg-rust/10 text-rust">Review: {w}</span>)}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Topic Mastery */}
      {(tab === "all" || tab === "topics") && (
        <section className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><BarChart3 size={16} className="text-rust" /> Topic Mastery</h2>
          <div className="card divide-y divide-line">
            {topics.length === 0 ? (
              <p className="p-6 text-sm text-stone">Complete a voice viva to see topic-by-topic mastery.</p>
            ) : (
              topics.map((t, i) => (
                <div key={`${t.topic}-${i}`} className="p-4 flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{t.topic}</p>
                    <p className="text-xs text-stone truncate">{t.fileName} · {t.attempts} question{t.attempts === 1 ? "" : "s"}</p>
                  </div>
                  <div className="w-32 h-2 rounded-full bg-line overflow-hidden shrink-0">
                    <div className="h-full bg-rust" style={{ width: `${t.avgPct ?? 0}%` }} />
                  </div>
                  <span className="font-label text-xs w-10 text-right shrink-0">{t.avgPct ?? 0}%</span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
