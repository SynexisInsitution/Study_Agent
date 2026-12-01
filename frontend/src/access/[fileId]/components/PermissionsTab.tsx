"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2, School } from "lucide-react";
import api from "@/lib/axios/api";
import Link from "next/link";
import { SectionStatus } from "./SectionStatus";
import { PermissionsMatrix } from "./PermissionsMatrix";
import { buildGraph, createSection, deleteSection, getTopics, reparseSection } from "../services";
import type { GrantByEmail, Section } from "../types";

export function PermissionsTab({
  fileId, assignedTo, sections, grantByEmail, reload, setError,
}: {
  fileId: string;
  assignedTo: string[];
  sections: Section[];
  grantByEmail: GrantByEmail;
  reload: () => Promise<void>;
  setError: (e: string | null) => void;
}) {
  const [nsTitle, setNsTitle] = useState("");
  const [nsStart, setNsStart] = useState("");
  const [nsEnd, setNsEnd] = useState("");
  const [savingSection, setSavingSection] = useState(false);

  // Class-wise access: which classroom studies which section
  type Cls = { _id: string; name: string; sections: { sectionId: string; mode: string }[] };
  const [classes, setClasses] = useState<Cls[] | null>(null);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [newFor, setNewFor] = useState<Set<string>>(new Set());
  const [tab, setTab] = useUrlState<string>("class", "all"); // "all" or a classroom id
  const [toggling, setToggling] = useState("");
  const loadClasses = useCallback(() => api.get(`/api/teacher/docs/${fileId}`).then((r) => {
    setTotalPages(r.data.doc?.pages || null);
    const assigned: Cls[] = r.data.classes || [];
    const all: { _id: string; name: string }[] = r.data.classrooms || [];
    setClasses(all.map((c) => assigned.find((a) => a._id === c._id) || { ...c, sections: [] }));
  }).catch(() => setClasses([])), [fileId]);
  useEffect(() => { loadClasses(); }, [loadClasses]);
  const setFor = async (c: Cls, next: { sectionId: string; mode: string }[]) => {
    if (next.length) await api.put(`/api/teacher/docs/${fileId}/classes/${c._id}`, { sections: next });
    else await api.delete(`/api/teacher/docs/${fileId}/classes/${c._id}`);
  };
  const toggle = async (c: Cls, sid: string) => {
    const on = c.sections.some((x) => x.sectionId === sid);
    setToggling(`${c._id}:${sid}`);
    try { await setFor(c, on ? c.sections.filter((x) => x.sectionId !== sid) : [...c.sections, { sectionId: sid, mode: "assign" }]); await loadClasses(); }
    catch { setError("Couldn't update the class"); } finally { setToggling(""); }
  };

  // Set one classroom's access to one section ("" = remove from that classroom).
  const setMode = async (c: Cls, sid: string, mode: string) => {
    setToggling(`${c._id}:${sid}`);
    try {
      const rest = c.sections.filter((x) => x.sectionId !== sid);
      await setFor(c, mode ? [...rest, { sectionId: sid, mode }] : rest);
      await loadClasses();
    } catch { setError("Couldn't update access"); } finally { setToggling(""); }
  };

  const [buildingGraph, setBuildingGraph] = useState(false);
  const [graphMsg, setGraphMsg] = useState<string | null>(null);

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!nsTitle || !nsStart || !nsEnd) return;
    if (Number(nsStart) < 1 || Number(nsEnd) < Number(nsStart)) { setError("'To page' must be the same as or after 'From page'"); return; }
    if (totalPages && Number(nsEnd) > totalPages) { setError(`This PDF has only ${totalPages} pages`); return; }
    setSavingSection(true);
    try {
      const r = await createSection(fileId, { title: nsTitle, pageStart: Number(nsStart), pageEnd: Number(nsEnd), order: sections.length });
      const sid = r?.section?._id;
      const targets = tab !== "all" ? [tab] : [...newFor];
      if (sid) for (const t of targets) { const c = (classes || []).find((x) => x._id === t); if (c) await setFor(c, [...c.sections, { sectionId: sid, mode: "assign" }]); }
      setNsTitle(""); setNsStart(""); setNsEnd(""); setNewFor(new Set());
      await loadClasses();
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not add section");
    } finally {
      setSavingSection(false);
    }
  }

  async function removeSection(id: string) {
    try {
      await deleteSection(fileId, id);
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not delete section");
    }
  }

  async function reparse(id: string) {
    try {
      await reparseSection(fileId, id);
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not re-parse section");
    }
  }

  async function suggestFromChapters() {
    try {
      const topics: { level?: number; title: string; pageStart?: number; pageEnd?: number }[] = await getTopics(fileId);
      const mains = topics.filter((t) => (t.level ?? 0) === 0);
      let created = 0;
      for (const [i, t] of mains.entries()) {
        if (!t.pageStart || !t.pageEnd) continue;
        await createSection(fileId, { title: t.title, pageStart: t.pageStart, pageEnd: t.pageEnd, order: i });
        created++;
      }
      if (!created) setError("No page numbers on chapters — add sections manually.");
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not read chapters");
    }
  }

  async function onBuildGraph() {
    setBuildingGraph(true);
    setGraphMsg(null);
    try {
      const data = await buildGraph(fileId, false);
      const st = data?.stats;
      setGraphMsg(`Graph built: ${st?.edges ?? 0} prerequisite links across ${st?.nodes ?? 0} concepts.`);
    } catch (err: unknown) {
      setGraphMsg((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Graph build failed");
    } finally {
      setBuildingGraph(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sections */}
      <section className="rounded-xl border border-line bg-paper-2 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">Sections (page ranges)</h2>
        </div>

        {sections.length === 0 && (
          <p className="mb-3 text-sm text-stone">
            No sections yet. Add page ranges like 1–10, 11–20. Each section is parsed on its
            own the moment you add it — the whole PDF is never parsed at once.
          </p>
        )}

        {classes && classes.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1 border-b border-line">
            {[{ _id: "all", name: "All sections", n: sections.length }, ...classes.map((c) => ({ _id: c._id, name: c.name, n: c.sections.length }))].map((t) => (
              <button key={t._id} onClick={() => setTab(t._id)}
                className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer ${tab === t._id ? "border-rust text-rust" : "border-transparent text-stone hover:text-char"}`}>
                {t._id !== "all" && <School size={13} />}{t.name}<span className="font-label text-[10px] opacity-70">{t.n}</span>
              </button>
            ))}
          </div>
        )}
        {tab !== "all" && classes && (() => {
          const c = classes.find((x) => x._id === tab);
          const missing = c ? sections.filter((x) => !c.sections.some((y) => y.sectionId === x._id)) : [];
          return c && missing.length > 0 ? (
            <div className="mb-3 flex items-center gap-2 text-xs">
              <span className="text-stone">Give {c.name} an existing section:</span>
              <select value="" onChange={(e) => e.target.value && toggle(c, e.target.value)} className="rounded-md border border-line bg-paper px-2 py-1 text-xs cursor-pointer">
                <option value="">Choose…</option>
                {missing.map((x) => <option key={x._id} value={x._id}>{x.title} · pp. {x.pageStart}–{x.pageEnd}</option>)}
              </select>
            </div>
          ) : null;
        })()}
        {tab !== "all" && classes && !classes.find((x) => x._id === tab)?.sections.length && (
          <p className="mb-3 text-sm text-stone">This classroom has no sections of this doc yet. Add one below or pick an existing one above.</p>
        )}
        {sections.length > 0 && (tab === "all" || classes?.find((x) => x._id === tab)?.sections.length) && (
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm [&_th]:whitespace-nowrap">
              <thead className="text-left text-[11px] font-label uppercase tracking-[0.08em] text-stone border-b border-line">
                <tr><th className="py-2 pr-3 font-normal">Section</th><th className="py-2 pr-3 font-normal">Pages</th><th className="py-2 pr-3 font-normal">Created</th><th className="py-2 pr-3 font-normal">{tab === "all" ? "Classroom access" : "Access"}</th><th className="py-2 pr-3 font-normal">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sections.filter((s) => tab === "all" || classes?.find((x) => x._id === tab)?.sections.some((y) => y.sectionId === s._id)).map((s) => (
                  <tr key={s._id} className="align-middle">
                    <td className="py-2.5 pr-3 font-medium">
                      <Link href={`/teacher/docs/${fileId}/sections/${s._id}`} className="hover:text-rust underline-offset-4 hover:underline" title="Topics & tags in this section">{s.title} →</Link>
                    </td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap">{s.pageStart}–{s.pageEnd}</td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap" title={s.createdAt ? new Date(s.createdAt).toLocaleString() : ""}>{s.createdAt ? new Date(s.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                    <td className="py-2.5 pr-3">
                      {classes === null ? <Loader2 size={12} className="animate-spin text-stone" />
                        : !classes.length ? <span className="text-[11px] text-stone">No classrooms yet</span>
                        : (
                          <div className="flex flex-col gap-1">
                            {(tab === "all" ? classes : classes.filter((c) => c._id === tab)).map((c) => {
                              const mode = c.sections.find((x) => x.sectionId === s._id)?.mode ?? "";
                              const busy = toggling === `${c._id}:${s._id}`;
                              return (
                                <label key={c._id} className="flex items-center gap-2 text-xs">
                                  {tab === "all" && <span className="w-36 truncate text-stone" title={c.name}>{c.name}</span>}
                                  <select value={mode} disabled={busy} onChange={(e) => setMode(c, s._id, e.target.value)}
                                    className={`rounded-md border px-2 py-1 text-xs cursor-pointer disabled:opacity-50 ${mode ? "border-[#2f6f6a] text-[#2f6f6a] bg-[#2f6f6a]/10" : "border-line bg-paper text-stone"}`}>
                                    <option value="">No access</option>
                                    <option value="see">Outline only</option>
                                    <option value="assign">Chat</option>
                                    <option value="full">Chat + read PDF</option>
                                  </select>
                                  {busy && <Loader2 size={11} className="animate-spin text-stone" />}
                                </label>
                              );
                            })}
                          </div>
                        )}
                    </td>
                    <td className="py-2.5 pr-3"><SectionStatus section={s} onReparse={() => reparse(s._id)} /></td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {tab === "all"
                        ? <button onClick={() => removeSection(s._id)} className="text-stone hover:text-rust" aria-label="Delete section" title="Delete section"><Trash2 size={16} /></button>
                        : <button onClick={() => { const c = classes?.find((x) => x._id === tab); if (c) toggle(c, s._id); }} className="text-xs text-stone hover:text-rust cursor-pointer">Remove from class</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form onSubmit={addSection} className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs text-stone">Name</label>
            <input value={nsTitle} onChange={(e) => setNsTitle(e.target.value)} placeholder="Section 1"
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          <div className="w-20">
            <label className="block text-xs text-stone">From page</label>
            <input type="number" min={1} max={totalPages ?? undefined} value={nsStart} onChange={(e) => setNsStart(e.target.value)}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          <div className="w-20">
            <label className="block text-xs text-stone">To page{totalPages ? ` (max ${totalPages})` : ""}</label>
            <input type="number" min={nsStart ? Number(nsStart) : 1} max={totalPages ?? undefined} value={nsEnd} onChange={(e) => setNsEnd(e.target.value)}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          {tab === "all" && classes && classes.length > 0 && (
            <div className="min-w-[180px]">
              <label className="block text-xs text-stone">Assign to classroom</label>
              <details className="relative">
                <summary className="list-none w-full rounded-md border border-line bg-paper px-2 py-1 text-sm cursor-pointer truncate">
                  {newFor.size === 0 ? "Don't assign yet" : classes.filter((c) => newFor.has(c._id)).map((c) => c.name).join(", ")}
                </summary>
                <div className="absolute z-20 mt-1 w-full min-w-[220px] rounded-md border border-line bg-paper shadow-lg py-1">
                  {classes.map((c) => (
                    <label key={c._id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-paper-2 cursor-pointer">
                      <input type="checkbox" checked={newFor.has(c._id)}
                        onChange={() => setNewFor((prev) => { const n = new Set(prev); if (n.has(c._id)) n.delete(c._id); else n.add(c._id); return n; })} />
                      <span className="truncate">{c.name}</span>
                    </label>
                  ))}
                </div>
              </details>
            </div>
          )}
          <button type="submit" disabled={savingSection}
            className="inline-flex items-center gap-1 rounded-md bg-rust px-3 py-1.5 text-sm hover:bg-rust-dark disabled:opacity-50">
            {savingSection ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} {tab === "all" ? (newFor.size ? "Add & assign" : "Add") : "Add to class"}
          </button>
        </form>
      </section>

    </div>
  );
}
