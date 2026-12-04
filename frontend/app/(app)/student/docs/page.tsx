"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, FileText, Search, School, ChevronDown, Plus, ArrowRight } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PdfReaderPanel } from "@/src/chat/[id]/components/PdfReaderPanel";

type DocSection = {
  _id: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  parseStatus: string;
  mode: string;
  topics?: string[];
};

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
  const router = useRouter();
  const searchParams = useSearchParams();
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [classrooms, setClassrooms] = useState<ClassOpt[]>([]);
  const [q, setQ] = useState("");
  const [clsFilter, setClsFilter] = useState(() => searchParams?.get("classId") || "all");
  const [openId, setOpenId] = useState<string | null>(() => searchParams?.get("doc") || null);
  const [readModal, setReadModal] = useState<{ fileId: string; sections: DocSection[]; initialSectionId?: string } | null>(null);

  useEffect(() => {
    const docParam = searchParams?.get("doc");
    if (docParam) setOpenId(docParam);
  }, [searchParams]);

  const startSectionChat = (d: DocRow, s: DocSection) => {
    const p = new URLSearchParams({
      fileId: d._id,
      fileName: d.fileName,
      sectionId: s._id,
      sectionTitle: s.title,
      pageStart: String(s.pageStart),
      pageEnd: String(s.pageEnd),
    });
    router.push(`/student/chat/chat-${Date.now()}?${p.toString()}`);
  };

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
    return docs
      .map((d) => ({
        ...d,
        sections: d.sections.filter((s) => (!s.parseStatus || s.parseStatus === "parsed") && (s.topics || []).length > 0),
      }))
      .filter((d) => d.sections.length > 0)
      .filter((d) => {
        if (clsFilter !== "all" && !d.classes.some((c) => c._id === clsFilter)) return false;
        if (
          term &&
          !d.fileName.toLowerCase().includes(term) &&
          !d.sections.some((s) => s.title.toLowerCase().includes(term) || (s.topics || []).some((t) => t.toLowerCase().includes(term)))
        ) {
          return false;
        }
        return true;
      });
  }, [docs, q, clsFilter]);

  if (!docs) return <div className="py-20 flex justify-center"><Loader size={36} label="Loading assigned docs" /></div>;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Docs</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Assigned Docs &amp; Topics</h1>
        <p className="text-stone text-sm mt-1">Only documents and topics assigned to you across your classrooms.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 border border-line bg-paper-2 rounded-lg px-3 py-2 flex-1 min-w-[220px] max-w-sm focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs or assigned topics…" className="bg-transparent outline-none text-sm w-full" />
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
          {docs.length === 0 ? "No documents or topics have been assigned to you yet." : "No assigned docs match your filter."}
        </div>
      ) : (
        <div className="card divide-y divide-line">
          {filtered.map((d) => {
            const expanded = openId === d._id;
            const readable = d.sections.filter((s) => s.mode === "full");
            return (
              <div key={d._id} className="p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center shrink-0"><BookOpen size={18} /></span>
                  <button type="button" onClick={() => setOpenId(expanded ? null : d._id)} className="min-w-0 flex-1 text-left cursor-pointer">
                    <p className="font-semibold text-sm truncate flex items-center gap-1.5">
                      {d.fileName}
                      <ChevronDown size={14} className={`text-stone transition-transform ${expanded ? "rotate-180" : ""}`} />
                    </p>
                    <p className="text-xs text-stone mt-0.5">
                      By {d.teacher} · {d.sections.length} assigned topic{d.sections.length === 1 ? "" : "s"}
                      {d.pages ? ` · ${d.pages} pages` : ""}
                    </p>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {d.classes.map((c) => (
                      <Link key={c._id} href={`/student/classrooms/${c._id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-label px-2 py-1 rounded-md border border-line bg-paper hover:border-rust hover:text-rust">
                        <School size={11} /> {c.name}
                      </Link>
                    ))}
                    {readable.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setReadModal({ fileId: d._id, sections: readable })}
                        className="font-label text-[11px] rounded-lg border border-[#2f6f6a]/40 bg-[#2f6f6a]/10 text-[#2f6f6a] px-2.5 py-1 inline-flex items-center gap-1 hover:bg-[#2f6f6a] hover:text-white cursor-pointer"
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
                        className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90"
                      >
                        <Plus size={12} /> Chat
                      </Link>
                    )}
                  </div>
                </div>

                {expanded && (
                  <ul className="mt-3 pl-13 space-y-1.5">
                    {d.sections.map((s) => {
                      const m = MODE_LABEL[s.mode] || { label: s.mode, cls: "bg-line text-stone" };
                      return (
                        <li key={s._id} className="rounded-lg border border-line bg-paper px-3 py-2 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <FileText size={13} className="text-rust shrink-0" />
                              <Link href={`/student/docs/${d._id}/sections/${s._id}`} className="font-medium truncate text-rust underline underline-offset-2 hover:opacity-80">
                                {s.title}
                              </Link>
                              <span className="text-[11px] text-stone shrink-0">pp. {s.pageStart}–{s.pageEnd}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`font-label text-[10px] px-2 py-0.5 rounded-full ${m.cls}`}>{m.label}</span>
                              {s.mode === "full" && (
                                <button
                                  type="button"
                                  onClick={() => setReadModal({ fileId: d._id, sections: readable, initialSectionId: s._id })}
                                  className="font-label text-[11px] rounded-lg border border-[#2f6f6a]/40 text-[#2f6f6a] px-2 py-1 inline-flex items-center gap-1 hover:bg-[#2f6f6a] hover:text-white cursor-pointer"
                                >
                                  Read <ArrowRight size={11} />
                                </button>
                              )}
                              {(s.mode === "full" || s.mode === "assign") && (
                                <button
                                  type="button"
                                  onClick={() => startSectionChat(d, s)}
                                  className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                                >
                                  <Plus size={12} /> Chat
                                </button>
                              )}
                            </div>
                          </div>
                          {s.topics && s.topics.length > 0 && (
                            <p className="text-[11px] text-stone pl-5">Topics: {s.topics.join(" · ")}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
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
