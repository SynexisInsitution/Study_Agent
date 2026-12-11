"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Users, Archive, FileText } from "lucide-react";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { useServerPage } from "@/components/ui/Pager";
import AssignedBatches from "@/components/teacher/AssignedBatches";
import { classroomApi, type ClassroomSummary, PageHeader, Empty, btn, input, errMsg, CLASSROOMS_CHANGED, notifyClassroomsChanged } from "@/components/teacher/classrooms";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

export default function ClassroomsPage() {
  const { can, independent } = useTeacherPolicy();
  const [q, setQ] = useState("");
  // debounce search so we don't hit the API on every keystroke
  const [qDebounced, setQDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setQDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  // Server-side pages: GET /api/groups?page=N&limit=20&q=…
  const paged = useServerPage((page) => classroomApi.page(page, { q: qDebounced }), [qDebounced]);
  const list = paged.items;
  const totals = paged.extra as { classrooms: number; students: number } | undefined;
  const error = paged.error ? errMsg(paged.error, "Couldn't load classrooms") : "";
  const { reload } = paged;
  useEffect(() => {
    window.addEventListener(CLASSROOMS_CHANGED, reload);
    return () => window.removeEventListener(CLASSROOMS_CHANGED, reload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [confirm, dialog] = useConfirm();
  const archive = async (e: React.MouseEvent, c: ClassroomSummary) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await confirm({
      title: `Archive "${c.name}"?`,
      message: <>The class and its <b className="text-char">{c.memberCount} students</b> will be hidden from your dashboard, lists and side panel. Nothing is deleted — restore it any time from <b className="text-char">Archived</b>.</>,
      confirmLabel: "Archive classroom", tone: "warning", icon: "archive",
      onConfirm: () => classroomApi.setArchived(c._id, true),
    });
    if (ok) notifyClassroomsChanged();
  };

  const shown = list || [];
  const [assigned, setAssigned] = useState<number | null>(null);
  const loading = list === null || assigned === null;
  const assignedCount = assigned ?? 0;
  return (
    <div className="w-full px-5 lg:px-7 py-5 space-y-5">
      {dialog}
      <PageHeader
        crumbs={[{ label: "Teacher", href: "/teacher" }, { label: independent ? "Classrooms" : "Classes & courses" }]}
        title={independent ? "All classrooms" : "Classes & courses"}
        sub={totals && assigned !== null ? `${totals.classrooms + assignedCount} ${independent ? "classrooms" : "assigned"}${independent && assignedCount ? ` (${assignedCount} assigned)` : ""} · ${totals.students} students in your own` : undefined}
        actions={<>
          <Link href="/teacher/classrooms/archived" className={btn.ghost}><Archive size={15} /> Archived</Link>
          {can("classrooms.create") && <Link href="/teacher/classrooms/new" className={btn.primary}><Plus size={16} /> New classroom</Link>}
        </>}
      />

      {totals && totals.classrooms > 0 && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search classrooms…" className={`${input} max-w-sm`} />
      )}

      <AssignedBatches q={qDebounced} onCount={setAssigned} />

      {loading ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse" aria-label="Loading classrooms">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="h-5 w-40 rounded bg-line" />
                <div className="h-6 w-12 rounded-full bg-line/70" />
              </div>
              <div className="space-y-2">
                <div className="h-3.5 w-full rounded bg-line/60" />
                <div className="h-3.5 w-2/3 rounded bg-line/50" />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <div className="h-5 w-32 rounded-full bg-line/70" />
                <div className="h-5 w-8 rounded-full bg-line/50" />
              </div>
              <div className="h-3 w-24 rounded bg-line/50" />
            </div>
          ))}
        </div>
      ) : error ? (
        <p role="alert" className="border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>
      ) : totals?.classrooms === 0 && assignedCount > 0 ? (
        can("classrooms.create") ? <p className="text-sm text-stone">You haven&apos;t created any classrooms of your own yet.</p> : null
      ) : totals?.classrooms === 0 ? (
        <Empty title="No classrooms yet">
          Create your first classroom and add students by email.
          <div className="mt-5">{can("classrooms.create") && <Link href="/teacher/classrooms/new" className={btn.primary}><Plus size={16} /> New classroom</Link>}</div>
        </Empty>
      ) : (
        <>
        <AnimatedContent>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {shown.map((c) => (
              <Link key={c._id} href={`/teacher/classrooms/${c._id}`} className="block group min-w-0">
                <SpotlightCard variant="surface" className="h-full p-6 transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <h2 className="font-semibold text-lg truncate group-hover:text-rust">{c.name}</h2>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="font-label text-xs rounded-full bg-paper px-2.5 py-1 flex items-center gap-1"><Users size={12} /> {c.memberCount}</span>
                  <button type="button" onClick={(e) => archive(e, c)} title="Archive classroom" aria-label={`Archive ${c.name}`}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-stone opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-paper hover:text-rust transition cursor-pointer">
                    <Archive size={14} />
                  </button>
                </span>
              </div>
              <p className="text-sm text-stone mt-2 line-clamp-2 min-h-[2.5rem]">{c.description || "No description"}</p>
              {c.nextRounds?.length ? (
                // Later rounds live inside this class: one dot per round + a "Round N done" chip each
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1" aria-label={`${c.nextRounds.length + 1} rounds`}>
                    {Array.from({ length: (c.totalRounds || c.nextRounds.length + 1) }, (_, i) => (
                      <span key={i} className={`w-2 h-2 rounded-full ${i === 0 ? "bg-rust" : "border border-dashed border-rust"}`} />
                    ))}
                  </span>
                  {c.nextRounds.map((r) => (
                    <span key={r._id} role="link" tabIndex={0} title={`Open ${r.name}`}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.location.assign(`/teacher/classrooms/${r._id}?tab=Results`); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); window.location.assign(`/teacher/classrooms/${r._id}?tab=Results`); } }}
                      className="font-label text-[11px] rounded-full border border-dashed border-rust/60 text-rust px-2 py-0.5 hover:bg-rust/10 cursor-pointer">
                      ✓ Round {r.round} done · {r.students}
                    </span>
                  ))}
                </div>
              ) : null}
              {/* assigned docs: first one + "+N" (hover lists the rest) */}
              <div className="mt-3 flex items-center gap-1.5 min-w-0 text-xs">
                <FileText size={12} className="text-stone shrink-0" />
                {c.docs?.length ? (
                  <>
                    <span className="truncate rounded-full bg-rust/10 text-rust px-2 py-0.5" title={c.docs[0].fileName}>{c.docs[0].fileName.replace(/\.pdf$/i, "")}</span>
                    {c.docs.length > 1 && (
                      // hover "+N" → styled list of every assigned doc
                      <span className="relative shrink-0 group/docs">
                        <span className="rounded-full bg-line text-stone px-1.5 py-0.5 font-label cursor-default group-hover/docs:bg-char group-hover/docs:text-paper-2">+{c.docs.length - 1}</span>
                        <span role="tooltip" className="invisible opacity-0 group-hover/docs:visible group-hover/docs:opacity-100 transition absolute right-0 bottom-full mb-2 z-50 w-64 card popover-solid p-2.5 shadow-[0_18px_40px_rgba(28,26,23,0.18)] text-left">
                          <span className="block font-label text-[10px] uppercase tracking-wider text-stone mb-1">{c.docs.length} assigned docs</span>
                          {c.docs.map((d) => (
                            <span key={d._id} className="flex items-center gap-1.5 py-0.5 text-xs text-char">
                              <FileText size={11} className="text-rust shrink-0" /><span className="truncate">{d.fileName}</span>
                            </span>
                          ))}
                        </span>
                      </span>
                    )}
                  </>
                ) : <span className="text-stone">No docs assigned</span>}
              </div>
              <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-stone mt-5">
                Updated {c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : "—"}
              </p>
                </SpotlightCard>
              </Link>
            ))}
            {shown.length === 0 && <p className="text-sm text-stone">No classroom matches “{q}”.</p>}
          </div>
        </AnimatedContent>
        {paged.pager}
        </>
      )}
    </div>
  );
}
