"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  LayoutDashboard, MessageSquare, BarChart3, FileText, Award, Pin, Send,
  CalendarDays, Mic, FilePen, Users, ArrowLeft, BookOpen, Upload, CheckCircle2,
  ChevronDown, ArrowRight, Play,
} from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import StudentCalendarView from "@/components/student/StudentCalendarView";
import { PerQuestionAnswers } from "@/components/student/StudentHomework";
import { PdfReaderPanel } from "@/src/chat/[id]/components/PdfReaderPanel";

type Tab = "overview" | "stream" | "assignments" | "vivas" | "docs" | "students" | "performance" | "calendar";

type StreamComment = { _id: string; name: string; email: string; role: string; text: string; at: string };
type StreamItem = {
  kind: string; _id: string; title?: string; text?: string; meta?: string;
  pinned?: boolean; dueAt?: string | null; at: string; href?: string;
  status?: string; score?: number | null; maxScore?: number; pct?: number | null; sessionId?: string | null;
  comments?: StreamComment[];
};

type DocItem = {
  _id: string; fileName: string; pages: number | null;
  sections: { _id: string; title: string; pageStart: number; pageEnd: number; mode: string; parseStatus: string; topics?: string[] }[];
};

type HomeworkItem = {
  _id: string; title: string; instructions: string; questions: string[];
  answerMode?: "file" | "per_question"; announcements?: { text: string; at: string }[];
  dueAt: string | null; createdAt?: string; status: string; score: number | null; maxScore: number;
  pct: number | null; feedback: string;
  submission: { _id: string; fileName: string; submittedAt: string; marks: number | null; feedback: string; answers?: { qIndex: number; text: string; fileName: string; hasFile: boolean }[] } | null;
};

type VivaItem = {
  _id: string; title: string; fileName: string; sectionTitle: string;
  count: number; difficulty: string; answerTimeSec: number; dueAt: string | null; createdAt?: string;
  status: string; score: number | null; maxScore: number; pct: number | null;
  attempts: number; sessionId: string | null;
};

type PerfItem = {
  _id: string; kind: "homework" | "viva"; title: string; dueAt: string | null;
  status: string; score: number | null; maxScore: number; pct: number | null;
  feedback?: string; sectionTitle?: string; at: string;
};

type ClassData = {
  classroom: { _id: string; name: string; description: string; teacher: string; students: number };
  studentsList?: { name: string; email: string }[];
  stats: { avgMarks: number | null; homeworkGraded: number; homeworkTotal: number; vivasCompleted: number; vivasTotal: number; docsCount: number; completionPct: number | null };
  performance: PerfItem[];
  homework: HomeworkItem[];
  vivas: VivaItem[];
  docs: DocItem[];
  stream: StreamItem[];
};

const MODE_LABEL: Record<string, string> = {
  full: "Read & Chat",
  assign: "AI Chat",
  see: "Outline Only",
};

