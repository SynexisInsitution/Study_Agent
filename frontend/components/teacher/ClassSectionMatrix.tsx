"use client";

// Class × section assignment grid for one doc. Each classroom can study a
// different set of sections; students get the union of their classes.
// Used on the teacher doc page and on Manage access.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Settings2, RefreshCw, Trash2, Loader2, Info, Check, ChevronDown, School, Building2, X } from "lucide-react";
import api from "@/lib/axios/api";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import { Loader } from "@/components/brand/Logo";
import { Empty, btn, errMsg } from "./classrooms";
import { useConfirm } from "./ConfirmDialog";

export type Mode = "assign" | "full" | "see";
export type Section = { _id: string; title: string; pageStart: number; pageEnd: number; parseStatus: string; parseProgress?: number; topics: { title: string; summary: string; subtopics: string[] }[] };
export type ClassA = { _id: string; name: string; archived: boolean; students: number; emails: string[]; sections: { sectionId: string; mode: Mode }[] };
export type Data = {
  doc: { _id: string; fileName: string; uploadedAt: string; fileSize?: number; pages: number | null; students: number; assignedDepartments?: { departmentId: string; name: string; code?: string; assignedAt?: string }[] };
  sectionStats: { total: number };
  legacyTopics: { title: string; summary: string }[];
  classes: ClassA[];
  classrooms: { _id: string; name: string; students: number }[];
  access: { email: string; sections: { sectionId: string; mode: Mode }[] }[];
};


