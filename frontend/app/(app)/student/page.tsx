"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  School, FileText, ClipboardList, Award, Mail, Check, X,
  Mic, FilePen, ArrowRight, Users, Building2,
} from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { STUDENT_CHANGED } from "@/components/student/StudentShell";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import BlurText from "@/components/reactbits/BlurText";

type Kpis = {
  classrooms: number;
  assignmentsTotal: number;
  assignmentsPending: number;
  docs: number;
  avgMarks: number | null;
  gradedCount: number;
};

type ClassItem = {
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
};

type AssignItem = {
  _id: string;
  kind: "homework" | "viva";
  title: string;
  classroom: string;
  dueAt: string | null;
  status: string;
  score: number | null;
  maxScore: number;
  pct: number | null;
  feedback?: string;
};

type Invite = {
  _id: string;
  type: string;
  status: string | null;
  actorName: string;
  body: string;
  createdAt: string;
  data: { groupName?: string };
};

export default function StudentOverviewPage() {
  const [data, setData] = useState<{
    kpis: Kpis;
    classrooms: ClassItem[];
    assignments: AssignItem[];
    marks: AssignItem[];
  } | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");

  const load = useCallback(() => {
    api.get("/api/student/overview").then((r) => setData(r.data)).catch(() => setData({
      kpis: { classrooms: 0, assignmentsTotal: 0, assignmentsPending: 0, docs: 0, avgMarks: null, gradedCount: 0 },
      classrooms: [],
      assignments: [],
      marks: [],
    }));
    api.get("/api/notifications")
      .then((r) => setInvites((r.data.items || []).filter((n: Invite) => n.type === "class_invite" && n.status === "pending")))
      .catch(() => setInvites([]));
  }, []);

  useEffect(() => {
    try { setTimeout(() => setName((JSON.parse(localStorage.getItem("user") || "{}").name || "").split(" ")[0]), 0); } catch {}
    load();
    window.addEventListener(STUDENT_CHANGED, load);
    return () => window.removeEventListener(STUDENT_CHANGED, load);
  }, [load]);

  const respond = async (id: string, accept: boolean) => {
    setBusy(id);
    try {
      await api.post(`/api/notifications/${id}/respond`, { accept });
      load();
      window.dispatchEvent(new Event(STUDENT_CHANGED));
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading overview" /></div>;

  const { kpis, classrooms, assignments, marks } = data;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-8 font-sans">
      <div>
        <span className="inline-flex items-center rounded-full border border-line bg-paper-2 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-[0.16em] text-rust">Overview</span>
        <BlurText
          text={`Hi${name ? ` ${name}` : ""}.`}
          delay={45}
          animateBy="words"
          direction="bottom"
          className="text-3xl font-semibold tracking-tight text-char mt-2"
        />
        <p className="text-stone text-sm mt-1">Your classes, assignments, assigned docs, and marks in one place.</p>
      </div>

      {/* KPIs */}
      <AnimatedContent>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link href="/student/classrooms" className="block group">
            <SpotlightCard variant="surface" className="p-4 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-stone text-xs">
                <span className="font-medium group-hover:text-char transition-colors">Classes</span>
                <span className="w-8 h-8 rounded-xl border border-line bg-paper text-rust flex items-center justify-center"><School size={15} /></span>
              </div>
              <p className="font-semibold text-2xl tabular-nums text-char mt-2.5">{kpis.classrooms}</p>
              <p className="text-[11px] text-stone mt-1">Joined classrooms</p>
            </SpotlightCard>
          </Link>
          <Link href="/student/assignments" className="block group">
            <SpotlightCard variant="surface" className="p-4 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-stone text-xs">
                <span className="font-medium group-hover:text-char transition-colors">Assignments</span>
                <span className="w-8 h-8 rounded-xl border border-line bg-paper text-rust flex items-center justify-center"><ClipboardList size={15} /></span>
              </div>
              <p className="font-semibold text-2xl tabular-nums text-char mt-2.5">{kpis.assignmentsTotal}</p>
              <p className="text-[11px] text-stone mt-1">{kpis.assignmentsPending} pending</p>
            </SpotlightCard>
          </Link>
          <Link href="/student/docs" className="block group">
            <SpotlightCard variant="surface" className="p-4 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-stone text-xs">
                <span className="font-medium group-hover:text-char transition-colors">Assigned Docs</span>
                <span className="w-8 h-8 rounded-xl border border-line bg-paper text-[#2f6f6a] flex items-center justify-center"><FileText size={15} /></span>
              </div>
              <p className="font-semibold text-2xl tabular-nums text-char mt-2.5">{kpis.docs}</p>
              <p className="text-[11px] text-stone mt-1">Study materials</p>
            </SpotlightCard>
          </Link>
          <Link href="/student/results" className="block group">
            <SpotlightCard variant="surface" className="p-4 h-full transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="flex items-center justify-between text-stone text-xs">
                <span className="font-medium group-hover:text-char transition-colors">Avg Marks</span>
                <span className="w-8 h-8 rounded-xl border border-line bg-paper text-[#6b5ca5] flex items-center justify-center"><Award size={15} /></span>
              </div>
              <p className="font-semibold text-2xl tabular-nums text-char mt-2.5">{kpis.avgMarks != null ? `${kpis.avgMarks}%` : "—"}</p>
              <p className="text-[11px] text-stone mt-1">{kpis.gradedCount} graded</p>
            </SpotlightCard>
          </Link>
        </div>
      </AnimatedContent>

      {/* Pending Invitations */}
      {invites.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><Mail size={16} className="text-rust" /> Class Invitations</h2>
          <div className="grid md:grid-cols-2 gap-3">
            {invites.map((n) => (
              <div key={n._id} className="card p-4 border-rust/30 flex gap-3 items-start">
                <span className="w-10 h-10 rounded-xl bg-rust text-white flex items-center justify-center shrink-0"><School size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{n.data?.groupName || "Classroom"}</p>
                  <p className="text-xs text-stone">Invited by {n.actorName}</p>
                  <div className="flex gap-2 mt-3">
                    <button type="button" onClick={() => respond(n._id, true)} disabled={busy === n._id}
                      className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                      <Check size={13} /> Join class
                    </button>
                    <button type="button" onClick={() => respond(n._id, false)} disabled={busy === n._id}
                      className="font-label text-xs rounded-lg border border-line bg-paper-2 px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                      <X size={13} /> Decline
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* All Classes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold flex items-center gap-2"><School size={16} className="text-rust" /> All Classes</h2>
          <Link href="/student/classrooms" className="text-xs text-rust hover:underline inline-flex items-center gap-1">View all <ArrowRight size={12} /></Link>
        </div>
        {classrooms.length === 0 ? (
          <div className="card p-6 text-sm text-stone">No classrooms yet. Accept a teacher invitation to get started.</div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
            {classrooms.map((c) => (
              <Link
                key={c._id}
                href={`/student/classrooms/${c._id}`}
                className="group shrink-0 w-[280px] sm:w-[300px] snap-start card p-5 flex flex-col justify-between hover:-translate-y-0.5 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone">
                      {c.institution ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-line/60 px-2 py-0.5 font-medium text-char">
                          <Building2 size={10} className="shrink-0" />
                          <span className="truncate">{c.institution}</span>
                        </span>
                      ) : (
                        <span className="rounded-md bg-line/60 px-2 py-0.5 font-medium text-char">Classroom</span>
                      )}
                      <span className="truncate">{c.teacher}</span>
                    </div>
                    <p className="font-semibold text-[15px] text-char truncate mt-2 group-hover:text-rust transition-colors">
                      {c.name}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-full border-2 border-rust/30 bg-rust/[0.06] flex items-center justify-center shrink-0 text-rust group-hover:bg-rust group-hover:text-paper-2 transition-colors">
                    <ArrowRight size={14} />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs text-stone">
                  <div className="flex gap-3">
                    <span className="inline-flex items-center gap-1"><Users size={12} /> {c.students}</span>
                    <span className="inline-flex items-center gap-1"><FileText size={12} /> {c.docsCount} docs</span>
                  </div>
                  <span className="font-mono text-char font-medium">
                    {c.avgMarks != null ? `Avg ${c.avgMarks}%` : `${c.pendingCount} due`}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* All Assignments + All Marks */}
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><ClipboardList size={16} className="text-rust" /> All Assignments</h2>
            <Link href="/student/assignments" className="text-xs text-rust hover:underline inline-flex items-center gap-1">Open all <ArrowRight size={12} /></Link>
          </div>
          <SpotlightCard variant="surface" className="divide-y divide-line">
            {assignments.length === 0 ? (
              <p className="p-5 text-sm text-stone">No assignments yet.</p>
            ) : (
              assignments.slice(0, 6).map((a) => (
                <Link key={`${a.kind}:${a._id}`} href="/student/assignments" className="p-4 flex items-center gap-3 hover:bg-line/25 transition-colors">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${a.kind === "viva" ? "bg-[#6b5ca5]/10 text-[#6b5ca5]" : "bg-rust/10 text-rust"}`}>
                    {a.kind === "viva" ? <Mic size={16} /> : <FilePen size={16} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{a.title}</p>
                    <p className="text-xs text-stone truncate">{a.classroom}{a.dueAt ? ` · due ${new Date(a.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>
                  </div>
                  <span className={`font-label text-[11px] px-2 py-0.5 rounded-full ${
                    a.status === "graded" || a.status === "completed"
                      ? "bg-[#2f6f6a]/12 text-[#2f6f6a]"
                      : a.status === "submitted"
                        ? "bg-char/10 text-char"
                        : "bg-rust/10 text-rust"
                  }`}>
                    {a.pct != null ? `${a.pct}%` : a.status}
                  </span>
                </Link>
              ))
            )}
          </SpotlightCard>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><Award size={16} className="text-rust" /> All Marks</h2>
            <Link href="/student/results" className="text-xs text-rust hover:underline inline-flex items-center gap-1">Full results <ArrowRight size={12} /></Link>
          </div>
          <SpotlightCard variant="surface" className="divide-y divide-line">
            {marks.length === 0 ? (
              <p className="p-5 text-sm text-stone">No graded work yet. Marks will appear here once graded.</p>
            ) : (
              marks.slice(0, 6).map((m) => (
                <Link key={`m:${m.kind}:${m._id}`} href="/student/results" className="p-4 flex items-center gap-3 hover:bg-line/25 transition-colors">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{m.title}</p>
                    <p className="text-xs text-stone truncate">{m.classroom} · {m.kind === "viva" ? "Voice Viva" : "Written"}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-sm">{m.score}/{m.maxScore}</p>
                    <p className="font-mono text-[11px] text-stone">{m.pct}%</p>
                  </div>
                </Link>
              ))
            )}
          </SpotlightCard>
        </section>
      </div>
    </div>
  );
}
