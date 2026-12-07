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

const COLORS = ["#c4622d", "#2f6f6a", "#6b5ca5", "#d9a441", "#1c1a17"];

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
    <div className="w-full px-5 lg:px-8 py-6 space-y-8">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Overview</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Hi{name ? ` ${name}` : ""}.</h1>
        <p className="text-stone text-sm mt-1">Your classes, assignments, assigned docs, and marks in one place.</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/student/classrooms" className="card p-4 hover:border-rust/40 transition">
          <div className="flex items-center justify-between text-stone text-xs">
            <span>Classes</span>
            <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center"><School size={16} /></span>
          </div>
          <p className="font-label font-bold text-2xl mt-2">{kpis.classrooms}</p>
          <p className="text-[11px] text-stone mt-1">Joined classrooms</p>
        </Link>
        <Link href="/student/assignments" className="card p-4 hover:border-rust/40 transition">
          <div className="flex items-center justify-between text-stone text-xs">
            <span>Assignments</span>
            <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust flex items-center justify-center"><ClipboardList size={16} /></span>
          </div>
          <p className="font-label font-bold text-2xl mt-2">{kpis.assignmentsTotal}</p>
          <p className="text-[11px] text-stone mt-1">{kpis.assignmentsPending} pending</p>
        </Link>
        <Link href="/student/docs" className="card p-4 hover:border-rust/40 transition">
          <div className="flex items-center justify-between text-stone text-xs">
            <span>Assigned Docs</span>
            <span className="w-8 h-8 rounded-lg bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center"><FileText size={16} /></span>
          </div>
          <p className="font-label font-bold text-2xl mt-2">{kpis.docs}</p>
          <p className="text-[11px] text-stone mt-1">Study materials</p>
        </Link>
        <Link href="/student/results" className="card p-4 hover:border-rust/40 transition">
          <div className="flex items-center justify-between text-stone text-xs">
            <span>Avg Marks</span>
            <span className="w-8 h-8 rounded-lg bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center"><Award size={16} /></span>
          </div>
          <p className="font-label font-bold text-2xl mt-2">{kpis.avgMarks != null ? `${kpis.avgMarks}%` : "—"}</p>
          <p className="text-[11px] text-stone mt-1">{kpis.gradedCount} graded</p>
        </Link>
      </div>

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
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classrooms.map((c, i) => (
              <Link key={c._id} href={`/student/classrooms/${c._id}`} className="card overflow-hidden hover:border-rust/40 transition group">
                <div className="h-20 px-4 py-3 text-white flex flex-col justify-between" style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}cc)` }}>
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <p className="font-semibold truncate group-hover:underline">{c.name}</p>
                    {c.institution && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium shrink-0 max-w-[45%]" title={c.institution}>
                        <Building2 size={10} className="shrink-0" />
                        <span className="truncate">{c.institution}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs opacity-90 truncate">{c.teacher}</p>
                </div>
                <div className="p-4 flex items-center justify-between text-xs text-stone">
                  <div className="flex gap-3">
                    <span className="inline-flex items-center gap-1"><Users size={12} />{c.students}</span>
                    <span className="inline-flex items-center gap-1"><FileText size={12} />{c.docsCount} docs</span>
                  </div>
                  <span className="font-label text-char font-medium">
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
          <div className="card divide-y divide-line">
            {assignments.length === 0 ? (
              <p className="p-5 text-sm text-stone">No assignments yet.</p>
            ) : (
              assignments.slice(0, 6).map((a) => (
                <Link key={`${a.kind}:${a._id}`} href="/student/assignments" className="p-4 flex items-center gap-3 hover:bg-paper transition">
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
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><Award size={16} className="text-rust" /> All Marks</h2>
            <Link href="/student/results" className="text-xs text-rust hover:underline inline-flex items-center gap-1">Full results <ArrowRight size={12} /></Link>
          </div>
          <div className="card divide-y divide-line">
            {marks.length === 0 ? (
              <p className="p-5 text-sm text-stone">No graded work yet. Marks will appear here once graded.</p>
            ) : (
              marks.slice(0, 6).map((m) => (
                <Link key={`m:${m.kind}:${m._id}`} href="/student/results" className="p-4 flex items-center gap-3 hover:bg-paper transition">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{m.title}</p>
                    <p className="text-xs text-stone truncate">{m.classroom} · {m.kind === "viva" ? "Voice Viva" : "Written"}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-label font-bold text-sm">{m.score}/{m.maxScore}</p>
                    <p className="font-label text-[11px] text-stone">{m.pct}%</p>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
