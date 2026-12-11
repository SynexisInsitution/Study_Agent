"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PerformanceTab, StreamTab, TeachersTab } from "./tabs";
import { ArrowLeft, Trash2, Plus, X, Search, UsersRound, Check, GraduationCap, Users, Activity, BarChart3, TrendingUp } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, useTeachers, BATCHES_CHANGED, type Batch, type Group, type Teacher } from "@/lib/admin";
import { PageHeader, Card, Button, Input, Select, Field, Spinner, ErrorNote, Badge, Modal, Empty } from "@/components/ui";
import { BarChart, Donut, LineChart } from "@/components/charts";
import UsageView from "@/components/UsageView";

type BatchStudent = { name: string; email: string; groups: string[] };
type BatchPerfOverview = {
  summary: { students: number; attempted: number; vivas: number; avg: number | null; bands: Record<string, number> };
  weeklyTrend?: { label: string; avg: number | null }[];
  daily?: { date: string; vivas: number; chats: number }[];
  subjects: { _id: string; subject: string; subjectCode?: string; vivas: number; avg: number | null }[];
};
const BAND_COLORS = ["#09090b", "#0f766e", "#4f46e5", "#71717a"];

export default function BatchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const params2 = useSearchParams();
  const tab = (["overview", "teachers", "students", "performance", "stream", "usage"].includes(params2.get("tab") || "") ? params2.get("tab") : "overview") as "overview" | "teachers" | "students" | "performance" | "stream" | "usage";
  const { can, me } = useAdmin();
  const full = can("batches.manage");
  const { data, error, loading, reload } = useGet<{ batch: Batch; students: BatchStudent[] }>(`/api/admin/batches/${id}`);
  const perf = useGet<BatchPerfOverview>(tab === "overview" ? `/api/admin/batches/${id}/performance` : null);
  const allGroups = useGet<{ groups: Group[] }>(full ? "/api/admin/groups" : null);
  const { teachers, nameOf } = useTeachers();
  // Suggested by Claude: teachers this user may put on courses (FA: the class's department; HOD: their department)
  const pickable = useGet<{ teachers: Teacher[] }>(`/api/admin/batches/${id}/assignable-teachers`);
  const { departments } = useDepartments();
  const [pickOpen, setPickOpen] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [delOpen, setDelOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sq, setSq] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formYear, setFormYear] = useState("");
  const [formDeptId, setFormDeptId] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [savedDetails, setSavedDetails] = useState(false);

  useEffect(() => {
    if (data?.batch) {
      setFormName(data.batch.name || "");
      setFormCode(data.batch.code || "");
      setFormYear(data.batch.year || "");
      setFormDeptId(data.batch.departmentId || "");
    }
  }, [data?.batch]);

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
    setDeleting(true);
    try {
      await api.delete(`/api/admin/batches/${id}`);
      window.dispatchEvent(new Event(BATCHES_CHANGED));
      router.replace("/batches");
    } catch (e) {
      setErr(errMsg(e));
      setDeleting(false);
      setDelOpen(false);
    }
  };

  const detailsDirty = formName !== (b.name || "") || formCode !== (b.code || "") || formYear !== (b.year || "") || formDeptId !== (b.departmentId || "");
  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailsDirty || !formName.trim()) return;
    setSavingDetails(true);
    const ok = await patch({ name: formName.trim(), code: formCode.trim(), year: formYear.trim(), departmentId: formDeptId || null });
    setSavingDetails(false);
    if (ok) {
      setSavedDetails(true);
      setTimeout(() => setSavedDetails(false), 2000);
    }
  };

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Classes", href: "/batches" }, { label: b.name }]}
        title={b.name}
        sub={`${[b.departmentName, b.code, b.year].filter(Boolean).join(" · ") || "No code or year"} · ${plural(b.groups.length, "batch", "batches")} · ${plural(b.studentCount, "student", "students")}`}
        action={full ? <Button variant="danger" onClick={() => setDelOpen(true)}><Trash2 className="size-4" /> Delete</Button> : undefined}
      />
      <div className="flex gap-6 border-b border-line mb-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([["overview", "Overview"], ["teachers", `Courses (${(b.subjects || []).length})`], ["students", `Students (${b.studentCount})`], ["performance", "Performance"], ["stream", "Stream"], ["usage", "Usage"]] as const).map(([k, l]) => (
          <Link key={k} href={k === "overview" ? `/batches/${id}` : `/batches/${id}?tab=${k}`}
            className={`-mb-px pb-3 text-sm whitespace-nowrap border-b-2 transition ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>{l}</Link>
        ))}
      </div>
      <div className="mb-4"><ErrorNote>{err}</ErrorNote></div>

      {tab === "performance" && <PerformanceTab batchId={id} />}
      {tab === "stream" && <StreamTab batchId={id} />}
      {tab === "usage" && (
        <UsageView
          url={`/api/admin/batches/${id}/usage`}
          tabs={[
            { kind: "group", label: "By batch" },
            { kind: "teacher", label: "By teacher" },
          ]}
          unitHref={(u) => (u.kind === "group" ? `/students/groups?g=${u.id}` : u.kind === "teacher" ? `/teachers/${u.id}` : null)}
        />
      )}
      {tab === "teachers" && <TeachersTab b={b} teachers={teachers} pickable={pickable.data?.teachers} full={full || (me.role.key === "faculty_advisor" && b.advisorId === me.user._id)} patch={patch} />}
      {tab === "overview" && (
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="space-y-4">
          {full && (
            <Card className="p-5">
              <form onSubmit={saveDetails} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-label font-semibold">Details</h2>
                  {savedDetails && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#2f6f6a] font-medium">
                      <Check className="size-3.5" /> Saved
                    </span>
                  )}
                </div>
                <Field label="Name"><Input value={formName} onChange={(e) => setFormName(e.target.value)} required /></Field>
                <div className="grid grid-cols-2 gap-2.5">
                  <Field label="Code"><Input value={formCode} onChange={(e) => setFormCode(e.target.value)} placeholder="e.g. cse-b" /></Field>
                  <Field label="Year"><Input value={formYear} onChange={(e) => setFormYear(e.target.value)} placeholder="e.g. 2026-27" /></Field>
                </div>
                <Field label="Department">
                  <Select value={formDeptId} onChange={(e) => setFormDeptId(e.target.value)}>
                    <option value="">No department</option>
                    {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                  </Select>
                </Field>
                {detailsDirty && (
                  <div className="pt-1 flex justify-end">
                    <Button type="submit" loading={savingDetails} className="w-full">Save changes</Button>
                  </div>
                )}
              </form>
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
                  <li key={g._id} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-paper/50 transition-colors">
                    <Link href={`/students/groups?g=${g._id}`} className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="size-8 rounded-lg grid place-items-center border border-line bg-paper text-stone shrink-0"><UsersRound className="size-4" /></span>
                      <span className="font-medium truncate">{g.name}</span>
                      <span className="text-xs text-stone shrink-0">{plural(g.members, "student", "students")}</span>
                    </Link>
                    {full && (
                      <button onClick={() => patch({ groupIds: b.groupIds.filter((x) => x !== String(g._id)) })}
                        className="p-1 text-stone hover:text-red-700 cursor-pointer" aria-label="Unassign batch" title="Unassign batch"><X className="size-4" /></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid sm:grid-cols-2 gap-4">
            <Card className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="size-8 rounded-lg bg-brand/10 text-brand grid place-items-center"><GraduationCap className="size-4" /></span>
                  <h3 className="font-label font-semibold text-sm">Teachers ({b.teacherIds.length})</h3>
                </div>
                <Link href={`/batches/${id}?tab=teachers`} className="text-xs text-brand hover:underline">Manage →</Link>
              </div>
              {b.teacherIds.length === 0 ? (
                <p className="text-xs text-stone">No teachers assigned yet.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {b.teacherIds.slice(0, 4).map((tid) => (
                    <li key={tid} className="flex items-center justify-between gap-2">
                      <Link href={`/teachers/${tid}`} className="truncate hover:text-brand hover:underline font-medium">{nameOf(tid)}</Link>
                      {b.advisorId === tid && <Badge tone="brand">Advisor</Badge>}
                    </li>
                  ))}
                  {b.teacherIds.length > 4 && <li className="text-xs text-stone">+{b.teacherIds.length - 4} more</li>}
                </ul>
              )}
            </Card>

            <Card className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="size-8 rounded-lg bg-brand/10 text-brand grid place-items-center"><Users className="size-4" /></span>
                  <h3 className="font-label font-semibold text-sm">Students ({b.studentCount})</h3>
                </div>
                <Link href={`/batches/${id}?tab=students`} className="text-xs text-brand hover:underline">View all →</Link>
              </div>
              {(data.students || []).length === 0 ? (
                <p className="text-xs text-stone">No students in this class yet.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {(data.students || []).slice(0, 4).map((s) => (
                    <li key={s.email} className="flex items-center justify-between gap-2">
                      <span className="truncate">{s.name || s.email.split("@")[0]}</span>
                      <span className="text-xs text-stone truncate max-w-[140px]">{s.email}</span>
                    </li>
                  ))}
                  {(data.students || []).length > 4 && <li className="text-xs text-stone">+{(data.students || []).length - 4} more</li>}
                </ul>
              )}
            </Card>
          </div>
        </div>

        {/* Analytics graphs row */}
        <div className="lg:col-span-3 grid lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-label font-semibold text-sm inline-flex items-center gap-2">
                <TrendingUp className="size-4 text-brand" /> Viva score trend
              </h3>
              <span className="text-xs text-stone">last 8 weeks</span>
            </div>
            <LineChart
              labels={(perf.data?.weeklyTrend || []).map((w) => w.label)}
              series={[{ name: "Avg score", values: (perf.data?.weeklyTrend || []).map((w) => w.avg), color: "#4f46e5" }]}
              height={200}
            />
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-label font-semibold text-sm inline-flex items-center gap-2">
                <Activity className="size-4 text-brand" /> Engagement
              </h3>
              <span className="text-xs text-stone">last 14 days</span>
            </div>
            <BarChart
              labels={(perf.data?.daily || []).map((x, i, arr) =>
                i === 0 || i === 4 || i === 8 || i === arr.length - 1
                  ? new Date(`${x.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                  : ""
              )}
              series={[
                { name: "Vivas", values: (perf.data?.daily || []).map((x) => x.vivas), color: "#4f46e5" },
                { name: "AI chats", values: (perf.data?.daily || []).map((x) => x.chats), color: "#a1a1aa" },
              ]}
              height={200}
            />
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-label font-semibold text-sm inline-flex items-center gap-2">
                <Activity className="size-4 text-brand" /> Score distribution
              </h3>
              <Link href={`/batches/${id}?tab=performance`} className="text-xs text-brand hover:underline">Full performance →</Link>
            </div>
            {perf.data ? (
              <Donut
                center={perf.data.summary.avg == null ? "—" : `${perf.data.summary.avg}%`}
                sub="avg"
                parts={Object.entries(perf.data.summary.bands || {}).map(([label, value], i) => ({
                  label,
                  value,
                  color: BAND_COLORS[i % BAND_COLORS.length],
                }))}
              />
            ) : (
              <p className="text-xs text-stone">Loading score distribution…</p>
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-label font-semibold text-sm inline-flex items-center gap-2">
                <BarChart3 className="size-4 text-brand" /> Subject performance
              </h3>
              <Link href={`/batches/${id}?tab=teachers`} className="text-xs text-brand hover:underline">Courses →</Link>
            </div>
            {perf.data?.subjects?.length ? (
              <div className="space-y-3">
                {perf.data.subjects.map((sub) => (
                  <Link key={sub._id} href={`/batches/${id}/courses/${sub._id}`} className="block group">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-char truncate group-hover:text-brand transition-colors">
                        {sub.subject} <span className="text-stone font-normal">· {sub.vivas} vivas</span>
                      </span>
                      <span className="font-mono text-char tabular-nums shrink-0">
                        {sub.avg == null ? "—" : `${sub.avg}%`}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-line overflow-hidden">
                      <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${sub.avg ?? 0}%` }} />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone">No course performance data yet.</p>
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
      <Modal open={delOpen} title="Delete class?" onClose={() => !deleting && setDelOpen(false)}>
        <p className="text-sm text-stone">
          Delete <strong className="text-char">{b.name}</strong>? Its batches and students will be kept.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" disabled={deleting} onClick={() => setDelOpen(false)}>Cancel</Button>
          <Button variant="danger" loading={deleting} onClick={del}>Delete class</Button>
        </div>
      </Modal>
    </>
  );
}