export default function ClassSectionMatrix({ fileId, onChanged }: { fileId: string; onChanged?: () => void }) {
  const id = fileId;
  const policy = useTeacherPolicy();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Record<string, Record<string, Mode>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [deptBusy, setDeptBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [confirm, dialog] = useConfirm();

  const load = useCallback(() => {
    api.get(`/api/teacher/docs/${id}`, { params: { sections: "0" } }).then((r) => { // no section list needed here
      setD(r.data);
      setDraft(Object.fromEntries(r.data.classes.map((c: ClassA) => [c._id, Object.fromEntries(c.sections.map((s) => [s.sectionId, s.mode]))])));
    }).catch((e) => setError(errMsg(e, "Couldn't load classroom assignments")));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const reload = () => { load(); onChanged?.(); };

  const columns = useMemo(() => {
    if (!d) return [];
    const assigned = d.classes.map((c) => ({ _id: c._id, name: c.name, students: c.students, archived: c.archived, isNew: false, at: (c as ClassA & { createdAt?: string }).createdAt || (c as ClassA & { updatedAt?: string }).updatedAt }));
    const extra = Object.keys(draft).filter((k) => !assigned.some((a) => a._id === k)).map((k) => {
      const c = d.classrooms.find((x) => x._id === k)!;
      return { _id: k, name: c?.name || "Class", students: c?.students || 0, archived: false, isNew: true, at: undefined as string | undefined };
    });
    return [...assigned, ...extra];
  }, [d, draft]);

  if (error) return <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>;
  if (!d) return <div className="py-16 flex justify-center"><Loader size={40} /></div>;

  const assignTo = async (cid: string) => {
    setSaving(cid); setMsg("");
    try {
      const r = await api.put(`/api/teacher/docs/${id}/classes/${cid}`, { allSections: true });
      setMsg(`Assigned · ${r.data.students} students now have access.`);
      reload();
    } catch (e) { setMsg(errMsg(e, "Couldn't assign")); }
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

  const assignDept = async (departmentId: string, deptName: string) => {
    setDeptBusy(true);
    setMsg("");
    try {
      const r = await api.post(`/api/teacher/docs/${id}/assign-department`, { departmentId });
      setMsg(`Assigned to whole department (${deptName}) · ${r.data.students} students now have access.`);
      reload();
    } catch (e) {
      setMsg(errMsg(e, "Couldn't assign to department"));
    } finally {
      setDeptBusy(false);
    }
  };

  const unassignDept = async (departmentId: string, deptName: string) => {
    confirm({
      title: `Remove "${deptName}" department assignment?`,
      message: "Students who only had access via this department assignment will lose access.",
      confirmLabel: "Unassign dept",
      tone: "danger",
      icon: "delete",
      onConfirm: async () => {
        await api.delete(`/api/teacher/docs/${id}/departments/${departmentId}`);
        reload();
      },
    });
  };

  const assignedDepts = d.doc.assignedDepartments || [];
  const hodDepts = policy.hodDepartments || [];

  return (
    <>
      {dialog}
      <section className="card overflow-hidden">
        <header className="px-5 py-4 border-b border-line flex flex-wrap items-center gap-3">
          <h3 className="font-semibold flex-1">Assigned classrooms ({columns.length})</h3>
          {policy.isHod && hodDepts.length > 0 && hodDepts.map((dep) => {
            const already = assignedDepts.some((x) => x.departmentId === dep._id);
            return (
              <button
                key={dep._id}
                type="button"
                disabled={deptBusy}
                onClick={() => assignDept(dep._id, dep.name)}
                className={already ? btn.ghost : btn.primary}
                title={`Assign to all students and classes in ${dep.name}`}
              >
                <Building2 size={14} /> {deptBusy ? "Assigning…" : already ? `Re-sync ${dep.code || dep.name} Dept` : `Assign to ${dep.code || dep.name} Dept`}
              </button>
            );
          })}
          <AssignMenu classes={d.classrooms} assigned={new Set(columns.map((x) => x._id))} onPick={assignTo} />
          <button onClick={sync} title="Re-apply after roster changes" className={btn.ghost}><RefreshCw size={14} /> Sync</button>
        </header>
        {assignedDepts.length > 0 && (
          <div className="px-5 py-2.5 border-b border-line bg-rust/[0.04] flex flex-wrap items-center gap-2 text-xs">
            <span className="text-stone font-medium">Assigned by Dept:</span>
            {assignedDepts.map((dep) => (
              <span key={dep.departmentId} className="inline-flex items-center gap-1.5 rounded-full bg-rust/10 text-rust px-2.5 py-0.5 font-medium">
                <Building2 size={11} />
                {dep.name}{dep.code ? ` (${dep.code})` : ""}
                <button type="button" onClick={() => unassignDept(dep.departmentId, dep.name)} className="hover:text-char cursor-pointer" title="Unassign department">
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        {!d.sectionStats.total && columns.length > 0 && (
          <div className="px-5 py-2.5 border-b border-line bg-paper/60 flex flex-wrap items-center justify-between gap-2 text-xs text-stone">
            <span>No sections created yet — create or import sections so students can chat or read this doc.</span>
            <Link href={`/access/${id}?view=sections`} className="text-rust font-medium hover:underline">Manage sections →</Link>
          </div>
        )}
        {!columns.length ? (
          <div className="p-8 text-center text-sm text-stone">
            {d.classrooms.length
              ? <>Not assigned to any classroom yet. Use <b className="text-char">Assign to a classroom</b> above.</>
              : <>You don&apos;t have any classrooms yet. <Link href="/teacher/classrooms/new" className="text-rust font-medium hover:underline">Create a classroom →</Link></>}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-paper/60 text-left text-[11px] font-label text-stone uppercase tracking-wide">
              <tr><th className="px-5 py-2.5 font-normal">Classroom</th><th className="px-5 py-2.5 font-normal">Assigned on</th><th className="w-12" /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {columns.map((c) => (
                <tr key={c._id}>
                  <td className="px-5 py-3">
                    <Link href={`/teacher/classrooms/${c._id}`} className="font-medium hover:text-rust">{c.name}</Link>
                    {c.archived && <span className="ml-2 text-[10px] font-label text-stone">archived</span>}
                  </td>
                  <td className="px-5 py-3 text-stone">
                    {saving === c._id ? <Loader2 size={14} className="animate-spin" /> : c.at ? new Date(c.at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—"}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <button onClick={() => unassign(c)} title="Unassign" className="p-1.5 rounded-md text-stone hover:text-rust hover:bg-paper cursor-pointer"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {msg && <p className="px-5 py-3 border-t border-line text-xs text-stone">{msg}</p>}
      </section>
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
        <School size={15} /> {assigned.size ? "Assign to another classroom" : "Assign to a classroom"} <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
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
