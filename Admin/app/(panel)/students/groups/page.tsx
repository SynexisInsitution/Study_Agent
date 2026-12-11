"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, Search, UsersRound, X } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, type DirStudent, type Group } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Card, PageHeader, Button, Input, Select, Field, Modal, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";
import Dropdown from "@/components/Dropdown";
import { Pager, PAGE_SIZE } from "@/components/Pager";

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
  const [appliedDept, setAppliedDept] = useState("");
  const [appliedYear, setAppliedYear] = useState("");
  const [pickedBatchId, setPickedBatchId] = useState("");
  const allList = groups.data?.groups || [];
  const list = useMemo(() => allList.filter((x) => {
    if (appliedDept === "__none" && x.departmentId) return false;
    if (appliedDept && appliedDept !== "__none" && x.departmentId !== appliedDept) return false;
    if (appliedYear === "__none" && x.year) return false;
    if (appliedYear && appliedYear !== "__none" && String(x.year || "") !== appliedYear) return false;
    return true;
  }), [allList, appliedDept, appliedYear]);
  const draftList = useMemo(() => allList.filter((x) => {
    if (deptFilter === "__none" && x.departmentId) return false;
    if (deptFilter && deptFilter !== "__none" && x.departmentId !== deptFilter) return false;
    if (yearFilter === "__none" && x.year) return false;
    if (yearFilter && yearFilter !== "__none" && String(x.year || "") !== yearFilter) return false;
    return true;
  }), [allList, deptFilter, yearFilter]);
  const paramId = params.get("g");
  const activeId = (paramId && list.some((x) => x._id === paramId) ? paramId : list[0]?._id) || "";
  const g = list.find((x) => x._id === activeId);

  const applyFilters = async () => {
    setAppliedDept(deptFilter);
    setAppliedYear(yearFilter);
    await groups.reload();
    const target = pickedBatchId && draftList.some((x) => x._id === pickedBatchId) ? pickedBatchId : draftList[0]?._id;
    if (target) router.push(`/students/groups?g=${target}`);
  };

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [newDeptId, setNewDeptId] = useState("");
  const [newYear, setNewYear] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [pq, setPq] = useState("");
  const [mq, setMq] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [memberPage, setMemberPage] = useState(1);

  const [editDeptId, setEditDeptId] = useState("");
  const [editYear, setEditYear] = useState("");
  const [delBatchOpen, setDelBatchOpen] = useState(false);
  const [delSelOpen, setDelSelOpen] = useState(false);

  useEffect(() => { setMq(""); setSel(new Set()); }, [activeId]);
  useEffect(() => { if (params.get("new") === "1") setCreateOpen(true); }, [params]);
  useEffect(() => {
    if (createOpen && !newDeptId && departments.length) setNewDeptId(departments[0]._id);
  }, [createOpen, newDeptId, departments]);
  useEffect(() => {
    setEditDeptId(g?.departmentId || "");
    setEditYear(g?.year ? String(g.year) : "");
  }, [g?._id, g?.departmentId, g?.year]);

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
  const memberPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const safePage = Math.min(memberPage, memberPages);
  const pagedMembers = shown.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const allSel = shown.length > 0 && shown.every((m) => sel.has(m.email));
  const toggleSel = (email: string) => setSel((prev) => {
    const next = new Set(prev);
    if (next.has(email)) next.delete(email);
    else next.add(email);
    return next;
  });
  const toggleAll = () => setSel((prev) => {
    const next = new Set(prev);
    if (allSel) shown.forEach((m) => next.delete(m.email));
    else shown.forEach((m) => next.add(m.email));
    return next;
  });
  const removeSelected = async () => {
    if (!g || !sel.size) return;
    if (await run(() => api.patch(`/api/admin/groups/${g._id}`, { removeEmails: [...sel] }))) {
      setSel(new Set());
      setDelSelOpen(false);
    }
  };
  const deleteBatch = async () => {
    if (!g) return;
    if (await run(async () => { await api.delete(`/api/admin/groups/${g._id}`); router.push("/students/groups"); })) {
      setDelBatchOpen(false);
    }
  };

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
            <Dropdown
              value={deptFilter}
              onChange={setDeptFilter}
              label="Filter by department"
              className="w-48 shrink-0"
              options={[
                { value: "", label: "All departments" },
                { value: "__none", label: "No department" },
                ...departments.map((d) => ({ value: d._id, label: d.name })),
              ]}
            />
            <Dropdown
              value={yearFilter}
              onChange={setYearFilter}
              label="Filter by year"
              className="w-36 shrink-0"
              options={[
                { value: "", label: "All years" },
                { value: "__none", label: "No year" },
                { value: "1", label: "1st Year" },
                { value: "2", label: "2nd Year" },
                { value: "3", label: "3rd Year" },
                { value: "4", label: "4th Year" },
              ]}
            />
            <Dropdown
              value={pickedBatchId && draftList.some((x) => x._id === pickedBatchId) ? pickedBatchId : (draftList[0]?._id || "")}
              onChange={setPickedBatchId}
              label="Select batch"
              placeholder="No matching batches"
              className="w-64 shrink-0"
              options={draftList.map((x) => ({
                value: x._id,
                label: x.name,
                sub: `${x.members.length} ${x.members.length === 1 ? "student" : "students"}${x.departmentName ? ` · ${x.departmentName}` : ""}`,
              }))}
            />
            <Button onClick={applyFilters} className="py-2 px-4 text-xs">
              Apply
            </Button>
          </div>

          {!list.length ? (
            <Card><Empty>No batches match these filters.</Empty></Card>
          ) : g && (
            <Card>
              <div className="px-6 py-5 border-b border-line flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 border border-brand/25 text-brand px-2.5 py-0.5 text-[11px] font-medium">
                      Current batch: {g.name}
                    </span>
                    {g.departmentName && <Badge>{g.departmentName}</Badge>}
                    {g.year && <Badge tone="brand">{g.year === 1 ? "1st" : g.year === 2 ? "2nd" : g.year === 3 ? "3rd" : `${g.year}th`} Year</Badge>}
                  </div>
                  {manage && !isAdvisor ? (
                    <input key={g._id} defaultValue={g.name} onBlur={(e) => e.target.value.trim() && e.target.value !== g.name && run(() => api.patch(`/api/admin/groups/${g._id}`, { name: e.target.value }))}
                      className="text-lg font-semibold bg-transparent outline-none border-b border-transparent focus:border-line w-full" />
                  ) : <h2 className="text-lg font-semibold">{g.name}</h2>}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs text-stone">
                    <UsersRound className="size-3.5" /> {g.members.length} students ·
                    {g.batches.length ? g.batches.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge tone="brand">{b.name}</Badge></Link>) : <Badge tone="warn">Not in a class</Badge>}
                  </div>
                  {manage && !isAdvisor && (
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <Dropdown
                        value={editDeptId}
                        onChange={setEditDeptId}
                        label="Edit batch department"
                        placeholder="Select department…"
                        className="w-48 shrink-0"
                        options={departments.map((d) => ({ value: d._id, label: d.name }))}
                      />
                      <Dropdown
                        value={editYear}
                        onChange={setEditYear}
                        label="Edit batch year"
                        className="w-36 shrink-0"
                        options={[
                          { value: "", label: "No year" },
                          { value: "1", label: "1st Year" },
                          { value: "2", label: "2nd Year" },
                          { value: "3", label: "3rd Year" },
                          { value: "4", label: "4th Year" },
                        ]}
                      />
                      <Button
                        onClick={() => run(() => api.patch(`/api/admin/groups/${g._id}`, { departmentId: editDeptId || null, year: editYear ? Number(editYear) : null }))}
                        disabled={editDeptId === (g.departmentId || "") && editYear === (g.year ? String(g.year) : "")}
                        className="py-2 px-3 text-xs"
                      >
                        Apply
                      </Button>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  {manage && <Button onClick={() => { setPick(new Set()); setPq(""); setPickOpen(true); }}><Plus className="size-4" /> Add students</Button>}
                  {manage && !isAdvisor && (
                    <Button variant="danger" onClick={() => setDelBatchOpen(true)}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="px-6 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
                <div className="relative max-w-xs flex-1 min-w-[200px]">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
                  <Input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="Search members" className="pl-9 py-1.5" />
                </div>
                {manage && sel.size > 0 && (
                  <Button variant="danger" onClick={() => setDelSelOpen(true)} className="py-1.5 px-3 text-xs">
                    <Trash2 className="size-3.5" /> Remove selected ({sel.size})
                  </Button>
                )}
              </div>

              {!g.members.length ? <Empty>No students in this batch yet.</Empty> : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-paper/60 border-b border-line">
                      <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] text-left">
                        {manage && (
                          <th className="pl-6 pr-2 py-2.5 w-10">
                            <input type="checkbox" checked={allSel} onChange={toggleAll} className="accent-[var(--color-brand)] cursor-pointer" />
                          </th>
                        )}
                        <th className="px-3 py-2.5 font-medium w-10">#</th>
                        <th className="px-3 py-2.5 font-medium">Name</th>
                        <th className="px-3 py-2.5 font-medium">Email</th>
                        {manage && <th className="pr-6 py-2.5 w-10" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {pagedMembers.map((m, idx) => (
                        <tr key={m.email} className={`hover:bg-paper/50 ${sel.has(m.email) ? "bg-brand/5" : ""}`}>
                          {manage && (
                            <td className="pl-6 pr-2 py-2.5">
                              <input type="checkbox" checked={sel.has(m.email)} onChange={() => toggleSel(m.email)} className="accent-[var(--color-brand)] cursor-pointer" />
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-xs text-stone tabular-nums">{(safePage - 1) * PAGE_SIZE + idx + 1}</td>
                          <td className="px-3 py-2.5 font-medium">
                            <Link href={`/students/${encodeURIComponent(m.email)}`} className="hover:text-brand hover:underline">
                              {m.name || m.email.split("@")[0]}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-stone">{m.email}</td>
                          {manage && (
                            <td className="pr-6 py-2.5 text-right">
                              <button onClick={() => run(() => api.patch(`/api/admin/groups/${g._id}`, { removeEmails: [m.email] }))}
                                className="text-stone hover:text-red-700 cursor-pointer" aria-label="Remove from batch"><X className="size-4" /></button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager page={safePage} pages={memberPages} total={shown.length} onPage={setMemberPage} />
                </>
              )}
            </Card>
          )}
        </>
      )}

      <Modal open={createOpen} title="New batch" onClose={() => { setCreateOpen(false); if (params.get("new")) router.replace("/students/groups"); }}>
        <div className="space-y-3">
          <Field label="Batch name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CSE A – Lab 1" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Department *">
              <Select
                value={newDeptId}
                onChange={(e) => setNewDeptId(e.target.value)}
                disabled={me.role.key === "hod" && departments.length <= 1}
              >
                {!departments.length && <option value="">No departments yet</option>}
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
          <Button onClick={create} disabled={!name.trim() || (departments.length > 0 && !newDeptId)}>Create</Button>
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

      <Modal open={delBatchOpen} onClose={() => setDelBatchOpen(false)} title="Delete batch">
        <div className="space-y-4">
          <p className="text-sm text-stone">
            Delete batch <span className="font-medium text-char">{g?.name}</span>? It will be removed from its classes; students stay in the institution.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDelBatchOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={deleteBatch}>Delete batch</Button>
          </div>
        </div>
      </Modal>

      <Modal open={delSelOpen} onClose={() => setDelSelOpen(false)} title="Remove selected students">
        <div className="space-y-4">
          <p className="text-sm text-stone">
            Remove <span className="font-medium text-char">{sel.size}</span> selected student{sel.size === 1 ? "" : "s"} from <span className="font-medium text-char">{g?.name}</span>?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDelSelOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={removeSelected}>Remove {sel.size}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export default function GroupsPage() {
  return <Suspense fallback={<Spinner />}><GroupsInner /></Suspense>;
}
