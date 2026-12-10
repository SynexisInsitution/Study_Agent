"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FileText, MessageSquare, Mic, School, AlertTriangle, ChevronRight, Building2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, Empty, errMsg } from "@/components/teacher/classrooms";
import { LineChart, Donut, CalendarHeatmap, CompareBars } from "@/components/teacher/charts";

type Profile = {
  student: { email: string; name: string; profilePicture: string | null; joined: boolean; joinedAt: string | null };
  classrooms: { _id: string; name: string }[];
  assignedClasses?: { _id: string; name: string; code: string; year: string; institution: string; sections: string[] }[];
  stats: { avgScore: number | null; vivasCompleted: number; vivasInProgress: number; chats: number; docs: number; lastActive: string | null; assignmentsDone: number; assignmentsTotal: number };
  trend: { date: string; score: number | null; doc: string }[];
  topics: { topic: string; doc: string; score: number; attempts: number }[];
  weakTopics: string[];
  strengths: string[];
  docs: {
    _id: string; fileName: string; classes?: string[]; sections: { title: string; mode: string }[]; vivas: number; avgScore: number | null; chats: number; lastActive: string | null;
    summary: { totalTopics: number; openTopics: number; examinedTopics: number; coverage: number; scoreOnExamined: number | null; overall: number | null; sectionsOpen: number; sectionsTotal: number };
    groups: { sectionId: string; title: string; pages: string; parseStatus: string; access: string | null; examined: number; avgScore: number | null;
      topics: { title: string; subtopics: number; score: number | null; answers: number; lastTested: string | null; missedPoints: number }[] }[];
  }[];
  vivas: { _id: string; doc: string; assignment: string; score: number | null; difficulty: string; date: string; summary: string; strengths: string[]; weakTopics: string[]; integrity: { tabSwitches: number; fullscreenExits: number } }[];
  homework?: { _id: string; title: string; maxMarks: number; dueAt: string | null; assignedAt: string; status: "graded" | "submitted" | "missing" | "pending"; marks: number | null; submittedAt: string | null; late: boolean; fileName: string }[];
  assignments: { _id: string; title: string; doc: string; section: string; difficulty: string; assignedAt: string; status: "not_started" | "in_progress" | "completed"; score: number | null }[];
  chats: { chatId: string; title: string; doc: string; updatedAt: string }[];
  classStats: { classroom: string; classAvg: number | null; rank: number | null; ranked: number; size: number; percentile: number | null }[];
  topicsVsClass: { topic: string; doc: string; score: number; attempts: number; classAvg: number | null }[];
  mastery: { Mastered: number; Proficient: number; Learning: number };
  retention: { topic: string; first: number; latest: number; days: number }[];
  engagement: { questionsAsked: number; activeDays30: number; streak: number; calendar: { date: string; count: number }[]; lastWeekActions: number };
  answerQuality: { answered: number; covered: number; missed: number; coverage: number | null };
  vsClass: number | null;
};

const TABS = ["Overview", "Performance", "Assigned docs", "Vivas", "Assignments", "Activity"] as const;
type Tab = (typeof TABS)[number];

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
const ago = (d?: string | null) => {
  if (!d) return "Never";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 864e5);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
};
const tone = (s: number | null) => (s == null ? "text-stone" : s < 50 ? "text-rust" : "text-char");

function ScoreBar({ value }: { value: number | null }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-rust" style={{ width: `${value ?? 0}%` }} /></div>
      <span className={`font-label text-sm w-10 text-right ${tone(value)}`}>{value == null ? "—" : `${value}%`}</span>
    </div>
  );
}

function Curve({ points }: { points: { date: string; score: number | null }[] }) {
  if (points.filter((p) => p.score != null).length < 2)
    return <p className="text-sm text-stone">Needs at least two completed vivas to draw a learning curve.</p>;
  return <LineChart height={200} labels={points.map((p) => new Date(p.date).toLocaleDateString(undefined, { day: "numeric", month: "short" }))} series={[{ name: "Viva score", values: points.map((p) => p.score) }]} />;
}

function TopicStatus({ score, locked }: { score: number | null; locked: boolean }) {
  if (locked) return <span className="text-[11px] font-label px-2 py-0.5 rounded-full bg-line text-stone">Locked</span>;
  if (score == null) return <span className="text-[11px] font-label px-2 py-0.5 rounded-full border border-dashed border-line text-stone">Not tested</span>;
  const lvl = score >= 80 ? ["Mastered", "bg-[#2f6f6a]/15 text-[#2f6f6a]"] : score >= 50 ? ["Proficient", "bg-[#d9a441]/20 text-[#8a6417]"] : ["Learning", "bg-rust/15 text-rust"];
  return <span className={`text-[11px] font-label px-2 py-0.5 rounded-full ${lvl[1]}`}>{lvl[0]}</span>;
}

