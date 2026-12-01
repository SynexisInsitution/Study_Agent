"use client";

// One section of a doc: what it covers — every topic with its summary and tags.
// Access is managed from the sections table (Manage sections), not here.

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Search, Tag, Layers } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Stat, btn, errMsg } from "@/components/teacher/classrooms";

type Topic = { title: string; summary?: string; subtopics: string[] };
type Section = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus?: string; topics: Topic[] };
type Data = { doc: { fileName: string }; sections: Section[] };

export default function SectionTopicsPage() {
  const { id, sectionId } = useParams<{ id: string; sectionId: string }>();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");

  useEffect(() => {
    api.get(`/api/teacher/docs/${id}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e, "Couldn't load")));
  }, [id]);

  if (error) return <p className="m-8 border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;
  const s = d.sections.find((x) => x._id === sectionId);
  if (!s) return <p className="m-8 text-sm text-stone">Section not found. <Link href={`/teacher/docs/${id}`} className="text-rust">Back to the doc</Link></p>;

  const allTags = [...new Set(s.topics.flatMap((t) => t.subtopics))];
  const needle = q.trim().toLowerCase();
  const topics = s.topics.filter((t) =>
    (!tag || t.subtopics.includes(tag)) &&
    (!needle || `${t.title} ${t.summary ?? ""} ${t.subtopics.join(" ")}`.toLowerCase().includes(needle))
  );

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Docs", href: "/teacher/docs" }, { label: d.doc.fileName, href: `/teacher/docs/${id}` }, { label: "Sections", href: `/access/${id}?view=sections` }, { label: s.title }]}
        title={s.title}
        sub={`Pages ${s.pageStart}–${s.pageEnd}`}
        actions={<Link href={`/access/${id}?view=sections`} className={btn.ghost}><Layers size={15} /> Manage access</Link>}
      />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Stat label="Topics" value={s.topics.length} />
        <Stat label="Tags" value={allTags.length} />
        <Stat label="Pages" value={s.pageEnd - s.pageStart + 1} />
      </div>

      {allTags.length > 0 && (
        <section className="card p-5 space-y-2">
          <h3 className="font-semibold flex items-center gap-2"><Tag size={14} className="text-rust" /> All tags</h3>
          <div className="flex flex-wrap gap-1.5">
            {allTags.map((t) => (
              <button key={t} onClick={() => setTag(tag === t ? "" : t)}
                className={`text-xs border px-2 py-0.5 cursor-pointer ${tag === t ? "bg-rust text-paper-2 border-rust" : "border-line hover:border-rust hover:text-rust"}`}>
                {t}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-line flex flex-wrap items-center gap-3">
          <h3 className="font-semibold flex-1">Topics{tag && <span className="ml-2 text-xs text-rust">· tagged “{tag}” <button onClick={() => setTag("")} className="underline cursor-pointer">clear</button></span>}</h3>
          <label className="flex items-center gap-2 border border-line bg-paper px-3 py-1.5 w-64 focus-within:border-rust">
            <Search size={13} className="text-stone" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search topics…" className="bg-transparent outline-none text-sm w-full" />
          </label>
        </div>
        {!s.topics.length ? (
          <p className="px-5 py-6 text-sm text-stone">{s.parseStatus === "failed" ? "Parsing failed — re-parse it from Manage sections." : "No topics yet — this section may still be parsing."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {topics.map((t, i) => (
              <li key={`${t.title}-${i}`} className="px-5 py-4 space-y-1.5">
                <p className="font-medium">{t.title}</p>
                {t.summary && <p className="text-sm text-stone">{t.summary}</p>}
                {t.subtopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {t.subtopics.map((x) => <span key={x} className="text-[11px] border border-line px-2 py-0.5 text-stone">{x}</span>)}
                  </div>
                )}
              </li>
            ))}
            {!topics.length && <li className="px-5 py-6 text-sm text-stone">No topics match.</li>}
          </ul>
        )}
      </section>
    </div>
  );
}
