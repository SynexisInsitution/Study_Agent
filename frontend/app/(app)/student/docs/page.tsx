"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, FileText, Search, School } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";

type DocSection = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus: string; mode: string };
type DocRow = {
  _id: string;
  fileName: string;
  fileSize?: number;
  pages: number | null;
  uploadedAt: string;
  teacher: string;
  classes: { _id: string; name: string }[];
  sections: DocSection[];
};
type ClassOpt = { _id: string; name: string };

const MODE_LABEL: Record<string, { label: string; cls: string }> = {
  full: { label: "Read & Chat", cls: "bg-[#2f6f6a]/12 text-[#2f6f6a]" },
  assign: { label: "AI Chat", cls: "bg-rust/10 text-rust" },
  see: { label: "Outline Only", cls: "bg-line text-stone" },
};

export default function StudentDocsPage() {
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [classrooms, setClassrooms] = useState<ClassOpt[]>([]);
  const [q, setQ] = useState("");
  const [clsFilter, setClsFilter] = useState("all");

  useEffect(() => {
    api.get("/api/student/docs")
      .then((r) => {
        setDocs(r.data.docs || []);
        setClassrooms(r.data.classrooms || []);
      })
      .catch(() => setDocs([]));
  }, []);

  const filtered = useMemo(() => {
    if (!docs) return [];
    const term = q.trim().toLowerCase();
    return docs.filter((d) => {
      if (clsFilter !== "all" && !d.classes.some((c) => c._id === clsFilter)) return false;
      if (term && !d.fileName.toLowerCase().includes(term) && !d.sections.some((s) => s.title.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [docs, q, clsFilter]);

  if (!docs) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading assigned docs" /></div>;

  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-8 space-y-6">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Docs</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Assigned Docs</h1>
        <p className="text-stone text-sm mt-1">All study materials shared with you across your classrooms, with your permitted sections.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 border border-line bg-paper-2 rounded-lg px-3 py-2 flex-1 min-w-[220px] max-w-sm focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs or sections…" className="bg-transparent outline-none text-sm w-full" />
        </label>
        <select
          value={clsFilter}
          onChange={(e) => setClsFilter(e.target.value)}
          className="border border-line bg-paper-2 rounded-lg px-3 py-2 text-sm outline-none focus:border-rust"
        >
          <option value="all">All classrooms</option>
          {classrooms.map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-stone">
          {docs.length === 0 ? "No documents have been assigned to you yet." : "No documents match your filter."}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((d) => (
            <article key={d._id} className="card p-5 space-y-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center shrink-0"><BookOpen size={18} /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold truncate">{d.fileName}</h2>
                  <p className="text-xs text-stone mt-0.5">
                    {d.teacher} · {d.sections.length} section{d.sections.length === 1 ? "" : "s"}{d.pages ? ` · ${d.pages} pages` : ""}
                  </p>
                  {d.classes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {d.classes.map((c) => (
                        <Link key={c._id} href={`/student/classrooms/${c._id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-label px-2 py-0.5 rounded-md border border-line bg-paper hover:border-rust hover:text-rust">
                          <School size={11} /> {c.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <ul className="space-y-1.5">
                {d.sections.map((s) => {
                  const m = MODE_LABEL[s.mode] || { label: s.mode, cls: "bg-line text-stone" };
                  return (
                    <li key={s._id} className="flex items-center justify-between gap-2 text-xs rounded-lg border border-line bg-paper px-3 py-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <FileText size={13} className="text-rust shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{s.title}</p>
                          <p className="text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd}</p>
                        </div>
                      </div>
                      <span className={`font-label text-[10px] px-2 py-0.5 rounded-full shrink-0 ${m.cls}`}>{m.label}</span>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