function DocBreakdown({ d }: { d: Profile["docs"][number] }) {
  const s = d.summary;
  return (
    <article className="card overflow-hidden">
      <header className="p-4 sm:p-5 flex flex-wrap items-start gap-4 border-b border-line">
        <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0"><FileText size={18} /></span>
        <div className="min-w-0 flex-1">
          <Link href={`/teacher/docs/${d._id}`} className="font-semibold truncate block hover:text-rust hover:underline underline-offset-4 transition-colors">
            {d.fileName} →
          </Link>
          <p className="text-xs text-stone mt-0.5">
            {s.sectionsOpen} of {s.sectionsTotal} sections open · {d.vivas} vivas · {d.chats} chats · last active {ago(d.lastActive)}
          </p>
          {!!d.classes?.length && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {d.classes.map((clsName) => (
                <span key={clsName} className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-medium text-char">
                  <School size={11} className="text-rust" /> {clsName}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Honest summary: where the score comes from */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-line border-b border-line">
        {[
          ["Coverage", `${s.coverage}%`, `${s.examinedTopics} of ${s.openTopics} open topics tested`],
          ["Score on tested topics", s.scoreOnExamined == null ? "—" : `${s.scoreOnExamined}%`, `average of ${s.examinedTopics} topic${s.examinedTopics === 1 ? "" : "s"}`],
          ["Doc mastery", s.overall == null ? "—" : `${s.overall}%`, "untested open topics count as 0"],
          ["Topics in doc", `${s.totalTopics}`, `${s.openTopics} open to this student`],
        ].map(([label, value, hint]) => (
          <div key={label} className="p-4">
            <p className="text-xs text-stone">{label}</p>
            <p className="font-label font-bold text-2xl mt-1">{value}</p>
            <p className="text-[11px] text-stone mt-0.5">{hint}</p>
          </div>
        ))}
      </div>
      <div className="px-5 pt-4">
        <div className="h-2 rounded-full bg-line overflow-hidden flex" title="Mastery across open topics">
          <div className="bg-rust" style={{ width: `${s.overall ?? 0}%` }} />
          <div className="bg-rust/25" style={{ width: `${Math.max(0, s.coverage - (s.overall ?? 0))}%` }} />
        </div>
        <p className="text-[11px] text-stone mt-1.5">Solid = mastery across the open part of the doc · light = tested but not yet mastered · grey = not tested</p>
      </div>

      {/* Sections → topics */}
      <div className="p-5 space-y-3">
        {d.groups.length === 0 && <p className="text-sm text-stone">This doc hasn&apos;t been split into sections or topics yet.</p>}
        {d.groups.map((g) => (
          <details key={g.sectionId} className={`group/sec rounded-xl border border-line ${g.access ? "bg-paper-2" : "bg-paper/60"}`}>
            {/* closed until tapped — the chevron shows it opens */}
            <summary className="list-none cursor-pointer p-3 sm:p-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <ChevronRight size={15} className="text-stone shrink-0 transition-transform group-open/sec:rotate-90" />
              <span className="font-medium flex-1 min-w-0 truncate">{g.title}</span>
              {g.pages && <span className="font-label text-[11px] text-stone">pp. {g.pages}</span>}
              {g.access ? (
                <span className="font-label text-[11px] px-2 py-0.5 rounded-full bg-rust/10 text-rust">open · {g.access}</span>
              ) : (
                <span className="font-label text-[11px] px-2 py-0.5 rounded-full bg-line text-stone">locked</span>
              )}
              <span className="font-label text-xs text-stone sm:w-28 sm:text-right">{g.examined}/{g.topics.length} tested</span>
              <span className={`font-label text-sm sm:w-12 text-right ${tone(g.avgScore)}`}>{g.avgScore == null ? "—" : `${g.avgScore}%`}</span>
            </summary>
            {g.parseStatus !== "parsed" && <p className="px-4 pb-3 text-xs text-rust">Section is {g.parseStatus}; topics appear once parsing finishes.</p>}
            {g.topics.length > 0 && (
              <ul className="border-t border-line divide-y divide-line">
                {g.topics.map((t) => (
                  <li key={t.title} className="px-4 py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_110px_170px_90px] gap-x-4 gap-y-1 items-center text-sm">
                    <span className="min-w-0">
                      <span className="block truncate">{t.title}</span>
                      <span className="block text-[11px] text-stone">
                        {t.subtopics ? `${t.subtopics} subtopics · ` : ""}{t.answers ? `${t.answers} answer${t.answers > 1 ? "s" : ""} · tested ${ago(t.lastTested)}` : "no viva answers yet"}
                        {t.missedPoints ? ` · ${t.missedPoints} key points missed` : ""}
                      </span>
                    </span>
                    <span className="sm:order-none order-first sm:justify-self-start justify-self-end"><TopicStatus score={t.score} locked={!g.access} /></span>
                    <span className="hidden sm:block"><ScoreBar value={t.score} /></span>
                    <span className="hidden sm:block font-label text-[11px] text-stone text-right">{t.score == null ? "" : `${t.answers} ans`}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
      </div>
    </article>
  );
}

export default function StudentProfilePage() {
  const { email: raw } = useParams<{ email: string }>();
  const email = decodeURIComponent(raw);
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useUrlState<Tab>("tab", "Overview");
  const [subject, setSubject] = useUrlState<string>("subject", ""); // doc shown in the Subjects tab

  useEffect(() => {
    api.get(`/api/teacher/students/${encodeURIComponent(email)}`)
      .then((r) => setP(r.data))
      .catch((e) => setError(errMsg(e, "Couldn't load this student")));
  }, [email]);

  if (error) return <div className="w-full px-5 lg:px-7 py-5"><p role="alert" className="border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!p) return <div className="py-24 flex justify-center"><Loader size={44} /></div>;

  const name = p.student.name || p.student.email;

  return (
    <div className="w-full px-5 lg:px-7 py-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Students", href: "/teacher/students" }, { label: name }]}
        title={name}
      />

      {/* Identity strip */}
      <div className="mt-6 card p-5 flex flex-wrap items-center gap-5">
        {p.student.profilePicture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={p.student.profilePicture} alt="" referrerPolicy="no-referrer" className="w-14 h-14 border border-line object-cover" />
        ) : (
          <span className="w-14 h-14 border border-line flex items-center justify-center font-label text-xl">{name[0]?.toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-stone text-sm truncate">{p.student.email}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {p.classrooms.map((c) => (
              <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="font-label text-xs border border-line px-2.5 py-1 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust">
                <School size={12} /> {c.name}
              </Link>
            ))}
            {(p.assignedClasses || []).map((c) => (
              <Link key={c._id} href={`/teacher/batches/${c._id}`} title={`Assigned by ${c.institution}${c.sections.length ? ` · section ${c.sections.join(", ")}` : ""}`}
                className="font-label text-xs border border-rust/40 bg-rust/[0.06] px-2.5 py-1 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust">
                <Building2 size={12} className="text-rust" /> {c.name}
                <span className="text-stone font-normal">· {c.institution}</span>
              </Link>
            ))}
          </div>
        </div>
        <div className="text-right text-sm">
          <p className={`font-label ${p.student.joined ? "text-char" : "text-rust"}`}>{p.student.joined ? "Signed up" : "Invited · not signed up yet"}</p>
          <p className="text-stone">Last active: {ago(p.stats.lastActive)}</p>
        </div>
      </div>

      <div role="tablist" className="mt-5 flex gap-1 border-b border-line overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`font-label text-sm px-4 py-3 -mb-px border-b-2 whitespace-nowrap cursor-pointer ${tab === t ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        {tab === "Overview" && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Avg viva score" value={p.stats.avgScore == null ? "—" : `${p.stats.avgScore}%`} />
              <Stat label="Vivas completed" value={p.stats.vivasCompleted} hint={p.stats.vivasInProgress ? `${p.stats.vivasInProgress} in progress` : undefined} />
              <Stat label="Assignments" value={`${p.stats.assignmentsDone}/${p.stats.assignmentsTotal}`} hint="completed" />
              <Stat label="AI chats" value={p.stats.chats} hint={`across ${p.stats.docs} docs`} />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Vs class average" value={p.vsClass == null ? "—" : `${p.vsClass > 0 ? "+" : ""}${p.vsClass} pts`} />
              <Stat label="Class rank" value={p.classStats[0]?.rank ? `#${p.classStats[0].rank}` : "—"} hint={p.classStats[0] ? `of ${p.classStats[0].ranked} ranked in ${p.classStats[0].classroom}` : undefined} />
              <Stat label="Key points covered" value={p.answerQuality.coverage == null ? "—" : `${p.answerQuality.coverage}%`} hint={`${p.answerQuality.answered} answers`} />
              <Stat label="Study streak" value={`${p.engagement.streak}d`} hint={`${p.engagement.activeDays30} active days in 30`} />
            </div>
            <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
              <section className="card p-6">
                <h3 className="font-semibold">Learning curve</h3>
                <p className="text-xs text-stone mb-3">Viva score per attempt, oldest → newest</p>
                <Curve points={p.trend} />
              </section>
              <section className="card p-6 space-y-5">
                <div>
                  <h3 className="font-semibold flex items-center gap-2"><AlertTriangle size={15} className="text-rust" /> Weak topics</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.weakTopics.length ? p.weakTopics.map((w) => <span key={w} className="text-xs border border-rust/40 text-rust px-2 py-1">{w}</span>) : <span className="text-sm text-stone">None flagged yet.</span>}
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold">Strengths</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.strengths.length ? p.strengths.map((s) => <span key={s} className="text-xs border border-line px-2 py-1">{s}</span>) : <span className="text-sm text-stone">None recorded yet.</span>}
                  </div>
                </div>
              </section>
            </div>
            <section className="card p-6">
              <h3 className="font-semibold">Topic performance</h3>
              <p className="text-xs text-stone mb-4">Average viva score per topic, weakest first</p>
              {p.topics.length ? (
                <ul className="space-y-3">
                  {p.topics.map((t) => (
                    <li key={t.topic} className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-x-6 gap-y-1 items-center">
                      <div className="min-w-0">
                        <p className="text-sm truncate">{t.topic}</p>
                        <p className="text-xs text-stone truncate">{t.doc} · {t.attempts} answer{t.attempts > 1 ? "s" : ""}</p>
                      </div>
                      <ScoreBar value={t.score} />
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-stone">Topic scores appear after the first viva.</p>}
            </section>
          </>
        )}

        {tab === "Performance" && (
          <>
            <div className="grid lg:grid-cols-3 gap-4">
              <section className="card p-5">
                <h3 className="font-semibold">Mastery by topic</h3>
                <p className="text-xs text-stone mb-4">Mastered ≥ 80% · Proficient 50–79% · Learning &lt; 50%</p>
                <Donut center={p.topics.length} sub="topics" size={130} parts={[
                  { label: "Mastered", value: p.mastery.Mastered, color: "#2f6f6a" },
                  { label: "Proficient", value: p.mastery.Proficient, color: "#d9a441" },
                  { label: "Learning", value: p.mastery.Learning, color: "#c4622d" },
                ]} />
              </section>
              <section className="card p-5">
                <h3 className="font-semibold">Answer quality</h3>
                <p className="text-xs text-stone mb-4">Expected key points covered vs missed in viva answers</p>
                <Donut center={p.answerQuality.coverage == null ? "—" : `${p.answerQuality.coverage}%`} sub="covered" size={130} parts={[
                  { label: "Covered", value: p.answerQuality.covered, color: "#2f6f6a" },
                  { label: "Missed", value: p.answerQuality.missed, color: "#c4622d" },
                ]} />
              </section>
              <section className="card p-5">
                <h3 className="font-semibold">Standing in class</h3>
                <p className="text-xs text-stone mb-4">Only your classes and your docs</p>
                {!!p.assignedClasses?.length && (
                  <p className="text-xs text-stone mb-3 -mt-2">
                    Also in {p.assignedClasses.map((c, i) => <span key={c._id}>{i > 0 && ", "}<Link href={`/teacher/batches/${c._id}`} className="text-rust hover:underline">{c.name}</Link></span>)} (assigned by {p.assignedClasses[0].institution}) — open it for whole-class results.
                  </p>
                )}
                <ul className="space-y-3">
                  {p.classStats.map((c) => (
                    <li key={c.classroom} className="rounded-lg bg-paper p-3">
                      <div className="flex justify-between text-sm"><span className="font-medium truncate">{c.classroom}</span><span className="font-label">{c.rank ? `#${c.rank} / ${c.ranked}` : "unranked"}</span></div>
                      <div className="flex justify-between text-xs text-stone mt-1">
                        <span>Class avg {c.classAvg ?? "—"}%</span>
                        <span>{c.percentile != null ? `${c.percentile}th percentile` : `${c.size} students`}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <section className="card p-5">
              <h3 className="font-semibold">Topics vs class average</h3>
              <p className="text-xs text-stone mb-4">Bar = this student · line = class average · weakest first</p>
              {p.topicsVsClass.length ? <CompareBars rows={p.topicsVsClass.map((t) => ({ label: t.topic, sub: t.doc, value: t.score, compare: t.classAvg }))} /> : <p className="text-sm text-stone">Topic scores appear after the first viva.</p>}
            </section>
            <section className="card p-5">
              <h3 className="font-semibold">Retention</h3>
              <p className="text-xs text-stone mb-4">Topics re-tested 7+ days after the first attempt</p>
              {p.retention.length ? (
                <ul className="divide-y divide-line">
                  {p.retention.map((r) => {
                    const diff = r.latest - r.first;
                    return (
                      <li key={r.topic} className="py-2.5 flex items-center gap-3 text-sm">
                        <span className="flex-1 truncate">{r.topic}</span>
                        <span className="font-label text-stone">{r.first}% → <span className="text-char">{r.latest}%</span></span>
                        <span className={`font-label text-xs w-16 text-right ${diff < 0 ? "text-rust" : ""}`}>{diff >= 0 ? "+" : ""}{diff} · {r.days}d</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="text-sm text-stone">No topic has been re-tested after a week yet.</p>}
            </section>
          </>
        )}

        {tab === "Assigned docs" && (
          p.docs.length ? (
            <div className="space-y-4">
              {/* one tab per subject (doc); only the picked one is shown */}
              {p.docs.length > 1 && (
                <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
                  {p.docs.map((d) => (
                    <button key={d._id} role="tab" aria-selected={(subject || p.docs[0]._id) === d._id} onClick={() => setSubject(d._id)} title={d.fileName}
                      className={`max-w-[260px] truncate px-3 py-2 -mb-px border-b-2 text-sm cursor-pointer ${(subject || p.docs[0]._id) === d._id ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
                      {d.fileName.replace(/\.pdf$/i, "")}
                    </button>
                  ))}
                </div>
              )}
              {(() => { const d = p.docs.find((x) => x._id === subject) || p.docs[0]; return <DocBreakdown key={d._id} d={d} />; })()}
            </div>
          ) : <Empty title="No assigned docs shared with this student yet" />
        )}

        {tab === "Vivas" && (
          <div className="space-y-5">
            {p.assignments.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="font-semibold text-sm text-char">All vivas ({p.assignments.length})</h3>
                <div className="card overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="font-label text-[11px] uppercase tracking-[0.15em] text-stone text-left">
                        {["Viva", "Doc / section", "Assigned", "Status", "Score"].map((h) => <th key={h} className="font-normal px-4 py-3">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {p.assignments.map((a) => (
                        <tr key={a._id} className="border-t border-line hover:bg-line/20 transition-colors">
                          <td className="px-4 py-3">
                            <Link href={`/teacher/vivas/results/${a._id}`} className="font-medium hover:text-rust hover:underline underline-offset-4">{a.title}</Link>
                            <span className="block text-xs text-stone">{a.difficulty}</span>
                          </td>
                          <td className="px-4 py-3 text-stone">{a.doc}{a.section && <span className="block text-xs">{a.section}</span>}</td>
                          <td className="px-4 py-3 text-stone">{fmt(a.assignedAt)}</td>
                          <td className="px-4 py-3">
                            <span className={`font-label text-xs rounded-full px-2.5 py-0.5 border ${a.status === "completed" ? "border-[#2f6f6a]/40 text-[#2f6f6a]" : a.status === "in_progress" ? "border-rust/40 text-rust" : "border-line text-stone"}`}>
                              {a.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className={`px-4 py-3 font-label ${tone(a.score)}`}>{a.score == null ? "—" : `${a.score}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {p.vivas.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-semibold text-sm text-char">Completed viva reports ({p.vivas.length})</h3>
                {p.vivas.map((v) => (
                  <details key={v._id} className="card group">
                    <summary className="p-5 flex flex-wrap items-center gap-4 cursor-pointer list-none">
                      <Link href={`/teacher/vivas/${v._id}`} onClick={(e) => e.stopPropagation()} className={`font-label font-bold text-2xl w-16 hover:underline ${tone(v.score)}`}>{v.score ?? "—"}{v.score != null && "%"}</Link>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{v.assignment}</p>
                        <p className="text-xs text-stone truncate">{v.doc} · {v.difficulty} · {fmt(v.date)}</p>
                      </div>
                      {(v.integrity.tabSwitches > 0 || v.integrity.fullscreenExits > 0) && (
                        <span className="text-xs border border-rust/40 text-rust px-2 py-1">{v.integrity.tabSwitches} tab switches · {v.integrity.fullscreenExits} fullscreen exits</span>
                      )}
                      <span className="font-label text-xs text-stone group-open:rotate-90 transition-transform">▸</span>
                    </summary>
                    <div className="px-5 pt-3 border-t border-line">
                      <Link href={`/teacher/vivas/${v._id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-rust text-white px-3 py-2 text-xs font-label hover:bg-rust-dark">
                        View full report: every question, answer, key points &amp; timing →
                      </Link>
                    </div>
                    <div className="px-5 pb-5 border-t border-line pt-4 text-sm space-y-3">
                      {v.summary && <p>{v.summary}</p>}
                      {v.weakTopics.length > 0 && <p><span className="font-label text-rust">Weak:</span> {v.weakTopics.join(", ")}</p>}
                      {v.strengths.length > 0 && <p><span className="font-label">Strong:</span> {v.strengths.join(", ")}</p>}
                    </div>
                  </details>
                ))}
              </div>
            )}

            {!p.assignments.length && !p.vivas.length && <Empty title="No vivas assigned or completed yet" />}
          </div>
        )}

        {tab === "Assignments" && (
          <div className="space-y-5">
          {(p.homework || []).length ? (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="font-label text-[11px] uppercase tracking-[0.15em] text-stone text-left">
                    {["Assignment", "Due", "Submitted", "Status", "Marks"].map((h) => <th key={h} className="font-normal px-4 py-3">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {p.homework!.map((h) => (
                    <tr key={h._id} className="border-t border-line hover:bg-paper/50">
                      <td className="px-4 py-3">
                        <Link href={h.submittedAt ? `/teacher/assignments/${h._id}/${encodeURIComponent(email)}` : `/teacher/assignments/${h._id}`} className="hover:text-rust">{h.title}</Link>
                        {h.fileName && <span className="block text-xs text-stone truncate max-w-[240px]">{h.fileName}</span>}
                      </td>
                      <td className="px-4 py-3 text-stone">{h.dueAt ? fmt(h.dueAt) : "—"}</td>
                      <td className="px-4 py-3 text-stone">{h.submittedAt ? fmt(h.submittedAt) : "—"}{h.late && <span className="block text-xs text-rust">late</span>}</td>
                      <td className="px-4 py-3">
                        <span className={`font-label text-xs px-2 py-1 border ${h.status === "graded" ? "border-[#2f6f6a]/40 text-[#2f6f6a]" : h.status === "submitted" ? "border-[#d9a441]/60 text-[#8a6417]" : h.status === "missing" ? "border-rust bg-rust text-paper-2" : "border-line text-stone"}`}>
                          {h.status === "submitted" ? "to grade" : h.status === "pending" ? "not submitted" : h.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-label">{h.marks == null ? "—" : `${h.marks}/${h.maxMarks}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No assignments for this student yet" />}
          </div>
        )}

        {tab === "Activity" && (
          <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Questions asked" value={p.engagement.questionsAsked} hint="in AI chats on your docs" />
            <Stat label="Active days" value={p.engagement.activeDays30} hint="in the last 30 days" />
            <Stat label="Current streak" value={`${p.engagement.streak}d`} />
            <Stat label="Actions this week" value={p.engagement.lastWeekActions} hint="messages, chats, vivas" />
          </div>
          <section className="card p-5">
            <h3 className="font-semibold">Study activity · last 12 weeks</h3>
            <p className="text-xs text-stone mb-4">Each square is a day; darker = more activity</p>
            <CalendarHeatmap days={p.engagement.calendar} />
          </section>
          <section className="card p-6">
            <h3 className="font-semibold">Recent AI chats</h3>
            {p.chats.length ? (
              <ul className="mt-4 divide-y divide-line">
                {p.chats.map((c) => (
                  <li key={c.chatId} className="py-3 flex items-center gap-3 text-sm">
                    <MessageSquare size={14} className="text-stone shrink-0" />
                    <span className="flex-1 min-w-0 truncate">{c.title}</span>
                    <span className="text-xs text-stone truncate max-w-[40%]">{c.doc}</span>
                    <span className="text-xs text-stone w-24 text-right">{ago(c.updatedAt)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-stone mt-3">No chats yet.</p>}
          </section>
          </>
        )}
      </div>
    </div>
  );
}
