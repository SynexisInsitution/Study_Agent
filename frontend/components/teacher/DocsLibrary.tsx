"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Upload, Search, School, Building2, Layers, Users, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { useServerPage } from "@/components/ui/Pager";
import { useConfirm } from "./ConfirmDialog";
import { PageHeader, Empty, errMsg, btn } from "./classrooms";

export type DocRow = {
  _id: string; fileName: string; fileSize?: number; uploadedAt: string; pages: number | null;
  sections: number; parsed: number; parsing: number; failed: number; topics: number; students: number;
  classes: { _id: string; name: string; archived: boolean; sections: number; students: number }[];
  assignedDepartments?: { departmentId: string; name: string; code?: string }[];
};

const fmtSize = (b?: number) => (!b ? "" : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

export function DocStatus({ d }: { d: Pick<DocRow, "sections" | "parsed" | "parsing" | "failed"> }) {
  if (!d.sections) return <span className="text-[11px] font-label rounded-full bg-[#d9a441]/15 text-[#8a6417] px-2 py-0.5">No sections yet</span>;
  if (d.parsing) return <span className="text-[11px] font-label rounded-full bg-line text-stone px-2 py-0.5 inline-flex items-center gap-1"><Loader2 size={10} className="animate-spin" />Parsing {d.parsed}/{d.sections}</span>;
  if (d.failed) return <span className="text-[11px] font-label rounded-full bg-rust/12 text-rust px-2 py-0.5 inline-flex items-center gap-1"><AlertTriangle size={10} />{d.failed} failed</span>;
  return <span className="text-[11px] font-label rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2 py-0.5">Ready · {d.parsed}/{d.sections}</span>;
}

export default function DocsLibrary({ unassignedOnly = false }: { unassignedOnly?: boolean }) {
  const [confirm, confirmDialog] = useConfirm();
  const [classes, setClasses] = useState<{ _id: string; name: string; students: number }[]>([]);
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  useEffect(() => { const t = setTimeout(() => setQd(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const [cls, setCls] = useState("all");

  // Server-side: GET /api/teacher/docs?page&limit=20&q&cls&unassigned
  const paged = useServerPage(async (page) => {
    const { data } = await api.get("/api/teacher/docs", { params: { page, limit: 20, q: qd, cls, ...(unassignedOnly ? { unassigned: "1" } : {}) } });
    setClasses(data.classrooms || []);
    return { items: data.docs as DocRow[], pagination: data.pagination, extra: data.totals as { docs: number; topics: number; sections: number; unassigned: number } };
  }, [qd, cls, unassignedOnly]);
  const docs = paged.items;
  const error = paged.error ? errMsg(paged.error, "Couldn't load docs") : "";

  if (error) return <div className="p-6"><p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p></div>;
  if (!docs) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const shown = docs;
  const totals = paged.extra || { docs: 0, topics: 0, sections: 0, unassigned: 0 };
  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5">
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Docs", href: "/teacher/docs" }, ...(unassignedOnly ? [{ label: "Unassigned" }] : [])]}
        title={unassignedOnly ? "Unassigned docs" : "All docs"}
        sub={unassignedOnly ? "Docs not assigned to any classroom yet" : `${totals.docs} docs · ${totals.sections} sections · ${totals.topics} topics · ${totals.unassigned} unassigned`}
        actions={<Link href="/teacher/docs/upload" className={btn.primary}><Upload size={15} /> Upload doc</Link>}
      />

      <div className="flex flex-wrap items-center gap-2">
        {!unassignedOnly && (
          <select value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Classroom" className="w-full sm:w-auto min-w-0 rounded-lg border border-line bg-paper-2 px-3 py-2 text-sm outline-none focus:border-rust cursor-pointer">
            <option value="all">All classrooms</option>
            {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            <option value="none">Not assigned</option>
          </select>
        )}
        <label className="flex items-center gap-2 rounded-lg border border-line bg-paper-2 px-3 py-2 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-sm focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs…" className="bg-transparent outline-none text-sm w-full" />
        </label>
        <span className="text-xs text-stone ml-auto">{paged.meta?.total ?? shown.length} shown</span>
      </div>

      {!totals.docs ? (
        <Empty title={unassignedOnly ? "Every doc is assigned to a class" : "No docs yet"}>
          {!unassignedOnly && <>Upload a PDF, split it into sections, then assign sections to classrooms.<div className="mt-5"><Link href="/teacher/docs/upload" className={btn.primary}><Upload size={15} /> Upload doc</Link></div></>}
        </Empty>
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {shown.map((d) => (
            <Link key={d._id} href={`/teacher/docs/${d._id}`} className="card p-4 sm:p-5 min-w-0 hover:border-rust/50 transition-colors flex flex-col group">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-11 h-11 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FileText size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate group-hover:text-rust" title={d.fileName}>{d.fileName}</p>
                  <p className="text-xs text-stone mt-0.5">Uploaded {new Date(d.uploadedAt).toLocaleDateString()}{d.fileSize ? ` · ${fmtSize(d.fileSize)}` : ""}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <DocStatus d={d} />
                  <button
                    type="button"
                    title="Delete doc"
                    aria-label={`Delete ${d.fileName}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      confirm({
                        title: `Delete “${d.fileName}”?`,
                        message: "This document and its sections/topics will be permanently deleted.",
                        confirmLabel: "Delete doc",
                        tone: "danger",
                        icon: "delete",
                        onConfirm: async () => {
                          await api.delete(`/api/files/${d._id}`);
                          reload();
                          window.dispatchEvent(new Event("synexis:docs-changed"));
                        },
                      });
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-stone hover:bg-paper hover:text-rust transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                {[[Layers, d.sections, "sections"], [FileText, d.topics, "topics"], [Users, d.students, "students"]].map(([I, v, l], i) => {
                  const Icon = I as typeof Layers;
                  return (
                    <div key={i} className="rounded-lg bg-paper py-2">
                      <p className="font-label font-bold text-lg leading-none flex items-center justify-center gap-1.5"><Icon size={13} className="text-stone" />{v as number}</p>
                      <p className="text-[11px] text-stone mt-1">{l as string}</p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 pt-3 border-t border-line flex flex-wrap gap-1.5 min-h-[28px]">
                {(d.assignedDepartments || []).map((dep) => (
                  <span key={dep.departmentId} className="max-w-full truncate text-[11px] rounded-full px-2 py-0.5 inline-flex items-center gap-1 bg-rust/10 text-rust font-medium">
                    <Building2 size={10} />Assigned by Dept · {dep.code || dep.name}
                  </span>
                ))}
                {d.classes.length ? d.classes.map((c) => (
                  <span key={c._id} className={`max-w-full truncate text-[11px] rounded-full px-2 py-0.5 inline-flex items-center gap-1 ${c.archived ? "bg-line text-stone" : "bg-[#2f6f6a]/10 text-[#2f6f6a]"}`}>
                    <School size={10} />{c.name} · {c.sections} sec
                  </span>
                )) : !(d.assignedDepartments || []).length ? <span className="text-[11px] text-[#8a6417]">Not assigned to any classroom</span> : null}
              </div>
            </Link>
          ))}
          {!shown.length && <p className="text-sm text-stone">No docs match.</p>}
        </div>
        {paged.pager}
        </>
      )}
      {confirmDialog}
    </div>
  );
}
