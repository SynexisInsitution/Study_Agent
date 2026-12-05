"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PerformanceTab, StreamTab } from "./tabs";
import { ArrowLeft, Trash2, Plus, X, Search, UsersRound } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, useTeachers, BATCHES_CHANGED, type Batch, type Group } from "@/lib/admin";
import { Card, Button, Input, Select, Field, Spinner, ErrorNote, Badge, Modal, Empty } from "@/components/ui";

type BatchStudent = { name: string; email: string; groups: string[] };

export default function BatchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const params2 = useSearchParams();
  const tab = (["overview", "students", "performance", "stream"].includes(params2.get("tab") || "") ? params2.get("tab") : "overview") as "overview" | "students" | "performance" | "stream";
  const { can } = useAdmin();
  const full = can("batches.manage");
  const { data, error, loading, reload } = useGet<{ batch: Batch; students: BatchStudent[] }>(`/api/admin/batches/${id}`);
  const allGroups = useGet<{ groups: Group[] }>(full ? "/api/admin/groups" : null);
  const { teachers, nameOf } = useTeachers();
  const [pickOpen, setPickOpen] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [sq, setSq] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const students = useMemo(() => {
    const s = sq.toLowerCase();
    return (data?.students || []).filter((x) => !s || x.email.includes(s) || x.name.toLowerCase().includes(s));
  }, [data, sq]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const b = data.batch;
  const available = (allGroups.data?.groups || []).filter((g) => !b.groupIds.includes(g._id));

  const patch = async (body: Record<string, unknown>) => {
    setErr(null);
    try { await api.patch(`/api/admin/batches/${id}`, body); await reload(); allGroups.reload(); window.dispatchEvent(new Event(BATCHES_CHANGED)); return true; }
    catch (e) { setErr(errMsg(e)); return false; }
  };

  const toggleTeacher = (uid: string) => {
    const has = b.teacherIds.includes(uid);
    if (has && b.advisorId === uid) return setErr("Change the advisor before removing them from the class");
    patch({ teacherIds: has ? b.teacherIds.filter((t) => t !== uid) : [...b.teacherIds, uid] });
  };

  const del = async () => {
    if (!confirm(`Delete batch "${b.name}"? Batches and students are kept.`)) return;
    await api.delete(`/api/admin/batches/${id}`);
    window.dispatchEvent(new Event(BATCHES_CHANGED));
    router.replace("/batches");
  };


  return (
    <>
      <Link href="/batches" className="md:hidden inline-flex items-center gap-1 text-sm text-stone hover:text-char mb-4"><ArrowLeft className="size-4" /> Classes</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">{b.name}</h1>
          <p className="text-sm text-stone">{[b.code, b.year].filter(Boolean).join(" · ") || "—"} · {b.groups.length} groups · {b.studentCount} students</p>
        </div>
        <div className="flex gap-2">
          {full && <Button variant="danger" onClick={del}><Trash2 className="size-4" /> Delete</Button>}
        </div>
      </div>
      <div className="flex gap-6 border-b border-line mb-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([["overview", "Overview"], ["students", `Students (${b.studentCount})`], ["performance", "Performance"], ["stream", "Stream"]] as const).map(([k, l]) => (
          <Link key={k} href={k === "overview" ? `/batches/${id}` : `/batches/${id}?tab=${k}`}
            className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 transition ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>{l}</Link>
        ))}
      </div>
      <div className="mb-4"><ErrorNote>{err}</ErrorNote></div>

      {tab === "performance" && <PerformanceTab batchId={id} />}
      {tab === "stream" && <StreamTab batchId={id} />}
      {tab === "overview" && (
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          {full && (
            <Card className="p-5 space-y-3">
              <h2 className="font-label font-semibold">Details</h2>
              <Field label="Name"><Input defaultValue={b.name} onBlur={(e) => e.target.value !== b.name && patch({ name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Code"><Input defaultValue={b.code} onBlur={(e) => e.target.value !== b.code && patch({ code: e.target.value })} /></Field>
                <Field label="Year"><Input defaultValue={b.year} onBlur={(e) => e.target.value !== b.year && patch({ year: e.target.value })} /></Field>
              </div>
            </Card>
          )}

          <Card className="p-5 space-y-3">
            <h2 className="font-label font-semibold">Faculty advisor</h2>
            <p className="text-xs text-stone">Maintains this class: its batches, students and stream.</p>
            {full ? (
              <Select value={b.advisorId || ""} onChange={(e) => patch({ advisorId: e.target.value || null })}>
                <option value="">— None —</option>
                {teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name || t.email}</option>)}
              </Select>
            ) : <p className="text-sm font-medium">{b.advisorId ? nameOf(b.advisorId) : "None"}</p>}
          </Card>

          <Card className="p-5">
            <h2 className="font-label font-semibold mb-3">Assigned teachers</h2>
            {teachers.length === 0 && <p className="text-sm text-stone">No teachers in the institution yet.</p>}
            <ul className="space-y-1.5">
              {teachers.map((t) => {
                const on = b.teacherIds.includes(t.userId);
                if (!full && !on) return null;
                return (
                  <li key={t.userId}>
                    <label className="flex items-center gap-2 text-sm">
                      {full && <input type="checkbox" checked={on} onChange={() => toggleTeacher(t.userId)} className="accent-[var(--color-brand)]" />}
                      <span className="flex-1">{t.name || t.email}</span>
                      {b.advisorId === t.userId && <Badge tone="brand">Advisor</Badge>}
                      <Link href={`/teachers/${t.userId}`} className="text-xs text-stone hover:text-brand">View</Link>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <Card>
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <h2 className="font-label font-semibold">Batches <span className="text-stone font-normal">({b.groups.length})</span></h2>
              {full && <Button onClick={() => { setPick([]); setPickOpen(true); }}><Plus className="size-4" /> Assign batches</Button>}
            </div>
            {!b.groups.length ? <Empty>No batches assigned. Students join a class only through batches.</Empty> : (
              <ul className="divide-y divide-line">
                {b.groups.map((g) => (
                  <li key={g._id} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-paper/50">
                    <Link href={`/students/groups?g=${g._id}`} className="flex items-center gap-3 min-w-0">
                      <span className="size-8 grid place-items-center border border-line text-stone"><UsersRound className="size-4" /></span>
                      <span className="font-medium truncate">{g.name}</span>
                      <span className="text-xs text-stone">{g.members} students</span>
                    </Link>
                    {full && (
                      <button onClick={() => patch({ groupIds: b.groupIds.filter((x) => x !== String(g._id)) })}
                        className="text-stone hover:text-red-700" aria-label="Unassign batch"><X className="size-4" /></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      )}

      {tab === "students" && (
        <div>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-line">
              <h2 className="font-label font-semibold">Students <span className="text-stone font-normal">({b.studentCount})</span></h2>
              <div className="flex items-center gap-2">
                <div className="relative w-56">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
                  <Input value={sq} onChange={(e) => setSq(e.target.value)} placeholder="Search" className="pl-9 py-1.5" />
                </div>
                {full && <Button onClick={() => { setPick([]); setPickOpen(true); }}><Plus className="size-4" /> Assign batches</Button>}
              </div>
            </div>
            {!students.length ? (
              b.studentCount ? <Empty>No students match.</Empty> : (
                <Empty title="No students yet">
                  Students join a batch through its groups.
                  {full && <div className="mt-4"><Button onClick={() => { setPick([]); setPickOpen(true); }}><Plus className="size-4" /> Assign batches</Button></div>}
                </Empty>
              )
            ) : (
              <ul className="divide-y divide-line max-h-[50vh] overflow-auto">
                {students.map((s) => (
                  <li key={s.email} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <Link href={`/students/${encodeURIComponent(s.email)}`} className="min-w-0 hover:text-brand"><span className="font-medium">{s.name || s.email.split("@")[0]}</span> <span className="text-stone">{s.email}</span></Link>
                    <span className="flex gap-1 shrink-0">{s.groups.map((g) => <Badge key={g}>{g}</Badge>)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="px-5 py-3 border-t border-line text-xs text-stone">Students come from this class&apos;s batches. To add or remove a student, <Link href="/students/groups" className="text-brand hover:underline">edit their batch</Link>.</p>
          </Card>
        </div>
      )}

      <Modal open={pickOpen} title="Assign batches" onClose={() => setPickOpen(false)}>
        <div className="border border-line max-h-[50vh] overflow-auto divide-y divide-line">
          {!available.length ? <Empty>{allGroups.data?.groups.length ? "All batches are already assigned." : <>No batches yet — <Link href="/students/groups" className="text-brand underline">create one</Link>.</>}</Empty> :
            available.map((g) => (
              <label key={g._id} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
                <input type="checkbox" className="accent-[var(--color-brand)]" checked={pick.includes(g._id)}
                  onChange={() => setPick((p) => p.includes(g._id) ? p.filter((x) => x !== g._id) : [...p, g._id])} />
                <span className="flex-1">{g.name}</span>
                <span className="text-xs text-stone">{g.members.length} students{g.batches.length ? ` · in ${g.batches.length} batch(es)` : ""}</span>
              </label>
            ))}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setPickOpen(false)}>Cancel</Button>
          <Button disabled={!pick.length} onClick={async () => { if (await patch({ groupIds: [...b.groupIds, ...pick] })) setPickOpen(false); }}>Assign {pick.length || ""}</Button>
        </div>
      </Modal>
    </>
  );
}
