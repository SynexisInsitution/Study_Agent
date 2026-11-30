"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2, Network, Check, School } from "lucide-react";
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
  const [newFor, setNewFor] = useState<Set<string>>(new Set());
  const [tab, setTab] = useUrlState<string>("class", "all"); // "all" or a classroom id
  const [assignTo, setAssignTo] = useState(""); // All tab: classroom for the new section
  const [toggling, setToggling] = useState("");
  const [moreRow, setMoreRow] = useState("");
  const [pickFor, setPickFor] = useState<Section | null>(null); // "which classroom?" modal // section row whose full classroom list is open
  const loadClasses = useCallback(() => api.get(`/api/teacher/docs/${fileId}`).then((r) => {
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

  const [buildingGraph, setBuildingGraph] = useState(false);
  const [graphMsg, setGraphMsg] = useState<string | null>(null);

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!nsTitle || !nsStart || !nsEnd) return;
    setSavingSection(true);
    try {
      const r = await createSection(fileId, { title: nsTitle, pageStart: Number(nsStart), pageEnd: Number(nsEnd), order: sections.length });
      const sid = r?.section?._id;
      const target = tab !== "all" ? tab : assignTo;
      if (sid && target) { const c = (classes || []).find((x) => x._id === target); if (c) await setFor(c, [...c.sections, { sectionId: sid, mode: "assign" }]); }
      setNsTitle(""); setNsStart(""); setNsEnd(""); setNewFor(new Set()); setAssignTo("");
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
                <tr><th className="py-2 pr-3 font-normal">Section</th><th className="py-2 pr-3 font-normal">Pages</th><th className="py-2 pr-3 font-normal">Created</th>{tab === "all" && <th className="py-2 pr-3 font-normal">Classrooms</th>}<th className="py-2 pr-3 font-normal">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sections.filter((s) => tab === "all" || classes?.find((x) => x._id === tab)?.sections.some((y) => y.sectionId === s._id)).map((s) => (
                  <tr key={s._id} className="align-middle">
                    <td className="py-2.5 pr-3 font-medium">
                      {tab === "all" ? <button onClick={() => setPickFor(s)} className="hover:text-rust hover:underline underline-offset-4 cursor-pointer text-left" title="Configure this section for a classroom">{s.title} →</button> : <Link href={`/teacher/docs/${fileId}/sections/${s._id}?class=${tab}`} className="hover:text-rust underline-offset-4 hover:underline" title="Students & access for this class">{s.title} →</Link>}
                    </td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap">{s.pageStart}–{s.pageEnd}</td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap" title={s.createdAt ? new Date(s.createdAt).toLocaleString() : ""}>{s.createdAt ? new Date(s.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                    {tab === "all" && <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {classes === null ? <Loader2 size={12} className="animate-spin text-stone" />
                          : !classes.length ? <span className="text-[11px] text-stone">No classrooms yet</span>
                          : (() => {
                            // assigned classes first; show 2, rest behind "+N"
                            const sorted = [...classes].sort((a, b) => Number(b.sections.some((x) => x.sectionId === s._id)) - Number(a.sections.some((x) => x.sectionId === s._id)));
                            const open = moreRow === s._id;
                            const visible = open ? sorted : sorted.slice(0, 2);
                            return [...visible.map((c) => {
                            const on = c.sections.some((x) => x.sectionId === s._id);
                            const busy = toggling === `${c._id}:${s._id}`;
                            return (
                              <button key={c._id} onClick={() => toggle(c, s._id)} disabled={busy} title={on ? `Remove from ${c.name}` : `Give to ${c.name}`}
                                className={`text-[11px] border px-2 py-0.5 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${on ? "bg-[#2f6f6a] border-[#2f6f6a] text-white" : "border-line text-stone hover:border-[#2f6f6a] hover:text-[#2f6f6a]"}`}>
                                {busy ? <Loader2 size={10} className="animate-spin" /> : on ? <Check size={10} /> : <Plus size={10} />}{c.name}
                              </button>
                            );
                          }),
                          sorted.length > 2 && (
                            <button key="more" onClick={() => setMoreRow(open ? "" : s._id)}
                              title={open ? "Show less" : sorted.slice(2).map((c) => c.name).join(", ")}
                              className="text-[11px] border border-dashed border-line px-2 py-0.5 text-stone hover:text-char hover:border-char/40 cursor-pointer">
                              {open ? "Less" : `+${sorted.length - 2}`}
                            </button>
                          )];
                          })()}
                      </div>
                    </td>}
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
            <input type="number" min={1} value={nsStart} onChange={(e) => setNsStart(e.target.value)}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          <div className="w-20">
            <label className="block text-xs text-stone">To page</label>
            <input type="number" min={1} value={nsEnd} onChange={(e) => setNsEnd(e.target.value)}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          {tab === "all" && classes && classes.length > 0 && (
            <div className="min-w-[180px]">
              <label className="block text-xs text-stone">Assign to classroom</label>
              <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm cursor-pointer">
                <option value="">Don&apos;t assign yet</option>
                {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <button type="submit" disabled={savingSection}
            className="inline-flex items-center gap-1 rounded-md bg-rust px-3 py-1.5 text-sm hover:bg-rust-dark disabled:opacity-50">
            {savingSection ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} {tab === "all" ? (assignTo ? "Add & assign" : "Add") : "Add to class"}
          </button>
        </form>
      </section>

      {pickFor && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh] bg-char/40" onMouseDown={(e) => e.target === e.currentTarget && setPickFor(null)}>
          <div className="card w-full max-w-md p-5 space-y-3">
            <div>
              <h3 className="font-semibold">Configure “{pickFor.title}”</h3>
              <p className="text-xs text-stone">Pages {pickFor.pageStart}–{pickFor.pageEnd} · pick the classroom whose students you want to manage.</p>
            </div>
            {!classes?.length ? <p className="text-sm text-stone">No classrooms yet.</p> : (
              <ul className="space-y-1.5">
                {[...classes].sort((a, b) => Number(b.sections.some((x) => x.sectionId === pickFor._id)) - Number(a.sections.some((x) => x.sectionId === pickFor._id))).map((c) => {
                  const on = c.sections.some((x) => x.sectionId === pickFor._id);
                  return (
                    <li key={c._id} className="flex items-center gap-3 border border-line px-3 py-2.5 text-sm">
                      <School size={14} className="text-[#2f6f6a]" />
                      <span className="flex-1 truncate">{c.name}</span>
                      {on ? (
                        <Link href={`/teacher/docs/${fileId}/sections/${pickFor._id}?class=${c._id}`} className="text-xs bg-[#2f6f6a] text-white px-2.5 py-1 hover:opacity-90">Configure →</Link>
                      ) : (
                        <button onClick={async () => { await toggle(c, pickFor._id); }} disabled={toggling === `${c._id}:${pickFor._id}`}
                          className="text-xs border border-line px-2.5 py-1 text-stone hover:border-[#2f6f6a] hover:text-[#2f6f6a] cursor-pointer disabled:opacity-50">
                          {toggling === `${c._id}:${pickFor._id}` ? "…" : "+ Give access first"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex justify-end"><button onClick={() => setPickFor(null)} className="text-sm text-stone hover:text-char cursor-pointer">Close</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
