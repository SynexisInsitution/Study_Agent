"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Mic, FilePen, Play, CheckCircle2, ArrowRight } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import StudentHomework from "@/components/student/StudentHomework";

type VivaItem = {
  _id: string;
  title: string;
  classroom: string;
  teacher?: string;
  fileName?: string;
  sectionTitle?: string;
  count?: number;
  difficulty?: string;
  answerTimeSec?: number;
  createdAt?: string;
  dueAt: string | null;
  status: string;
  score: number | null;
  maxScore: number;
  pct: number | null;
  sessionId?: string | null;
};

export default function StudentAssignmentsPage() {
  const router = useRouter();
  const [vivas, setVivas] = useState<VivaItem[] | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/api/student/overview")
      .then((r) => setVivas((r.data.assignments || []).filter((a: { kind: string }) => a.kind === "viva")))
      .catch(() => setVivas([]));
  }, []);

  const startViva = async (v: VivaItem) => {
    setStarting(v._id);
    setErr("");
    try {
      const { data } = await api.post(`/api/evaluation/assignments/${v._id}/start`);
      const sid = data?.session?._id || data?.session?.sessionId;
      if (sid) router.push(`/student/vivas/${sid}`);
      else setErr("Could not open viva session.");
    } catch (e: unknown) {
      setErr((e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Couldn't start viva");
    } finally {
      setStarting(null);
    }
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-8">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Assignments</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">All Assignments</h1>
        <p className="text-stone text-sm mt-1">Submit written homework and take assigned voice vivas.</p>
      </div>

      {err && <div className="card border-rust/40 p-3 text-xs text-rust">{err}</div>}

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
              <div key={v._id} className="p-4 flex flex-wrap items-center gap-3 text-sm">
                <span className="w-9 h-9 rounded-xl bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center shrink-0"><Mic size={16} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium truncate">{v.title}</p>
                    <span className="font-label text-[10px] px-2 py-0.5 rounded-md border border-line bg-paper text-char">{v.classroom}</span>
                  </div>
                  <p className="text-xs text-stone mt-0.5">
                    By {v.teacher || "Teacher"}
                    {v.createdAt ? ` · assigned ${new Date(v.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                    {v.dueAt ? ` · due ${new Date(v.dueAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}
                    {v.fileName ? ` · ${v.fileName}` : ""}
                    {v.sectionTitle ? ` · ${v.sectionTitle}` : ""}
                    {v.count ? ` · ${v.count} questions · ${v.difficulty}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {v.pct != null ? (
                    <>
                      <span className="font-label text-xs px-2.5 py-1 rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] inline-flex items-center gap-1">
                        <CheckCircle2 size={12} /> {v.score}/{v.maxScore} ({v.pct}%)
                      </span>
                      <Link href={v.sessionId ? `/student/vivas/${v.sessionId}/report` : "/student/results"} className="font-label text-xs rounded-lg border border-line bg-paper px-3 py-1.5 hover:border-rust inline-flex items-center gap-1">
                        View Report <ArrowRight size={12} />
                      </Link>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startViva(v)}
                      disabled={starting === v._id}
                      className="font-label text-xs rounded-lg bg-[#6b5ca5] text-white px-3.5 py-1.5 inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
                    >
                      {starting === v._id ? <Loader size={12} /> : <Play size={12} />}
                      {v.status === "in_progress" ? "Resume Viva" : "Start Viva"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
