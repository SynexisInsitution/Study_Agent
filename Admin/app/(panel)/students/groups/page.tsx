"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, Search, UsersRound, X } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, type DirStudent, type Group } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Card, PageHeader, Button, Input, Select, Field, Modal, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

// Groups are named lists of students. Only groups are assigned to batches.
function GroupsInner() {
  const { can, me } = useAdmin();
  const manage = can("students.manage");
  const isAdvisor = me.role.key === "faculty_advisor";
  const router = useRouter();
  const params = useSearchParams();
  const groups = useGet<{ groups: Group[] }>("/api/admin/groups");
  const dir = useGet<{ students: DirStudent[] }>(manage ? "/api/admin/students" : null);
  const { departments } = useDepartments();
  const [deptFilter, setDeptFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const allList = groups.data?.groups || [];
  const list = useMemo(() => allList.filter((x) => {
    if (deptFilter === "__none" && x.departmentId) return false;
    if (deptFilter && deptFilter !== "__none" && x.departmentId !== deptFilter) return false;
    if (yearFilter === "__none" && x.year) return false;
    if (yearFilter && yearFilter !== "__none" && String(x.year || "") !== yearFilter) return false;
    return true;
  }), [allList, deptFilter, yearFilter]);
  const activeId = params.get("g") || list[0]?._id;
  const g = allList.find((x) => x._id === activeId);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [newDeptId, setNewDeptId] = useState("");
  const [newYear, setNewYear] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [pq, setPq] = useState("");
  const [mq, setMq] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { setMq(""); }, [activeId]);
  useEffect(() => { if (params.get("new") === "1") setCreateOpen(true); }, [params]);

  const memberSet = useMemo(() => new Set(g?.members.map((m) => m.email)), [g]);
  const candidates = useMemo(() => {
    const s = pq.toLowerCase();
    return (dir.data?.students || []).filter((x) => !memberSet.has(x.email) && (!s || x.email.includes(s) || x.name.toLowerCase().includes(s)));
  }, [dir.data, memberSet, pq]);

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); await groups.reload(); dir.reload(); refreshPanel(); return true; } catch (e) { setErr(errMsg(e)); return false; }
  };

  const create = () => run(async () => {
    const { data } = await api.post("/api/admin/groups", {
      name,
      departmentId: newDeptId || null,
      year: newYear ? Number(newYear) : null,
    });
    setCreateOpen(false); setName(""); setNewDeptId(""); setNewYear("");
    router.push(`/students/groups?g=${data.group._id}`);
  });

  const addPicked = async () => {
    if (!g) return;
    const members = (dir.data?.students || []).filter((s) => pick.has(s.email)).map(({ name, email }) => ({ name, email }));
    if (await run(() => api.patch(`/api/admin/groups/${g._id}`, { addMembers: members }))) { setPick(new Set()); setPickOpen(false); }
  };

  if (groups.loading) return <Spinner />;
  const shown = (g?.members || []).filter((m) => !mq || m.email.includes(mq.toLowerCase()) || m.name.toLowerCase().includes(mq.toLowerCase()));

  return (
    <>
      <PageHeader
        title="Batches"
        sub="Named sets of students. Assign batches to classes; a student can be in several batches."
        action={manage && !isAdvisor && <Button onClick={() => setCreateOpen(true)}><Plus className="size-4" /> New batch</Button>}
      />
      <div className="mb-4"><ErrorNote>{err || groups.error}</ErrorNote></div>

      {!allList.length ? (
        <Card><Empty>No batches yet. Create one, or select students on the <Link href="/students" className="text-brand underline">Students</Link> page and add them to a new batch.</Empty></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="w-48 shrink-0">
              <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="py-1.5">
                <option value="">All departments</option>
                <option value="__none">No department</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </Select>
            </div>
            <div className="w-36 shrink-0">
              <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="py-1.5">
                <option value="">All years</option>
                <option value="__none">No year</option>
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
              </Select>
            </div>
          </div>
          <div className="grid lg:grid-cols-[280px_1fr] gap-6">
          <Card className="divide-y divide-line h-fit">
            {!list.length ? <div className="p-4 text-xs text-stone">No batches match these filters.</div> : list.map((x) => (
              <button key={x._id} onClick={() => router.push(`/students/groups?g=${x._id}`)}
                className={`w-full text-left px-4 py-3 border-l-2 transition ${x._id === activeId ? "border-brand bg-brand/5" : "border-transparent hover:bg-paper"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-medium truncate ${x._id === activeId ? "text-brand" : ""}`}>{x.name}</span>
                  <span className="text-xs text-stone tabular-nums">{x.members.length}</span>
                </div>
                <p className="text-xs text-stone mt-0.5 truncate">
                  {x.departmentName ? `${x.departmentName}${x.year ? ` · Yr ${x.year}` : ""} · ` : x.year ? `Year ${x.year} · ` : ""}
                  {x.batches.length ? x.batches.map((b) => b.name).join(", ") : "Not in a class"}
                </p>
              </button>
            ))}
          </Card>

          {g && (
            <Card>
              <div className="px-6 py-5 border-b border-line flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  {manage && !isAdvisor ? (
                    <input key={g._id} defaultValue={g.name} onBlur={(e) => e.target.value.trim() && e.target.value !== g.name && run(() => api.patch(`/api/admin/groups/${g._id}`, { name: e.target.value }))}
                      className="text-lg font-semibold bg-transparent outline-none border-b border-transparent focus:border-line w-full" />
                  ) : <h2 className="text-lg font-semibold">{g.name}</h2>}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs text-stone">
                    <UsersRound className="size-3.5" /> {g.members.length} students ·
                    {g.departmentId && <Link href={`/departments/${g.departmentId}`}><Badge>{g.departmentName || "Department"}</Badge></Link>}
                    {g.year && <Badge tone="brand">{g.year === 1 ? "1st" : g.year === 2 ? "2nd" : g.year === 3 ? "3rd" : `${g.year}th`} Year</Badge>}
                    {g.batches.length ? g.batches.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge tone="brand">{b.name}</Badge></Link>) : <Badge tone="warn">Not in a class</Badge>}
                  </div>
                  {manage && !isAdvisor && (
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <div className="w-44 shrink-0">
                        <Select value={g.departmentId || ""} onChange={(e) => run(() => api.patch(`/api/admin/groups/${g._id}`, { departmentId: e.target.value || null }))} className="py-1 text-xs">
                          <option value="">No department</option>
                          {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                        </Select>
                      </div>
                      <div className="w-32 shrink-0">
                        <Select value={g.year ? String(g.year) : ""} onChange={(e) => run(() => api.patch(`/api/admin/groups/${g._id}`, { year: e.target.value ? Number(e.target.value) : null }))} className="py-1 text-xs">
                          <option value="">No year</option>
                          <option value="1">1st Year</option>
                          <option value="2">2nd Year</option>
                          <option value="3">3rd Year</option>
                          <option value="4">4th Year</option>
                        </Select>
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  {manage && <Button onClick={() => { setPick(new Set()); setPq(""); setPickOpen(true); }}><Plus className="size-4" /> Add students</Button>}
                  {manage && !isAdvisor && (
                    <Button variant="danger" onClick={() => confirm(`Delete batch "${g.name}"? It will be removed from its classes; students stay in the institution.`) && run(async () => { await api.delete(`/api/admin/groups/${g._id}`); router.push("/students/groups"); })}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="px-6 py-3 border-b border-line">
                <div className="relative max-w-xs">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
                  <Input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="Search members" className="pl-9 py-1.5" />
                </div>
              </div>

              {!g.members.length ? <Empty>No students in this batch yet.</Empty> : (
                <ul className="divide-y divide-line max-h-[60vh] overflow-auto">
                  {shown.map((m) => (
                    <li key={m.email} className="flex items-center justify-between px-6 py-2.5 text-sm hover:bg-paper/50">
                      <span className="min-w-0">
                        <span className="font-medium">{m.name || m.email.split("@")[0]}</span>{" "}
                        <span className="text-stone">{m.email}</span>
                      </span>
                      {manage && (
                        <button onClick={() => run(() => api.patch(`/api/admin/groups/${g._id}`, { removeEmails: [m.email] }))}
                          className="text-stone hover:text-red-700" aria-label="Remove from batch"><X className="size-4" /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          </div>
        </>
      )}

      <Modal open={createOpen} title="New batch" onClose={() => { setCreateOpen(false); if (params.get("new")) router.replace("/students/groups"); }}>
        <div className="space-y-3">
          <Field label="Batch name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CSE A – Lab 1" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Department">
              <Select value={newDeptId} onChange={(e) => setNewDeptId(e.target.value)}>
                <option value="">No department</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label="Year">
              <Select value={newYear} onChange={(e) => setNewYear(e.target.value)}>
                <option value="">No year</option>
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
              </Select>
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button onClick={create} disabled={!name.trim()}>Create</Button>
        </div>
      </Modal>

      <Modal open={pickOpen} title={`Add students to ${g?.name || "group"}`} onClose={() => setPickOpen(false)} wide>
        <div className="relative mb-3">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input autoFocus value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search the student list" className="pl-9" />
        </div>
        <div className="border border-line max-h-[50vh] overflow-auto divide-y divide-line">
          {!candidates.length ? <Empty>{dir.data?.students.length ? "Everyone matching is already in this batch." : <>No students yet — <Link href="/students" className="text-brand underline">add students</Link> first.</>}</Empty> :
            candidates.map((s) => (
              <label key={s.email} className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
                <input type="checkbox" checked={pick.has(s.email)} className="accent-[var(--color-brand)]"
                  onChange={() => setPick((p) => { const n = new Set(p); if (n.has(s.email)) n.delete(s.email); else n.add(s.email); return n; })} />
                <span className="flex-1 min-w-0"><span className="font-medium">{s.name || s.email.split("@")[0]}</span> <span className="text-stone">{s.email}</span></span>
                {!s.groups.length && <Badge tone="warn">No batch</Badge>}
              </label>
            ))}
        </div>
        <div className="flex items-center justify-between mt-4">
          <button className="text-xs text-brand hover:underline" onClick={() => setPick(new Set(candidates.map((c) => c.email)))}>Select all {candidates.length}</button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setPickOpen(false)}>Cancel</Button>
            <Button onClick={addPicked} disabled={!pick.size}>Add {pick.size || ""}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export default function GroupsPage() {
  return <Suspense fallback={<Spinner />}><GroupsInner /></Suspense>;
}
