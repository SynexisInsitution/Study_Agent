"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, XCircle, Clock, Timer, Target, ShieldAlert, Mic, FileText, School, ChevronRight, BookOpen, Quote, Lightbulb, TrendingUp, Trophy, AlertTriangle, X } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, errMsg } from "@/components/teacher/classrooms";
import { BarChart, Donut, LineChart } from "@/components/teacher/charts";

type Q = {
  index: number; topic: string; question: string; transcript: string | null; words: number; score: number | null; verdict: string | null; feedback: string | null;
  coveredPoints: string[]; missingPoints: string[]; keyPoints: string[]; referenceAnswer: string; sourceExcerpt: string; answeredAt: string | null; secondsTaken: number | null;
};
type Data = {
  viva: { _id: string; status: string; difficulty: string; answerTimeSec: number; startedAt: string; completedAt: string | null; durationSec: number | null; score: number | null; totalScore: number; maxScore: number; integrity: { tabSwitches: number; fullscreenExits: number }; activityLog?: { text: string; at: string }[]; report: { summary?: string; strengths?: string[]; weakTopics?: string[]; nextSteps?: string[] } };
  student: { email: string; name: string; picture: string | null; classes: { _id: string; name: string }[] };
  doc: { _id: string; fileName: string; section: { title: string; pages: string } | null };
  assignment: { _id: string; title: string; difficulty: string; count: number; answerTimeSec: number; section: string } | null;
  stats: { questions: number; answered: number; keyPoints: { covered: number; missed: number; coverage: number | null }; avgAnswerSec: number | null; avgWords: number | null; verdicts: Record<string, number> };
  topics: { topic: string; score: number; questions: number }[];
  questions: Q[];
  history: { _id: string; score: number | null; date: string; current: boolean }[];
  peers: { count: number; avg: number | null; rank: number | null } | null;
};

const mmss = (s?: number | null) => (s == null ? "—" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const tone = (v: number | null) => (v == null ? "text-stone" : v >= 80 ? "text-[#2f6f6a]" : v >= 50 ? "text-[#8a6417]" : "text-rust");
const pill = (v: number | null) => (v == null ? "bg-line text-stone" : v >= 80 ? "bg-[#2f6f6a]/12 text-[#2f6f6a]" : v >= 50 ? "bg-[#d9a441]/20 text-[#8a6417]" : "bg-rust/12 text-rust");

function Tile({ label, value, sub, icon, hover, hoverAlign = "left", onClick }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; hover?: React.ReactNode; hoverAlign?: "left" | "right"; onClick?: () => void }) {
  return (
    <div
      tabIndex={hover || onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } : undefined}
      role={onClick ? "button" : undefined}
      className={`card p-4 min-w-0 relative group outline-none ${onClick ? "cursor-pointer hover:border-rust/40 focus:border-rust/40" : hover ? "cursor-help hover:border-rust/40 focus:border-rust/40" : ""}`}
    >
      {hover && (
        <div role="tooltip" className={`invisible opacity-0 translate-y-1 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus:visible group-focus:opacity-100 group-focus:translate-y-0 transition
          absolute ${hoverAlign === "right" ? "right-0" : "left-0"} top-full mt-2 z-50 w-[min(420px,90vw)] max-h-80 overflow-y-auto card popover-solid p-4 shadow-[0_18px_40px_rgba(28,26,23,0.18)] text-sm`}>
          {hover}
        </div>
      )}
      <div className="flex items-center justify-between text-stone"><span className="text-xs font-medium truncate">{label}</span><span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center">{icon}</span></div>
      <p className="font-label font-bold text-[24px] leading-none mt-2">{value}</p>
      {sub && <p className="text-[11px] text-stone mt-1.5 truncate">{sub}</p>}
    </div>
  );
}