export default function StudentClassroomDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const [startingViva, setStartingViva] = useState<string | null>(null);
  const [readModal, setReadModal] = useState<{ fileId: string; sections: { _id: string; title: string; pageStart: number; pageEnd: number }[]; initialSectionId?: string } | null>(null);
  const [docModal, setDocModal] = useState<DocItem | null>(null);
  const [data, setData] = useState<ClassData | null>(null);
  const [err, setErr] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);

  // Homework expand & upload state
  const [openHw, setOpenHw] = useState("");
  const [uploadingHw, setUploadingHw] = useState("");
  const [hwMsg, setHwMsg] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const targetHw = useRef("");

  const load = useCallback(() => {
    if (!id) return;
    api.get(`/api/student/classrooms/${id}/overview`)
      .then((r) => { setData(r.data); setErr(""); })
      .catch((e) => setErr(e?.response?.data?.message || "Couldn't load classroom"));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const sendComment = async (item: StreamItem) => {
    const key = `${item.kind}:${item._id}`;
    const text = (drafts[key] || "").trim();
    if (!text) return;
    setSending(key);
    try {
      await api.post(`/api/student/classrooms/${id}/comments`, { kind: item.kind, itemId: item._id, text });
      setDrafts((d) => ({ ...d, [key]: "" }));
      load();
    } finally {
      setSending(null);
    }
  };

  const pickFile = (hwId: string) => { targetHw.current = hwId; fileRef.current?.click(); };
  const uploadHw = async (f?: File) => {
    const hwId = targetHw.current;
    if (!f || !hwId) return;
    if (!/\.(pdf|docx?)$/i.test(f.name)) {
      setHwMsg((m) => ({ ...m, [hwId]: "Upload a PDF or Word file." }));
      return;
    }
    const fd = new FormData();
    fd.append("file", f);
    setUploadingHw(hwId);
    setHwMsg((m) => ({ ...m, [hwId]: "" }));
    try {
      await api.post(`/api/homework/${hwId}/submit`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      await load();
      setHwMsg((m) => ({ ...m, [hwId]: "Submitted." }));
    } catch (e: unknown) {
      setHwMsg((m) => ({ ...m, [hwId]: (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Upload failed" }));
    } finally {
      setUploadingHw("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (err) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 space-y-4">
        <Link href="/student/classrooms" className="text-xs font-label text-rust inline-flex items-center gap-1 hover:underline"><ArrowLeft size={13} /> Back to classes</Link>
        <div className="card p-6 text-sm text-rust">{err}</div>
      </div>
    );
  }

  if (!data) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading classroom" /></div>;

  const { classroom, studentsList = [], stats, performance, homework = [], vivas = [], docs, stream } = data;
  const upcoming = [...homework.map((h) => ({ ...h, kind: "homework" as const })), ...vivas.map((v) => ({ ...v, kind: "viva" as const }))]
    .filter((x) => x.dueAt && x.status === "pending")
    .sort((a, b) => new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime());

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <input ref={fileRef} type="file" hidden accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => uploadHw(e.target.files?.[0])} />

      {/* Header */}
      <div className="space-y-2">
        <Link href="/student/classrooms" className="text-xs font-label text-stone hover:text-rust inline-flex items-center gap-1"><ArrowLeft size={13} /> All classes</Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-label font-bold text-3xl tracking-tight">{classroom.name}</h1>
            <p className="text-sm text-stone mt-1">{classroom.teacher} · <span className="inline-flex items-center gap-1"><Users size={13} /> {classroom.students} students</span></p>
            {classroom.description && <p className="text-sm text-stone mt-1 max-w-2xl">{classroom.description}</p>}
          </div>
          <div className="card px-4 py-2.5 flex items-center gap-4">
            <div>
              <p className="font-label text-[10px] uppercase tracking-wider text-stone">Avg Marks</p>
              <p className="font-label font-bold text-xl text-rust">{stats.avgMarks != null ? `${stats.avgMarks}%` : "—"}</p>
            </div>
            <div className="h-8 w-px bg-line" />
            <div>
              <p className="font-label text-[10px] uppercase tracking-wider text-stone">Completion</p>
              <p className="font-label font-bold text-xl">{stats.completionPct != null ? `${stats.completionPct}%` : "—"}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {([
          ["overview", "Overview", LayoutDashboard],
          ["stream", `Stream (${stream.length})`, MessageSquare],
          ["assignments", `Assignments (${homework.length})`, FilePen],
          ["vivas", `Vivas (${vivas.length})`, Mic],
          ["docs", `Docs (${docs.length})`, FileText],
          ["students", `Students (${studentsList.length || classroom.students})`, Users],
          ["performance", "Performance", BarChart3],
          ["calendar", "Calendar", CalendarDays],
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

      {/* 1. OVERVIEW TAB */}
      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-4">
              <p className="text-xs text-stone">Average Marks</p>
              <p className="font-label font-bold text-3xl mt-2 text-rust">{stats.avgMarks != null ? `${stats.avgMarks}%` : "—"}</p>
              <p className="text-[11px] text-stone mt-1">Graded homework &amp; vivas</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-stone">Assignments</p>
              <p className="font-label font-bold text-3xl mt-2">{homework.length}</p>
              <p className="text-[11px] text-stone mt-1">{stats.homeworkGraded} graded</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-stone">Voice Vivas</p>
              <p className="font-label font-bold text-3xl mt-2">{vivas.length}</p>
              <p className="text-[11px] text-stone mt-1">{stats.vivasCompleted} completed</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-stone">Assigned Docs</p>
              <p className="font-label font-bold text-3xl mt-2">{stats.docsCount}</p>
              <p className="text-[11px] text-stone mt-1">Shared in this class</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6 items-start">
            {/* Assignments & Vivas snapshot */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold flex items-center gap-2"><Award size={16} className="text-rust" /> Upcoming &amp; Active Work</h2>
                <button type="button" onClick={() => setTab("assignments")} className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer">
                  All assignments <ArrowRight size={12} />
                </button>
              </div>
              <div className="card divide-y divide-line">
                {upcoming.length === 0 && homework.length === 0 && vivas.length === 0 ? (
                  <p className="p-5 text-sm text-stone">No assignments or vivas in this class yet.</p>
                ) : (
                  (upcoming.length ? upcoming : [...homework.map((h) => ({ ...h, kind: "homework" as const })), ...vivas.map((v) => ({ ...v, kind: "viva" as const }))])
                    .slice(0, 5)
                    .map((item) => (
                      <button key={`${item.kind}:${item._id}`} type="button" onClick={() => setTab(item.kind === "viva" ? "vivas" : "assignments")}
                        className="w-full text-left p-4 flex items-center gap-3 hover:bg-paper transition cursor-pointer">
                        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.kind === "viva" ? "bg-[#6b5ca5]/10 text-[#6b5ca5]" : "bg-rust/10 text-rust"}`}>
                          {item.kind === "viva" ? <Mic size={16} /> : <FilePen size={16} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{item.title}</p>
                          <p className="text-xs text-stone">{item.kind === "viva" ? "Voice Viva" : "Written Assignment"}{item.dueAt ? ` · due ${new Date(item.dueAt).toLocaleDateString()}` : ""}</p>
                        </div>
                        <span className="font-label text-[11px] px-2 py-0.5 rounded-full bg-rust/10 text-rust">
                          {item.pct != null ? `${item.pct}%` : item.status}
                        </span>
                      </button>
                    ))
                )}
              </div>
            </section>

            {/* Recent Stream & Docs snapshot */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold flex items-center gap-2"><MessageSquare size={16} className="text-rust" /> Latest in Stream</h2>
                <button type="button" onClick={() => setTab("stream")} className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer">
                  Open stream <ArrowRight size={12} />
                </button>
              </div>
              <div className="card divide-y divide-line">
                {stream.length === 0 ? (
                  <p className="p-5 text-sm text-stone">No announcements or posts yet.</p>
                ) : (
                  stream.slice(0, 5).map((item) => (
                    <button key={`ov:${item.kind}:${item._id}`} type="button" onClick={() => setTab("stream")}
                      className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-paper transition cursor-pointer">
                      <div className="min-w-0">
                        <span className="font-label text-[10px] uppercase tracking-wider text-rust">{item.kind}</span>
                        <p className="text-sm font-medium truncate mt-0.5">{item.title || item.text}</p>
                        {item.meta && <p className="text-xs text-stone truncate">{item.meta}</p>}
                      </div>
                      <span className="font-label text-[11px] text-stone shrink-0">{new Date(item.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                    </button>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 2. STREAM TAB */}
      {tab === "stream" && (
        <div className="space-y-4">
          {stream.length === 0 ? (
            <div className="card p-8 text-center text-sm text-stone">Nothing posted in this classroom stream yet.</div>
          ) : (
            stream.map((item) => {
              const key = `${item.kind}:${item._id}`;
              return (
                <article key={key} className="card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0">
                        {item.kind === "viva" ? <Mic size={16} /> : item.kind === "assignment" ? <FilePen size={16} /> : item.kind === "doc" ? <FileText size={16} /> : item.kind === "event" ? <CalendarDays size={16} /> : <MessageSquare size={16} />}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-label text-[10px] uppercase tracking-wider text-rust">{item.kind}</span>
                          {item.pinned && <span className="font-label text-[10px] text-stone inline-flex items-center gap-0.5"><Pin size={10} /> Pinned</span>}
                          {(item.status === "completed" || item.status === "graded") && (
                            <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] inline-flex items-center gap-1">
                              <CheckCircle2 size={10} /> Completed{item.pct != null ? ` · ${item.score}/${item.maxScore} (${item.pct}%)` : ""}
                            </span>
                          )}
                          {item.status === "submitted" && (
                            <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-char/10 text-char">Submitted</span>
                          )}
                        </div>
                        {item.title && (
                          item.kind === "viva" && item.status === "completed" && item.sessionId ? (
                            <Link href={`/student/vivas/${item.sessionId}/report`} className="font-semibold mt-0.5 inline-block text-char hover:text-rust hover:underline">
                              {item.title}
                            </Link>
                          ) : item.kind === "assignment" || item.kind === "viva" || item.kind === "doc" ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (item.kind === "assignment") { setTab("assignments"); setOpenHw(item._id); }
                                else if (item.kind === "viva") { setTab("vivas"); }
                                else if (item.kind === "doc") { setTab("docs"); }
                              }}
                              className="font-semibold mt-0.5 text-left text-char hover:text-rust hover:underline cursor-pointer"
                            >
                              {item.title}
                            </button>
                          ) : (
                            <p className="font-semibold mt-0.5">{item.title}</p>
                          )
                        )}
                        {item.text && <p className="text-sm whitespace-pre-wrap mt-1">{item.text}</p>}
                        {item.meta && <p className="text-xs text-stone mt-1">{item.meta}</p>}
                        {item.dueAt && item.status !== "completed" && item.status !== "graded" && (
                          <p className="text-xs text-rust mt-1">Due {new Date(item.dueAt).toLocaleString()}</p>
                        )}
                        {item.kind === "viva" && item.status === "completed" && item.sessionId && (
                          <Link href={`/student/vivas/${item.sessionId}/report`} className="inline-block mt-1.5 font-label text-xs text-rust hover:underline">
                            View Full Report →
                          </Link>
                        )}
                      </div>
                    </div>
                    <span className="font-label text-[11px] text-stone shrink-0">{new Date(item.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>

                  <div className="pl-12 pt-2 border-t border-line space-y-2">
                    {(item.comments || []).map((c) => (
                      <div key={c._id} className="text-xs bg-paper rounded-lg px-3 py-2 border border-line">
                        <span className="font-semibold">{c.name}</span>
                        {c.role === "teacher" && <span className="ml-1.5 font-label text-[10px] text-rust uppercase">Teacher</span>}
                        <span className="text-stone ml-2">{new Date(c.at).toLocaleString()}</span>
                        <p className="mt-1 text-char">{c.text}</p>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <input
                        value={drafts[key] || ""}
                        onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && sendComment(item)}
                        placeholder="Add a class comment…"
                        className="flex-1 rounded-lg border border-line bg-paper px-3 py-1.5 text-xs outline-none focus:border-rust"
                      />
                      <button type="button" onClick={() => sendComment(item)} disabled={sending === key}
                        className="rounded-lg bg-rust text-white px-3 py-1.5 text-xs font-label inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                        <Send size={12} /> Post
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* 3. ASSIGNMENTS TAB (Written Homework in this class) */}
      {tab === "assignments" && (
        <div className="card divide-y divide-line">
          {homework.length === 0 ? (
            <p className="p-6 text-sm text-stone">No written assignments in this classroom yet.</p>
          ) : (
            homework.map((h) => {
              const ex = openHw === h._id;
              const s = h.submission;
              const overdue = !s && h.dueAt && new Date(h.dueAt) < new Date();
              return (
                <div key={h._id} className="p-4 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FilePen size={16} /></span>
                    <button type="button" onClick={() => setOpenHw(ex ? "" : h._id)} className="min-w-0 flex-1 text-left cursor-pointer">
                      <p className="font-medium truncate flex items-center gap-1">{h.title} <ChevronDown size={13} className={`text-stone transition-transform ${ex ? "rotate-180" : ""}`} /></p>
                      <p className={`text-xs ${overdue ? "text-rust" : "text-stone"}`}>
                        {h.questions.length} question{h.questions.length === 1 ? "" : "s"} · {h.maxScore} marks
                        {h.createdAt ? ` · Assigned: ${new Date(h.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                        {h.dueAt ? ` · Due: ${new Date(h.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                        {s?.submittedAt ? ` · Submitted on: ${new Date(s.submittedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                      </p>
                    </button>
                    {s?.marks != null ? (
                      <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-1 inline-flex items-center gap-1">
                        <CheckCircle2 size={11} /> {s.marks}/{h.maxScore} ({h.pct}%)
                      </span>
                    ) : h.answerMode === "per_question" ? (
                      <button type="button" onClick={() => setOpenHw(ex ? "" : h._id)}
                        className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer">
                        <FilePen size={12} /> {s?.answers?.length ? `${s.answers.length}/${h.questions.length} answered` : "Answer"}
                      </button>
                    ) : (
                      <button type="button" onClick={() => pickFile(h._id)} disabled={uploadingHw === h._id}
                        className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                        {uploadingHw === h._id ? <Loader size={12} /> : <Upload size={12} />} {s ? "Re-upload" : "Upload answer"}
                      </button>
                    )}
                  </div>
                  {(ex || hwMsg[h._id]) && (
                    <div className="mt-3 pl-12 space-y-2">
                      {ex && s?.feedback && <p className="text-xs rounded-lg bg-paper border border-rust/30 px-3 py-2 font-medium">Teacher Feedback: {s.feedback}</p>}
                      {ex && h.instructions && <p className="whitespace-pre-wrap text-stone text-xs">{h.instructions}</p>}
                      {ex && h.answerMode === "per_question" && (
                        <PerQuestionAnswers
                          key={s?.submittedAt || h._id}
                          h={{ ...h, maxMarks: h.maxScore, teacher: classroom.teacher }}
                          onSaved={load}
                        />
                      )}
                      {ex && h.answerMode !== "per_question" && h.questions.length > 0 && (
                        <ol className="list-decimal pl-5 space-y-1 text-xs">
                          {h.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q}</li>)}
                        </ol>
                      )}
                      {s && h.answerMode !== "per_question" && <p className="text-xs text-stone inline-flex items-center gap-1"><FileText size={12} /> {s.fileName} · submitted {new Date(s.submittedAt).toLocaleString()}</p>}
                      {hwMsg[h._id] && <p className="text-xs text-rust">{hwMsg[h._id]}</p>}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 4. VIVAS TAB (All voice vivas in this class) */}
      {tab === "vivas" && (
        <div className="card divide-y divide-line">
          {vivas.length === 0 ? (
            <p className="p-6 text-sm text-stone">No voice vivas assigned to this classroom yet.</p>
          ) : (
            vivas.map((v) => (
              <div key={v._id} className="p-4 flex flex-wrap items-center gap-4 text-sm">
                <span className="w-9 h-9 rounded-xl bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center shrink-0"><Mic size={16} /></span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold truncate">{v.title}</p>
                    <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-[#6b5ca5]/10 text-[#6b5ca5] capitalize">
                      {v.difficulty}
                    </span>
                    <span className={`font-label text-[10px] px-2 py-0.5 rounded-full ${v.dueAt && v.pct == null && new Date(v.dueAt) < new Date() ? "bg-rust/12 text-rust" : "bg-paper border border-line text-stone"}`}>
                      {v.dueAt ? `Due: ${new Date(v.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "No due date"}
                    </span>
                  </div>
                  <p className="text-xs text-stone flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {v.createdAt && <span>Assigned: {new Date(v.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} ·</span>}
                    <span>{v.fileName}</span>
                  </p>
                  <p className="text-xs text-stone flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {v.sectionTitle && <span>Topic: <span className="text-char">{v.sectionTitle}</span> ·</span>}
                    <span>{v.count} question{v.count === 1 ? "" : "s"}</span>
                    <span>· {v.answerTimeSec}s/answer</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {v.pct != null ? (
                    <>
                      <span className="font-label text-xs rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-1">
                        {v.score}/{v.maxScore} ({v.pct}%)
                      </span>
                      {v.sessionId && (
                        <Link href={`/student/vivas/${v.sessionId}/report`} className="font-label text-xs rounded-lg border border-line bg-paper px-3 py-1.5 hover:border-rust hover:text-rust">
                          View Report
                        </Link>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={startingViva === v._id}
                      onClick={async () => {
                        setStartingViva(v._id);
                        try {
                          const { data: res } = await api.post(`/api/evaluation/assignments/${v._id}/start`);
                          const sid = res?.session?._id || res?.session?.sessionId;
                          if (sid) router.push(`/student/vivas/${sid}`);
                        } finally {
                          setStartingViva(null);
                        }
                      }}
                      className="font-label text-xs rounded-lg bg-[#6b5ca5] text-white px-3.5 py-1.5 inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
                    >
                      {startingViva === v._id ? <Loader size={12} /> : <Play size={12} />}
                      {v.status === "in_progress" ? "Resume Viva" : "Start Viva"}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 5. DOCS TAB */}
      {tab === "docs" && (
        <div className="grid md:grid-cols-2 gap-4">
          {docs.length === 0 ? (
            <div className="card p-6 text-sm text-stone md:col-span-2">No documents assigned to this classroom yet.</div>
          ) : (
            docs.map((d) => {
              const readable = d.sections.filter((s) => s.mode === "full");
              return (
              <div key={d._id} className="card p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center shrink-0"><BookOpen size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setDocModal(d)}
                      className="font-semibold truncate hover:text-rust hover:underline inline-flex items-center gap-1 max-w-full text-left cursor-pointer"
                    >
                      <span className="truncate">{d.fileName}</span>
                      <ArrowRight size={13} className="shrink-0" />
                    </button>
                    <p className="text-xs text-stone">{d.sections.length} section{d.sections.length === 1 ? "" : "s"} accessible{d.pages ? ` · ${d.pages} pages` : ""}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDocModal(d)}
                      className="font-label text-xs rounded-lg border border-line bg-paper px-3 py-1.5 inline-flex items-center gap-1 hover:border-rust hover:text-rust cursor-pointer"
                    >
                      Open <ArrowRight size={12} />
                    </button>
                    {readable.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setReadModal({ fileId: d._id, sections: readable })}
                        className="font-label text-xs rounded-lg border border-[#2f6f6a]/40 bg-[#2f6f6a]/10 text-[#2f6f6a] px-3 py-1.5 inline-flex items-center gap-1 hover:bg-[#2f6f6a] hover:text-white cursor-pointer transition-colors"
                      >
                        Read <ArrowRight size={12} />
                      </button>
                    )}
                    {d.sections.some((s) => s.mode === "full" || s.mode === "assign") && (
                      <Link
                        href={`/student/chat/chat-${Date.now()}?${new URLSearchParams({
                          fileId: d._id,
                          fileName: d.fileName,
                        }).toString()}`}
                        className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1 hover:opacity-90"
                      >
                        + Chat
                      </Link>
                    )}
                  </div>
                </div>
                <ul className="space-y-1.5">
                  {d.sections.map((s) => {
                    const canChat = s.mode === "full" || s.mode === "assign";
                    return (
                      <li key={s._id} className="rounded-lg border border-line bg-paper px-3 py-2 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <Link href={`/student/docs/${d._id}/sections/${s._id}`} className="font-medium truncate block text-rust underline underline-offset-2 hover:opacity-80">
                              {s.title}
                            </Link>
                            <p className="text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-rust/10 text-rust">
                              {MODE_LABEL[s.mode] || s.mode}
                            </span>
                            {s.mode === "full" && (
                              <button
                                type="button"
                                onClick={() => setReadModal({ fileId: d._id, sections: readable, initialSectionId: s._id })}
                                className="font-label text-[11px] rounded-lg border border-[#2f6f6a]/40 text-[#2f6f6a] px-2 py-1 inline-flex items-center gap-1 hover:bg-[#2f6f6a] hover:text-white cursor-pointer"
                              >
                                Read <ArrowRight size={11} />
                              </button>
                            )}
                            {canChat && (
                              <Link
                                href={`/student/chat/chat-${Date.now()}?${new URLSearchParams({
                                  fileId: d._id,
                                  fileName: d.fileName,
                                  sectionId: s._id,
                                  sectionTitle: s.title,
                                  pageStart: String(s.pageStart),
                                  pageEnd: String(s.pageEnd),
                                }).toString()}`}
                                className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90"
                              >
                                + Chat
                              </Link>
                            )}
                          </div>
                        </div>
                        {s.topics && s.topics.length > 0 && (
                          <p className="text-[11px] text-stone">
                            <span className="text-char font-medium">Parsed topics:</span> {s.topics.join(" · ")}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })
          )}
        </div>
      )}

      {/* 6. STUDENTS TAB */}
      {tab === "students" && (
        <div className="card divide-y divide-line">
          {studentsList.length === 0 ? (
            <p className="p-6 text-sm text-stone">No students in this classroom yet.</p>
          ) : (
            studentsList.map((st) => (
              <div key={st.email} className="p-4 flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-rust/10 text-rust font-label text-xs font-bold flex items-center justify-center shrink-0">
                  {(st.name || st.email || "S")[0].toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{st.name || st.email.split("@")[0]}</p>
                  <p className="text-xs text-stone truncate">{st.email}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 7. PERFORMANCE TAB */}
      {tab === "performance" && (
        <div className="card divide-y divide-line">
          {performance.length === 0 ? (
            <p className="p-6 text-sm text-stone">No assignments or vivas in this classroom yet.</p>
          ) : (
            performance.map((p) => (
              <div key={`${p.kind}:${p._id}`} className="p-4 flex items-center gap-4">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${p.kind === "viva" ? "bg-[#6b5ca5]/10 text-[#6b5ca5]" : "bg-rust/10 text-rust"}`}>
                  {p.kind === "viva" ? <Mic size={16} /> : <FilePen size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm truncate">{p.title}</p>
                  <p className="text-xs text-stone">
                    {p.kind === "viva" ? "Voice Viva" : "Written Assignment"}
                    {p.sectionTitle ? ` · ${p.sectionTitle}` : ""}
                    {p.dueAt ? ` · due ${new Date(p.dueAt).toLocaleDateString()}` : ""}
                  </p>
                  {p.feedback && <p className="text-xs text-char bg-paper border border-line rounded-md px-2.5 py-1.5 mt-2">Feedback: {p.feedback}</p>}
                </div>
                <div className="text-right shrink-0">
                  {p.pct != null ? (
                    <>
                      <p className="font-label font-bold text-sm text-[#2f6f6a]">{p.score}/{p.maxScore}</p>
                      <p className="font-label text-[11px] text-stone">{p.pct}%</p>
                    </>
                  ) : (
                    <span className="font-label text-[11px] px-2 py-0.5 rounded-full bg-rust/10 text-rust">{p.status}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 7. CLASS CALENDAR TAB */}
      {tab === "calendar" && (
        <StudentCalendarView initialClassId={classroom._id} lockClass />
      )}
      {docModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setDocModal(null)}>
          <div className="card w-full max-w-2xl p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center shrink-0">
                  <BookOpen size={18} />
                </span>
                <div className="min-w-0">
                  <p className="font-label text-[10px] uppercase tracking-wider text-rust">{data.classroom.name}</p>
                  <h3 className="font-semibold text-base truncate">{docModal.fileName}</h3>
                  <p className="text-xs text-stone">
                    {docModal.sections.length} section{docModal.sections.length === 1 ? "" : "s"} accessible
                    {docModal.pages ? ` · ${docModal.pages} pages` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {docModal.sections.some((x) => x.mode === "full") && (
                  <button
                    type="button"
                    onClick={() => {
                      const readable = docModal.sections.filter((x) => x.mode === "full");
                      setDocModal(null);
                      setReadModal({ fileId: docModal._id, sections: readable });
                    }}
                    className="font-label text-xs rounded-lg bg-[#2f6f6a] text-white px-3 py-1.5 inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                  >
                    Read Book <ArrowRight size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDocModal(null)}
                  className="rounded-lg px-2 py-1 text-stone hover:text-char hover:bg-paper cursor-pointer text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            <ul className="space-y-2 overflow-y-auto pr-1">
              {docModal.sections.map((s) => {
                const readable = docModal.sections.filter((x) => x.mode === "full");
                const canChat = s.mode === "full" || s.mode === "assign";
                return (
                  <li key={s._id} className="rounded-xl border border-line bg-paper p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/student/docs/${docModal._id}/sections/${s._id}`} className="font-semibold text-sm text-rust underline underline-offset-2 truncate block hover:opacity-80">
                          {s.title}
                        </Link>
                        <p className="text-[11px] text-stone">Pages {s.pageStart}–{s.pageEnd}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-rust/10 text-rust">
                          {MODE_LABEL[s.mode] || s.mode}
                        </span>
                        {s.mode === "full" && (
                          <button
                            type="button"
                            onClick={() => {
                              setDocModal(null);
                              setReadModal({ fileId: docModal._id, sections: readable, initialSectionId: s._id });
                            }}
                            className="font-label text-[11px] rounded-lg border border-[#2f6f6a]/40 text-[#2f6f6a] px-2.5 py-1 inline-flex items-center gap-1 hover:bg-[#2f6f6a] hover:text-white cursor-pointer"
                          >
                            Read <ArrowRight size={11} />
                          </button>
                        )}
                        {canChat && (
                          <Link
                            href={`/student/chat/chat-${Date.now()}?${new URLSearchParams({
                              fileId: docModal._id,
                              fileName: docModal.fileName,
                              sectionId: s._id,
                              sectionTitle: s.title,
                              pageStart: String(s.pageStart),
                              pageEnd: String(s.pageEnd),
                            }).toString()}`}
                            className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90"
                          >
                            + Chat
                          </Link>
                        )}
                      </div>
                    </div>
                    {s.topics && s.topics.length > 0 && (
                      <div className="pt-1 border-t border-line/60">
                        <p className="text-[11px] font-medium text-stone mb-1">Parsed topics ({s.topics.length}):</p>
                        <div className="flex flex-wrap gap-1.5">
                          {s.topics.map((t, i) => (
                            <span key={i} className="text-[11px] px-2 py-0.5 rounded-md bg-paper-2 border border-line text-char">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {readModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 md:p-6" onClick={() => setReadModal(null)}>
          <div className="w-full max-w-4xl h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <PdfReaderPanel
              fileId={readModal.fileId}
              sections={readModal.sections}
              initialSectionId={readModal.initialSectionId}
              fullWidth
              onClose={() => setReadModal(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
