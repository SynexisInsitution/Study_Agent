"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Search, Tag, ArrowRight, Plus } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, errMsg } from "@/components/teacher/classrooms";
import { PdfReaderPanel } from "@/src/chat/[id]/components/PdfReaderPanel";

type Topic = { title: string; summary?: string; subtopics: string[] };
type Section = {
  _id: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  parseStatus?: string;
  mode: string;
  topics: Topic[];
};
type Data = { doc: { _id: string; fileName: string }; section: Section };

export default function StudentSectionTopicsPage() {
  const { fileId, sectionId } = useParams<{ fileId: string; sectionId: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [reading, setReading] = useState(false);

  useEffect(() => {
    api
      .get(`/api/student/docs/${fileId}/sections/${sectionId}`)
      .then((r) => setD(r.data))
      .catch((e) => setError(errMsg(e, "Couldn't load section")));
  }, [fileId, sectionId]);

  if (error) return <p className="m-8 border border-rust/40 text-rust px-4 py-3 text-sm rounded-lg">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const s = d.section;
  if (!s) {
    return (
      <p className="m-8 text-sm text-stone">
        Section not found. <Link href="/student/docs" className="text-rust underline">Back to Docs</Link>
      </p>
    );
  }

  const allTags = [...new Set(s.topics.flatMap((t) => t.subtopics))];
  const needle = q.trim().toLowerCase();
  const topics = s.topics.filter(
    (t) =>
      (!tag || t.subtopics.includes(tag)) &&
      (!needle || `${t.title} ${t.summary ?? ""} ${t.subtopics.join(" ")}`.toLowerCase().includes(needle))
  );
  const canChat = s.mode === "full" || s.mode === "assign";

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[
          { label: "Docs", href: "/student/docs" },
          { label: d.doc.fileName, href: `/student/docs?doc=${d.doc._id}` },
          { label: s.title },
        ]}
        title={s.title}
        sub={`Pages ${s.pageStart}–${s.pageEnd}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {s.mode === "full" && (
              <button
                type="button"
                onClick={() => setReading(true)}
                className="font-label text-xs rounded-lg border border-[#2f6f6a]/40 bg-[#2f6f6a]/10 text-[#2f6f6a] px-3 py-2 inline-flex items-center gap-1.5 hover:bg-[#2f6f6a] hover:text-white cursor-pointer transition-colors"
              >
                Read PDF <ArrowRight size={13} />
              </button>
            )}
            {canChat && (
              <Link
                href={`/student/chat/chat-${Date.now()}?${new URLSearchParams({
                  fileId: d.doc._id,
                  fileName: d.doc.fileName,
                  sectionId: s._id,
                  sectionTitle: s.title,
                  pageStart: String(s.pageStart),
                  pageEnd: String(s.pageEnd),
                }).toString()}`}
                className="font-label text-xs rounded-lg bg-rust text-white px-3.5 py-2 inline-flex items-center gap-1.5 hover:opacity-90"
              >
                <Plus size={13} /> Chat
              </Link>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Stat label="Topics" value={s.topics.length} />
        <Stat label="Tags" value={allTags.length} />
        <Stat label="Pages" value={s.pageEnd - s.pageStart + 1} />
      </div>

      {allTags.length > 0 && (
        <section className="card p-5 space-y-2">
          <h3 className="font-semibold flex items-center gap-2">
            <Tag size={14} className="text-rust" /> All tags
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTag(tag === t ? "" : t)}
                className={`text-xs border px-2 py-0.5 cursor-pointer rounded ${
                  tag === t ? "bg-rust text-paper-2 border-rust" : "border-line hover:border-rust hover:text-rust"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-line flex flex-wrap items-center gap-3">
          <h3 className="font-semibold flex-1">
            Topics
            {tag && (
              <span className="ml-2 text-xs text-rust">
                · tagged &ldquo;{tag}&rdquo;{" "}
                <button type="button" onClick={() => setTag("")} className="underline cursor-pointer">
                  clear
                </button>
              </span>
            )}
          </h3>
          <label className="flex items-center gap-2 border border-line bg-paper rounded-lg px-3 py-1.5 w-64 focus-within:border-rust">
            <Search size={13} className="text-stone" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search topics…"
              className="bg-transparent outline-none text-sm w-full"
            />
          </label>
        </div>

        {!s.topics.length ? (
          <p className="px-5 py-6 text-sm text-stone">No topics parsed for this section yet.</p>
        ) : topics.length === 0 ? (
          <p className="px-5 py-6 text-sm text-stone">No topics match your filter.</p>
        ) : (
          <ul className="divide-y divide-line">
            {topics.map((t, i) => (
              <li key={`${t.title}-${i}`} className="px-5 py-4 space-y-1.5">
                <p className="font-medium">{t.title}</p>
                {t.summary && <p className="text-sm text-stone leading-relaxed">{t.summary}</p>}
                {t.subtopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {t.subtopics.map((x, idx) => (
                      <span key={`${x}-${idx}`} className="text-[11px] border border-line px-2 py-0.5 text-stone rounded">
                        {x}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {reading && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 md:p-6" onClick={() => setReading(false)}>
          <div className="w-full max-w-4xl h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <PdfReaderPanel
              fileId={d.doc._id}
              sections={[{ _id: s._id, title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd }]}
              initialSectionId={s._id}
              fullWidth
              onClose={() => setReading(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
