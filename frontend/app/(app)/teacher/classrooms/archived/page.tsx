"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArchiveRestore, Trash2, Users } from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { useServerPage } from "@/components/ui/Pager";
import { classroomApi, type ClassroomSummary, PageHeader, Empty, btn, errMsg, notifyClassroomsChanged } from "@/components/teacher/classrooms";

export default function ArchivedClassroomsPage() {
  const [error, setError] = useState("");
  // Server-side: GET /api/groups?archived=true&page&limit=20
  const paged = useServerPage((page) => classroomApi.page(page, { archived: true }), []);
  const list = paged.items;
  const load = paged.reload;
  useEffect(() => { if (paged.error) setError(errMsg(paged.error, "Couldn't load archived classrooms")); }, [paged.error]);

  const restore = async (c: ClassroomSummary) => {
    try { await classroomApi.setArchived(c._id, false); notifyClassroomsChanged(); load(); } catch (e) { setError(errMsg(e, "Couldn't restore")); }
  };
  const [confirm, dialog] = useConfirm();
  const remove = async (c: ClassroomSummary) => {
    const ok = await confirm({
      title: `Delete "${c.name}" permanently?`,
      message: <>Removes the class and its roster of <b className="text-char">{c.memberCount} students</b>. Docs, accounts and viva history are kept. <b className="text-rust">This can&apos;t be undone.</b></>,
      confirmLabel: "Delete classroom", tone: "danger", icon: "delete",
      onConfirm: () => classroomApi.remove(c._id),
    });
    if (ok) load();
  };

  return (
    <div className="w-full px-5 lg:px-7 py-5 space-y-5">
      {dialog}
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Classrooms", href: "/teacher/classrooms" }, { label: "Archived" }]}
        title="Archived classrooms"
        sub="Hidden from your dashboard, lists and panel. Restore any time."
      />
      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
      {list === null ? (
        <div className="py-20 flex justify-center"><Loader size={44} /></div>
      ) : list.length === 0 ? (
        <Empty title="No archived classrooms">Archive a class from its card or its Settings tab at the end of a term.</Empty>
      ) : (
        <>
        <div className="card divide-y divide-line">
          {list.map((c) => (
            <div key={c._id} className="p-4 flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <Link href={`/teacher/classrooms/${c._id}`} className="font-semibold hover:text-rust">{c.name}</Link>
                <p className="text-xs text-stone mt-0.5 flex items-center gap-3">
                  <span className="flex items-center gap-1"><Users size={12} /> {c.memberCount} students</span>
                  <span>Archived {c.archivedAt ? new Date(c.archivedAt).toLocaleDateString() : ""}</span>
                </p>
              </div>
              <button onClick={() => restore(c)} className={btn.ghost}><ArchiveRestore size={15} /> Restore</button>
              <button onClick={() => remove(c)} className={btn.danger}><Trash2 size={15} /> Delete</button>
            </div>
          ))}
        </div>
        {paged.pager}
        </>
      )}
    </div>
  );
}
