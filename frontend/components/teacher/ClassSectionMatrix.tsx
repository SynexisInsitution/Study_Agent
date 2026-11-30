"use client";

// Class × section assignment grid for one doc. Each classroom can study a
// different set of sections; students get the union of their classes.
// Used on the teacher doc page and on Manage access.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Settings2, RefreshCw, Trash2, Loader2, Info, Check, ChevronDown, School } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { Empty, btn, errMsg } from "./classrooms";
import { useConfirm } from "./ConfirmDialog";

export type Mode = "assign" | "full" | "see";
export type Section = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus: string; parseProgress?: number; topics: { title: string; summary: string; subtopics: string[] }[] };
export type ClassA = { _id: string; name: string; archived: boolean; students: number; emails: string[]; sections: { sectionId: string; mode: Mode }[] };
export type Data = {
  doc: { _id: string; fileName: string; uploadedAt: string; fileSize?: number; pages: number | null; students: number };
  sections: Section[];
  legacyTopics: { title: string; summary: string }[];
  classes: ClassA[];
  classrooms: { _id: string; name: string; students: number }[];
  access: { email: string; sections: { sectionId: string; mode: Mode }[] }[];
};


export default function ClassSectionMatrix({ fileId, onChanged }: { fileId: string; onChanged?: () => void }) {
  const id = fileId;
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Record<string, Record<string, Mode>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [confirm, dialog] = useConfirm();

  const load = useCallback(() => {
    api.get(`/api/teacher/docs/${id}`).then((r) => {
      setD(r.data);
      setDraft(Object.fromEntries(r.data.classes.map((c: ClassA) => [c._id, Object.fromEntries(c.sections.map((s) => [s.sectionId, s.mode]))])));
    }).catch((e) => setError(errMsg(e, "Couldn't load classroom assignments")));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const reload = () => { load(); onChanged?.(); };

  const columns = useMemo(() => {
    if (!d) return [];
    const assigned = d.classes.map((c) => ({ _id: c._id, name: c.name, students: c.students, archived: c.archived, isNew: false }));
    const extra = Object.keys(draft).filter((k) => !assigned.some((a) => a._id === k)).map((k) => {
      const c = d.classrooms.find((x) => x._id === k)!;
      return { _id: k, name: c?.name || "Class", students: c?.students || 0, archived: false, isNew: true };
    });
    return [...assigned, ...extra];
  }, [d, draft]);

  if (error) return <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="py-16 flex justify-center"><Loader size={40} /></div>;

  const original = (cid: string) => Object.fromEntries((d.classes.find((c) => c._id === cid)?.sections || []).map((s) => [s.sectionId, s.mode]));
  const dirty = (cid: string) => JSON.stringify(Object.entries(draft[cid] || {}).sort()) !== JSON.stringify(Object.entries(original(cid)).sort());

  const setCell = (cid: string, sid: string, mode: Mode | "") =>
    setDraft((p) => { const c = { ...(p[cid] || {}) }; if (mode) c[sid] = mode; else delete c[sid]; return { ...p, [cid]: c }; });
  const setAll = (cid: string, mode: Mode | "") =>
    setDraft((p) => ({ ...p, [cid]: mode ? Object.fromEntries(d.sections.map((s) => [s._id, mode])) : {} }));

  const save = async (cid: string) => {
    const secs = Object.entries(draft[cid] || {}).map(([sectionId, mode]) => ({ sectionId, mode }));
    setSaving(cid); setMsg("");
    try {
      if (!secs.length) {
        await api.delete(`/api/teacher/docs/${id}/classes/${cid}`);
        setMsg("Class unassigned.");
      } else {
        const r = await api.put(`/api/teacher/docs/${id}/classes/${cid}`, { sections: secs });
        setMsg(`Saved · ${r.data.students} students now have access to this doc.`);
      }
      reload();
    } catch (e) { setMsg(errMsg(e, "Couldn't save")); }
    finally { setSaving(null); }
  };

  const unassign = (c: { _id: string; name: string; isNew: boolean }) => {
    if (c.isNew) return setDraft((p) => { const n = { ...p }; delete n[c._id]; return n; });
    confirm({
      title: `Remove this doc from ${c.name}?`,
      message: "Students in this class lose access to its sections, unless another of their classes still has them.",
      confirmLabel: "Unassign", tone: "danger", icon: "delete",
      onConfirm: async () => { await api.delete(`/api/teacher/docs/${id}/classes/${c._id}`); reload(); },
    });
  };

  const sync = async () => {
    setMsg("");
    try { const r = await api.post(`/api/teacher/docs/${id}/sync`); setMsg(`Access re-synced · ${r.data.students} students.`); reload(); }
    catch (e) { setMsg(errMsg(e, "Sync failed")); }
  };

  return (
    <>
      {dialog}
      {!d.sections.length ? (
          <Empty title="Split this doc into sections first">
            Sections are page ranges (e.g. Chapter 1: pp. 1–14). Each class can then get different sections.
            <div className="mt-5"><Link href={`/access/${id}`} className={btn.primary}><Settings2 size={15} /> Create sections</Link></div>
          </Empty>
        ) : (
          <section className="card overflow-hidden">
            <header className="px-5 py-4 border-b border-line flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[220px]">
                <h3 className="font-semibold">Which classroom studies which sections</h3>
                <p className="text-xs text-stone mt-0.5">Pick a mode per cell. Students get the union of their classes&apos; sections.</p>
              </div>
              <AssignMenu classes={d.classrooms} assigned={new Set(columns.map((x) => x._id))}
                onPick={(cid) => setDraft((p) => ({ ...p, [cid]: Object.fromEntries(d.sections.map((x) => [x._id, "assign" as Mode])) }))} />
              <button onClick={sync} title="Re-apply after roster changes" className={btn.ghost}><RefreshCw size={14} /> Sync</button>
            </header>

            {!columns.length ? (
              <div className="p-8 text-center text-sm text-stone">
                {d.classrooms.length
                  ? <>Not assigned to any classroom yet. Use <b className="text-char">Assign to a classroom</b> above.</>
                  : <>You don&apos;t have any classrooms yet. <Link href="/teacher/classrooms/new" className="text-rust font-medium hover:underline">Create a classroom →</Link> then come back to assign sections.</>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-paper/60">
                      <th className="text-left font-medium text-xs text-stone px-5 py-3 min-w-[260px]">Section</th>
                      {columns.map((c) => (
                        <th key={c._id} className="px-3 py-3 min-w-[170px] text-left align-top">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm truncate">{c.name}{c.isNew && <span className="ml-1.5 text-[10px] font-label rounded-full bg-[#d9a441]/20 text-[#8a6417] px-1.5 py-0.5">new</span>}</p>
                              <p className="text-[11px] text-stone font-normal">{c.students} students{c.archived ? " · archived" : ""}</p>
                            </div>
                            <button onClick={() => unassign(c)} title="Unassign" className="text-stone hover:text-rust cursor-pointer"><Trash2 size={13} /></button>
                          </div>
                          <select onChange={(e) => { setAll(c._id, e.target.value as Mode | ""); e.target.value = "x"; }} defaultValue="x"
                            className="mt-2 w-full rounded-md border border-line bg-paper-2 px-2 py-1 text-[11px] text-stone cursor-pointer">
                            <option value="x" disabled>Set all…</option>
                            <option value="assign">All: Chat</option><option value="full">All: Chat + read PDF</option><option value="see">All: Outline only</option><option value="">Clear all</option>
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.sections.map((s) => (
                      <tr key={s._id} className="border-t border-line">
                        <td className="px-5 py-3">
                          <p className="font-medium">{s.title}</p>
                          <p className="text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd} · {s.topics.length} topics {s.parseStatus !== "parsed" && <span className="text-rust">· {s.parseStatus}</span>}</p>
                        </td>
                        {columns.map((c) => {
                          const v = draft[c._id]?.[s._id] || "";
                          return (
                            <td key={c._id} className="px-3 py-3">
                              <select value={v} onChange={(e) => setCell(c._id, s._id, e.target.value as Mode | "")}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none cursor-pointer ${v ? "border-[#2f6f6a]/40 bg-[#2f6f6a]/10 text-[#2f6f6a] font-medium" : "border-line bg-paper-2 text-stone"}`}>
                                <option value="">— Not assigned</option>
                                <option value="assign">✓ Chat</option>
                                <option value="full">✓ Chat + read PDF</option>
                                <option value="see">✓ Outline only</option>
                              </select>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line bg-paper/60">
                      <td className="px-5 py-3 text-xs text-stone">
                        <span className="inline-flex items-center gap-1.5"><Info size={12} /> Chat = AI tutor on that section · Read PDF also shows the pages · Outline = topic list only</span>
                      </td>
                      {columns.map((c) => {
                        const n = Object.keys(draft[c._id] || {}).length;
                        return (
                          <td key={c._id} className="px-3 py-3">
                            <button onClick={() => save(c._id)} disabled={!dirty(c._id) || saving === c._id}
                              className={`w-full ${btn.primary} justify-center !py-2 !text-xs`}>
                              {saving === c._id ? <Loader2 size={13} className="animate-spin" /> : dirty(c._id) ? null : <Check size={13} />}
                              {dirty(c._id) ? (n ? `Save · ${n} sections` : "Save (unassign)") : "Saved"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {msg && <p className="px-5 py-3 border-t border-line text-sm text-stone">{msg}</p>}
          </section>
        )}
    </>
  );
}

/** "Assign to a classroom" drop-down: your classrooms (already-assigned ones ticked) + a create link. */
function AssignMenu({ classes, assigned, onPick }: { classes: { _id: string; name: string; students: number }[]; assigned: Set<string>; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} className={btn.primary}>
        <School size={15} /> Assign to a classroom <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-72 card p-1.5 shadow-lg animate-[popIn_.12s_ease]">
          {classes.length ? (
            <ul className="max-h-64 overflow-y-auto">
              {classes.map((c) => {
                const on = assigned.has(c._id);
                return (
                  <li key={c._id}>
                    <button disabled={on} onClick={() => { onPick(c._id); setOpen(false); }}
                      className="w-full text-left rounded-md px-3 py-2 text-sm flex items-center gap-2 hover:bg-paper cursor-pointer disabled:cursor-default disabled:hover:bg-transparent">
                      <School size={13} className={on ? "text-stone" : "text-[#2f6f6a]"} />
                      <span className={`flex-1 truncate ${on ? "text-stone" : ""}`}>{c.name}</span>
                      {on ? <span className="text-[11px] text-stone inline-flex items-center gap-1"><Check size={11} /> assigned</span>
                        : <span className="font-label text-[11px] text-stone">{c.students}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="px-3 py-2.5 text-xs text-stone">No classrooms yet.</p>}
          <Link href="/teacher/classrooms/new" className="mt-1 border-t border-line pt-2 px-3 pb-1.5 text-sm text-rust flex items-center gap-2 hover:underline">
            <Plus size={13} /> New classroom
          </Link>
        </div>
      )}
    </div>
  );
}