export default function VivaReportPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(1);
  const [showFlags, setShowFlags] = useState(false);

  useEffect(() => {
    api.get(`/api/teacher/vivas/${sessionId}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load this viva")));
  }, [sessionId]);

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} label="Loading viva" /></div>;

  const v = d.viva, st = d.stats;
  const limit = d.assignment?.answerTimeSec || v.answerTimeSec;
  const flagged = v.integrity.tabSwitches + v.integrity.fullscreenExits;
  const flagEvents = (v.activityLog || []).filter((ev) => ev.text.startsWith("⚠"));
  const flagsList = (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-rust/10 text-rust px-2.5 py-0.5 font-label">
          {v.integrity.tabSwitches} tab switch{v.integrity.tabSwitches === 1 ? "" : "es"}
        </span>
        <span className="rounded-full bg-rust/10 text-rust px-2.5 py-0.5 font-label">
          {v.integrity.fullscreenExits} fullscreen exit{v.integrity.fullscreenExits === 1 ? "" : "s"}
        </span>
      </div>
      {flagEvents.length > 0 ? (
        <ul className="space-y-1.5 text-xs">
          {flagEvents.map((ev, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-1 border-b border-line/60 last:border-b-0">
              <span className="text-rust font-medium">{ev.text}</span>
              <span className="font-mono text-stone shrink-0">
                {new Date(ev.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-stone">
          {flagged === 0
            ? "No integrity flags recorded for this viva."
            : `${flagged} flag${flagged === 1 ? "" : "s"} recorded, but detailed timestamps were not logged for this session.`}
        </p>
      )}
    </div>
  );
  const title = d.assignment?.title || "Self practice viva";

  const keyPointsList = (
            <div className="space-y-3">
              {[["Covered", "coveredPoints", "text-[#2f6f6a]", CheckCircle2], ["Missed", "missingPoints", "text-rust", XCircle]].map(([label, key, cls, I]) => {
                const Icon = I as typeof CheckCircle2;
                const rows = d.questions.flatMap((q) => (q[key as "coveredPoints"] || []).map((p) => ({ q: q.index, p })));
                return (
                  <div key={label as string}>
                    <p className={`text-xs font-medium mb-1.5 ${cls as string}`}>{label as string} ({rows.length})</p>
                    {rows.length ? (
                      <ul className="space-y-1">
                        {rows.map((r, i) => (
                          <li key={i} className="flex gap-2 items-start">
                            <Icon size={13} className={`${cls as string} mt-0.5 shrink-0`} />
                            <span className="flex-1">{r.p}</span>
                            <span className="font-label text-[10px] text-stone shrink-0">Q{r.q}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-xs text-stone">None</p>}
                  </div>
                );
              })}
            </div>
  );

  const questionsList = (
    <div>
      <p className="text-xs font-medium text-stone mb-2">All questions</p>
      <ul className="space-y-2">
        {d.questions.map((q) => {
          const p = q.score == null ? null : q.score * 10;
          return (
            <li key={q.index}>
              <button onClick={() => setOpen(q.index)} className="w-full text-left flex gap-2 items-start rounded-lg p-1.5 -mx-1.5 hover:bg-paper cursor-pointer">
                <span className="font-label text-[11px] text-stone w-6 shrink-0 mt-0.5">Q{q.index}</span>
                <span className="flex-1 min-w-0">
                  <span className="block line-clamp-2">{q.question}</span>
                  <span className="block text-[11px] text-stone mt-0.5">{q.topic || "General"}</span>
                </span>
                <span className={`text-[10.5px] font-label rounded-full px-2 py-0.5 shrink-0 capitalize ${pill(p)}`}>{q.verdict || (q.score == null ? "unanswered" : "scored")}</span>
                <span className={`font-label text-xs w-9 text-right shrink-0 ${tone(p)}`}>{q.score ?? "—"}/10</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: d.student.name, href: `/teacher/students/${encodeURIComponent(d.student.email)}` }, { label: "Viva" }]}
        title={title}
      />

      {/* Identity + score */}
      <section className="card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {d.student.picture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img loading="lazy" decoding="async" src={d.student.picture} alt="" referrerPolicy="no-referrer" className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover shrink-0" />
            : <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rust/10 text-rust flex items-center justify-center font-label text-lg sm:text-xl shrink-0">{d.student.name[0]?.toUpperCase()}</span>}
          <div className="min-w-0 flex-1">
            <Link href={`/teacher/students/${encodeURIComponent(d.student.email)}`} className="font-semibold text-base sm:text-lg hover:text-rust truncate block">{d.student.name}</Link>
            {d.student.name !== d.student.email && <p className="text-sm text-stone truncate">{d.student.email}</p>}
            <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
              <span className="rounded-full bg-paper px-2.5 py-0.5 inline-flex items-center gap-1 max-w-full"><FileText size={11} className="shrink-0" /><span className="truncate">{d.doc.fileName}</span></span>
              {(d.doc.section || d.assignment?.section) && <span className="rounded-full bg-paper px-2.5 py-0.5 inline-flex items-center gap-1"><BookOpen size={11} className="shrink-0" />{d.doc.section?.title || d.assignment?.section}{d.doc.section ? ` · pp. ${d.doc.section.pages}` : ""}</span>}
              <span className="rounded-full bg-paper px-2.5 py-0.5 capitalize">{v.difficulty}</span>
              {d.student.classes.map((c) => <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="rounded-full bg-[#2f6f6a]/10 text-[#2f6f6a] px-2.5 py-0.5 inline-flex items-center gap-1"><School size={11} className="shrink-0" />{c.name}</Link>)}
            </div>
          </div>
        </div>
        <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-2 pt-3 sm:pt-0 border-t sm:border-t-0 border-line shrink-0">
          <p className={`font-label font-bold text-4xl sm:text-5xl leading-none ${tone(v.score)}`}>{v.score ?? "—"}<span className="text-xl sm:text-2xl">%</span></p>
          <p className="text-xs text-stone sm:mt-1 text-right">{v.totalScore}/{v.maxScore} pts · {v.status === "completed" ? new Date(v.completedAt!).toLocaleDateString() : "in progress"}</p>
        </div>
      </section>

      {/* Key numbers */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Tile label="Questions answered" value={`${st.answered}/${st.questions}`} icon={<Mic size={15} />} sub={Object.entries(st.verdicts).map(([k, n]) => `${n} ${k}`).join(" · ")} hover={questionsList} />
        <Tile label="Key points covered" value={st.keyPoints.coverage == null ? "—" : `${st.keyPoints.coverage}%`} icon={<Target size={15} />} sub={`${st.keyPoints.covered} covered · ${st.keyPoints.missed} missed · hover to see`}
          hover={keyPointsList} />
        <Tile label="Total time" value={mmss(v.durationSec)} icon={<Clock size={15} />} sub={`started ${new Date(v.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} />
        <Tile label="Avg time / answer" value={mmss(st.avgAnswerSec)} icon={<Timer size={15} />} sub={`limit ${mmss(limit)}`} />
        <Tile label="Avg answer length" value={st.avgWords ?? "—"} icon={<FileText size={15} />} sub="words spoken" />
        <Tile label="Integrity flags" value={flagged} icon={<ShieldAlert size={15} />} sub={`${v.integrity.tabSwitches} tab · ${v.integrity.fullscreenExits} fullscreen · hover to see`} hover={flagsList} hoverAlign="right" onClick={() => setShowFlags(true)} />
      </div>

      <div className="grid xl:grid-cols-3 gap-4">
        <section className="card p-5 xl:col-span-2 min-w-0">
          <h3 className="font-semibold">Score per question</h3>
          <p className="text-xs text-stone mb-3">Out of 10 · click a bar&apos;s question below for the full answer</p>
          <BarChart height={190} labels={d.questions.map((q) => `Q${q.index}`)}
            series={[{ name: "Score", values: d.questions.map((q) => q.score ?? 0), color: "#c4622d" }, { name: "Lost", values: d.questions.map((q) => (q.score == null ? 0 : 10 - q.score)), color: "#ece7df" }]} />
        </section>
        <section tabIndex={0} className="card p-5 min-w-0 relative group outline-none cursor-help hover:border-rust/40 focus:border-rust/40">
          <div role="tooltip" className="invisible opacity-0 translate-y-1 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus:visible group-focus:opacity-100 group-focus:translate-y-0 transition
            absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-50 w-[min(420px,90vw)] max-h-80 overflow-y-auto card popover-solid p-4 shadow-[0_18px_40px_rgba(28,26,23,0.18)] text-sm">
            {keyPointsList}
          </div>
          <h3 className="font-semibold">Key points</h3>
          <p className="text-xs text-stone mb-4">Expected points mentioned in answers · hover for the list</p>
          <Donut center={st.keyPoints.coverage == null ? "—" : `${st.keyPoints.coverage}%`} sub="covered" size={130}
            parts={[{ label: "Covered", value: st.keyPoints.covered, color: "#2f6f6a" }, { label: "Missed", value: st.keyPoints.missed, color: "#c4622d" }]} />
        </section>
      </div>

      <div className="grid xl:grid-cols-3 gap-4">
        <section className="card p-5 xl:col-span-2 space-y-4">
          <h3 className="font-semibold flex items-center gap-2"><Lightbulb size={15} className="text-rust" /> AI examiner report</h3>
          {v.report.summary ? <p className="text-sm leading-relaxed">{v.report.summary}</p> : <p className="text-sm text-stone">No summary recorded.</p>}
          <div className="grid md:grid-cols-3 gap-3">
            {[["Strengths", v.report.strengths, "bg-[#2f6f6a]/8 text-[#2f6f6a]", CheckCircle2], ["Weak topics", v.report.weakTopics, "bg-rust/8 text-rust", AlertTriangle], ["Next steps", v.report.nextSteps, "bg-[#d9a441]/12 text-[#8a6417]", TrendingUp]].map(([label, items, cls, I]) => {
              const Icon = I as typeof CheckCircle2;
              const list = (items as string[] | undefined) || [];
              return (
                <div key={label as string} className={`rounded-xl p-4 ${cls as string}`}>
                  <p className="font-label text-xs uppercase tracking-[0.14em] flex items-center gap-1.5"><Icon size={13} />{label as string}</p>
                  <ul className="mt-2 space-y-1.5 text-sm text-char">{list.length ? list.map((x) => <li key={x}>• {x}</li>) : <li className="text-stone">—</li>}</ul>
                </div>
              );
            })}
          </div>
        </section>
        <section className="card p-5 space-y-5">
          <div>
            <h3 className="font-semibold mb-3">Topics in this viva</h3>
            <ul className="space-y-2.5">
              {d.topics.map((t) => (
                <li key={t.topic} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="truncate">{t.topic}</span><span className={`font-label ${tone(t.score)}`}>{t.score}%</span></div>
                  <div className="h-1.5 rounded-full bg-line mt-1"><div className="h-full rounded-full bg-rust" style={{ width: `${t.score}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
          {d.peers && d.peers.count > 0 && (
            <div className="rounded-xl bg-paper p-4 text-sm">
              <p className="font-medium flex items-center gap-1.5"><Trophy size={14} className="text-rust" /> Same assignment</p>
              <p className="text-stone mt-1">Rank <b className="text-char">#{d.peers.rank}</b> of {d.peers.count} · class avg <b className="text-char">{d.peers.avg}%</b></p>
            </div>
          )}
        </section>
      </div>

      {d.history.length > 1 && (
        <section className="card p-5">
          <h3 className="font-semibold">Attempts on this doc</h3>
          <p className="text-xs text-stone mb-3">This viva is highlighted</p>
          <LineChart height={160} labels={d.history.map((h) => new Date(h.date).toLocaleDateString(undefined, { day: "numeric", month: "short" }))} series={[{ name: "Score", values: d.history.map((h) => h.score) }]} />
          <div className="flex flex-wrap gap-2 mt-3">
            {d.history.map((h, i) => (
              <Link key={h._id} href={`/teacher/vivas/${h._id}`} className={`text-xs rounded-full px-3 py-1 border ${h.current ? "border-rust bg-rust/10 text-rust" : "border-line hover:border-rust"}`}>#{i + 1} · {h.score ?? "—"}%</Link>
            ))}
          </div>
        </section>
      )}

      {/* Question by question */}
      <section className="space-y-3">
        <h3 className="font-semibold">Question by question</h3>
        {d.questions.map((q) => {
          const isOpen = open === q.index;
          const pct = q.score == null ? null : q.score * 10;
          return (
            <article key={q.index} className="card overflow-hidden">
              <button onClick={() => setOpen(isOpen ? null : q.index)} className="w-full text-left p-4 flex items-start gap-4 cursor-pointer hover:bg-paper/50">
                <span className="w-9 h-9 rounded-lg bg-paper font-label text-sm flex items-center justify-center shrink-0">Q{q.index}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{q.question}</p>
                  <p className="text-[11px] text-stone mt-1">{q.topic || "General"} · {q.secondsTaken != null ? `${mmss(q.secondsTaken)} to answer` : "not answered"} · {q.words} words</p>
                </div>
                <span className={`text-[11px] font-label rounded-full px-2 py-0.5 shrink-0 capitalize ${pill(pct)}`}>{q.verdict || (q.score == null ? "unanswered" : "scored")}</span>
                <span className={`font-label font-bold w-12 text-right shrink-0 ${tone(pct)}`}>{q.score ?? "—"}<span className="text-xs text-stone">/10</span></span>
                <ChevronRight size={16} className={`text-stone shrink-0 mt-1 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </button>
              {isOpen && (
                <div className="border-t border-line p-5 grid lg:grid-cols-2 gap-5 text-sm">
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-medium text-stone mb-1.5 flex items-center gap-1.5"><Mic size={12} /> Student&apos;s answer (transcript)</p>
                      <blockquote className="rounded-xl bg-paper p-4 leading-relaxed border-l-2 border-rust">{q.transcript || <span className="text-stone">No answer recorded.</span>}</blockquote>
                    </div>
                    {q.feedback && (
                      <div>
                        <p className="text-xs font-medium text-stone mb-1.5 flex items-center gap-1.5"><Lightbulb size={12} /> Examiner feedback</p>
                        <p className="leading-relaxed">{q.feedback}</p>
                      </div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[#2f6f6a]/8 p-3">
                        <p className="text-xs font-medium text-[#2f6f6a] mb-1.5">Covered ({q.coveredPoints.length})</p>
                        <ul className="space-y-1">{q.coveredPoints.length ? q.coveredPoints.map((x) => <li key={x} className="flex gap-1.5"><CheckCircle2 size={13} className="text-[#2f6f6a] mt-0.5 shrink-0" />{x}</li>) : <li className="text-stone">—</li>}</ul>
                      </div>
                      <div className="rounded-xl bg-rust/8 p-3">
                        <p className="text-xs font-medium text-rust mb-1.5">Missed ({q.missingPoints.length})</p>
                        <ul className="space-y-1">{q.missingPoints.length ? q.missingPoints.map((x) => <li key={x} className="flex gap-1.5"><XCircle size={13} className="text-rust mt-0.5 shrink-0" />{x}</li>) : <li className="text-stone">—</li>}</ul>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-4">
                    {q.keyPoints.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-stone mb-1.5 flex items-center gap-1.5"><Target size={12} /> Expected key points</p>
                        <ul className="space-y-1">{q.keyPoints.map((k) => <li key={k} className="flex gap-1.5"><span className="text-stone">•</span>{k}</li>)}</ul>
                      </div>
                    )}
                    {q.referenceAnswer && (
                      <div>
                        <p className="text-xs font-medium text-stone mb-1.5 flex items-center gap-1.5"><BookOpen size={12} /> Reference answer</p>
                        <p className="rounded-xl bg-paper p-4 leading-relaxed">{q.referenceAnswer}</p>
                      </div>
                    )}
                    {q.sourceExcerpt && (
                      <div>
                        <p className="text-xs font-medium text-stone mb-1.5 flex items-center gap-1.5"><Quote size={12} /> Source excerpt from the doc</p>
                        <p className="rounded-xl border border-dashed border-line p-4 text-stone italic leading-relaxed max-h-64 overflow-auto">{q.sourceExcerpt}</p>
                      </div>
                    )}
                    <p className="text-[11px] text-stone">Answered {q.answeredAt ? new Date(q.answeredAt).toLocaleString() : "—"} · limit {mmss(limit)}{q.secondsTaken != null && q.secondsTaken > limit ? " · over time" : ""}</p>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {v.activityLog && v.activityLog.length > 0 && (
        <section className="card p-5 space-y-3">
          <h3 className="font-semibold flex items-center gap-2"><ShieldAlert size={15} className="text-rust" /> Session Activity &amp; Integrity Log</h3>
          <ul className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
            {v.activityLog.map((ev, i) => (
              <li key={i} className={`flex items-center gap-3 py-1 border-b border-line/60 last:border-b-0 ${ev.text.startsWith("⚠") ? "text-rust font-medium" : "text-char"}`}>
                <span className="font-mono text-stone shrink-0">{new Date(ev.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                <span>{ev.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showFlags && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowFlags(false)}
        >
          <div
            className="card w-full max-w-md p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold flex items-center gap-2">
                <ShieldAlert size={16} className="text-rust" /> Integrity Flags ({flagged})
              </h3>
              <button
                type="button"
                onClick={() => setShowFlags(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-rust/10 text-rust px-2.5 py-1 font-label">
                {v.integrity.tabSwitches} tab switch{v.integrity.tabSwitches === 1 ? "" : "es"}
              </span>
              <span className="rounded-full bg-rust/10 text-rust px-2.5 py-1 font-label">
                {v.integrity.fullscreenExits} fullscreen exit{v.integrity.fullscreenExits === 1 ? "" : "s"}
              </span>
            </div>
            {flagEvents.length > 0 ? (
              <ul className="space-y-1.5 max-h-72 overflow-y-auto text-xs border-t border-line pt-3">
                {flagEvents.map((ev, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-1.5 border-b border-line/60 last:border-b-0">
                    <span className="text-rust font-medium">{ev.text}</span>
                    <span className="font-mono text-stone shrink-0">
                      {new Date(ev.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-stone border-t border-line pt-3">
                {flagged === 0
                  ? "No integrity flags recorded for this viva."
                  : `${flagged} flag${flagged === 1 ? "" : "s"} recorded (${v.integrity.tabSwitches} tab switches, ${v.integrity.fullscreenExits} fullscreen exits), but detailed timestamps were not logged for this session.`}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
