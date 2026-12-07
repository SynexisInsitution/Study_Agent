"use client";

import { useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Search, UserPlus, Trash2, UsersRound, Upload, Pencil } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, type DirStudent, type Group } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Select, Field, Textarea, Modal, Spinner, ErrorNote, Empty, Badge, parseEmails } from "@/components/ui";

// Institution student directory → put students into groups → groups go into batches.
export default function StudentsPage() {
  const { can, me } = useAdmin();
  const manage = can("students.manage") && me.role.key !== "faculty_advisor";
  const { data, error, loading, reload } = useGet<{ students: DirStudent[]; total: number }>("/api/admin/students");
  const groups = useGet<{ groups: Group[] }>("/api/admin/groups");
  const { departments } = useDepartments();
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const params = useSearchParams();
  const router = useRouter();
  const filter: "all" | "ungrouped" = params.get("view") === "ungrouped" ? "ungrouped" : "all";
  const setFilter = (f: "all" | "ungrouped") => router.replace(f === "all" ? "/students" : "/students?view=ungrouped");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [text, setText] = useState("");
  const [target, setTarget] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editStudent, setEditStudent] = useState<DirStudent | null>(null);
  const [editForm, setEditForm] = useState({ name: "", rollNo: "", departmentId: "", year: "" });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDept, setBulkDept] = useState("");
  const [bulkYear, setBulkYear] = useState("");

  const patchStudent = async (email: string, patch: Record<string, unknown>) => {
    try {
      await api.patch(`/api/admin/students/${encodeURIComponent(email)}`, patch);
      reload();
    } catch (e) {
      alert(errMsg(e));
    }
  };

  const openEdit = (s: DirStudent) => {
    setEditStudent(s);
    setEditForm({
      name: s.name || "",
      rollNo: s.rollNo || "",
      departmentId: s.departmentId || "",
      year: s.year ? String(s.year) : "",
    });
  };

  const saveEdit = async () => {
    if (!editStudent) return;
    setBusy(true);
    try {
      await api.patch(`/api/admin/students/${encodeURIComponent(editStudent.email)}`, {
        name: editForm.name,
        rollNo: editForm.rollNo,
        departmentId: editForm.departmentId || null,
        year: editForm.year ? Number(editForm.year) : null,
      });
      setEditStudent(null);
      reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const applyBulkDeptYear = async () => {
    setBusy(true);
    try {
      const patch: Record<string, unknown> = {};
      if (bulkDept !== "__keep") patch.departmentId = bulkDept || null;
      if (bulkYear !== "__keep") patch.year = bulkYear ? Number(bulkYear) : null;
      await Promise.all([...sel].map((email) => api.patch(`/api/admin/students/${encodeURIComponent(email)}`, patch)));
      setBulkOpen(false);
      setSel(new Set());
      reload();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(() => {
    const s = q.toLowerCase().trim();
    return (data?.students || [])
      .filter((x) => filter === "all" || !x.groups.length)
      .filter((x) => !deptFilter || (deptFilter === "__none" ? !x.departmentId : x.departmentId === deptFilter))
      .filter((x) => !yearFilter || (yearFilter === "__none" ? !x.year : String(x.year || "") === yearFilter))
      .filter((x) => !batchFilter || x.groups.some((g) => g._id === batchFilter))
      .filter((x) => !s || x.email.includes(s) || x.name.toLowerCase().includes(s) || x.rollNo.toLowerCase().includes(s));
  }, [data, q, filter, deptFilter, yearFilter, batchFilter]);

  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.email));
  const toggle = (e: string) => setSel((p) => { const n = new Set(p); if (n.has(e)) n.delete(e); else n.add(e); return n; });
  const ungrouped = (data?.students || []).filter((s) => !s.groups.length).length;

  // Accepts "email", "Name <email>" or CSV rows "name,email[,roll]"
  const parsed = useMemo(() => text.split(/\n+/).flatMap((line) => {
    const cols = line.split(",").map((c) => c.trim());
    if (cols.length >= 2 && cols.some((c) => c.includes("@"))) {
      const ei = cols.findIndex((c) => c.includes("@"));
      const rest = cols.filter((_, i) => i !== ei);
      return [{ email: cols[ei].toLowerCase(), name: rest[0] || "", rollNo: rest[1] || "" }];
    }
    return parseEmails(line).map((p) => ({ ...p, rollNo: "" }));
  }).filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)), [text]);

  const onFile = async (f: File) => setText(await f.text());

  const add = async () => {
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.post("/api/admin/students", { students: parsed });
      setMsg(`${data.added} added${data.skipped ? `, ${data.skipped} already in the list` : ""}`);
      setText(""); reload();
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirm(`Remove ${sel.size} student(s) from the institution and all its groups?`)) return;
    await api.post("/api/admin/students/remove", { emails: [...sel] }).catch((e) => alert(errMsg(e)));
    setSel(new Set()); reload(); groups.reload();
  };

  const addToGroup = async () => {
    setBusy(true); setMsg(null);
    const members = (data?.students || []).filter((s) => sel.has(s.email)).map(({ name, email }) => ({ name, email }));
    try {
      if (target === "__new") await api.post("/api/admin/groups", { name: newGroup, members });
      else await api.patch(`/api/admin/groups/${target}`, { addMembers: members });
      setGroupOpen(false); setSel(new Set()); setNewGroup(""); reload(); groups.reload();
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader
        title={filter === "ungrouped" ? "Not in a batch" : "All students"}
        sub="Every student in your institution. Put them into batches, then assign batches to classes."
        action={manage && <Button onClick={() => { setAddOpen(true); setMsg(null); }}><UserPlus className="size-4" /> Add students</Button>}
      />
      <ErrorNote>{error}</ErrorNote>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or roll no." className="pl-9" />
        </div>
        <div className="flex border border-line text-sm">
          {([["all", `All (${data?.total ?? 0})`], ["ungrouped", `Not in a batch (${ungrouped})`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`px-3 py-2 ${filter === k ? "bg-brand/10 text-brand" : "text-stone hover:text-char"}`}>{l}</button>
          ))}
        </div>
        <div className="w-44 shrink-0">
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="py-1.5">
            <option value="">All departments</option>
            <option value="__none">No department</option>
            {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </Select>
        </div>
        <div className="w-32 shrink-0">
          <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="py-1.5">
            <option value="">All years</option>
            <option value="__none">No year</option>
            <option value="1">1st Year</option>
            <option value="2">2nd Year</option>
            <option value="3">3rd Year</option>
            <option value="4">4th Year</option>
          </Select>
        </div>
        <div className="w-40 shrink-0">
          <Select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="py-1.5">
            <option value="">All batches</option>
            {(groups.data?.groups || []).map((g) => <option key={g._id} value={g._id}>{g.name}</option>)}
          </Select>
        </div>
        {manage && sel.size > 0 && (
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-stone">{sel.size} selected</span>
            <Button variant="ghost" onClick={() => { setBulkDept("__keep"); setBulkYear("__keep"); setBulkOpen(true); }}>
              Set dept / year
            </Button>
            <Button variant="ghost" onClick={() => { setTarget(groups.data?.groups[0]?._id || "__new"); setGroupOpen(true); setMsg(null); }}>
              <UsersRound className="size-4" /> Add to batch
            </Button>
            <Button variant="danger" onClick={remove}><Trash2 className="size-4" /></Button>
          </div>
        )}
      </div>

      <Card>
        {loading ? <Spinner /> : !rows.length ? (
          <Empty>{data?.total ? "No students match." : "No students yet. Add them by email or upload a CSV."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  {manage && <th className="pl-5 py-3 w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.email)))} className="accent-[var(--color-brand)]" /></th>}
                  <th className="px-5 py-3 font-medium">Student</th>
                  <th className="px-5 py-3 font-medium w-32">Roll no.</th>
                  <th className="px-5 py-3 font-medium w-40">Department</th>
                  <th className="px-5 py-3 font-medium w-28">Year</th>
                  <th className="px-5 py-3 font-medium w-24">Status</th>
                  <th className="px-5 py-3 font-medium">Batches</th>
                  <th className="px-5 py-3 font-medium">Classes</th>
                  {manage && <th className="px-3 py-3 w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((s) => (
                  <tr key={s.email} className="hover:bg-paper/50">
                    {manage && <td className="pl-5 py-3"><input type="checkbox" checked={sel.has(s.email)} onChange={() => toggle(s.email)} className="accent-[var(--color-brand)]" /></td>}
                    <td className="px-5 py-3">
                      <Link href={`/students/${encodeURIComponent(s.email)}`} className="font-medium hover:text-brand">{s.name || s.email.split("@")[0]}</Link>
                      <p className="text-xs text-stone">{s.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      {manage ? (
                        <input
                          key={`${s.email}:${s.rollNo}`}
                          defaultValue={s.rollNo || ""}
                          placeholder="—"
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v !== (s.rollNo || "")) patchStudent(s.email, { rollNo: v });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          className="w-24 bg-transparent border border-transparent hover:border-line focus:border-brand focus:bg-paper rounded px-1.5 py-1 text-xs outline-none"
                        />
                      ) : (
                        <span className="text-stone">{s.rollNo || "—"}</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {manage ? (
                        <Select
                          value={s.departmentId || ""}
                          onChange={(e) => patchStudent(s.email, { departmentId: e.target.value || null })}
                          className="py-1 text-xs"
                        >
                          <option value="">—</option>
                          {departments.map((d) => <option key={d._id} value={d._id}>{d.code || d.name}</option>)}
                        </Select>
                      ) : s.departmentId ? (
                        <Link href={`/departments/${s.departmentId}`}><Badge>{s.departmentName || "Dept"}</Badge></Link>
                      ) : <span className="text-xs text-stone">—</span>}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {manage ? (
                        <Select
                          value={s.year ? String(s.year) : ""}
                          onChange={(e) => patchStudent(s.email, { year: e.target.value ? Number(e.target.value) : null })}
                          className="py-1 text-xs"
                        >
                          <option value="">—</option>
                          <option value="1">1st Yr</option>
                          <option value="2">2nd Yr</option>
                          <option value="3">3rd Yr</option>
                          <option value="4">4th Yr</option>
                          <option value="5">5th Yr</option>
                        </Select>
                      ) : s.year ? <Badge tone="brand">{s.year === 1 ? "1st" : s.year === 2 ? "2nd" : s.year === 3 ? "3rd" : `${s.year}th`} Yr</Badge> : <span className="text-stone">—</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <span className={`size-1.5 rounded-full ${s.status === "active" ? "bg-green-600" : "bg-amber-500"}`} />
                        {s.status === "active" ? "Active" : "Invited"}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {s.groups.length ? s.groups.map((g) => <Link key={g._id} href={`/students/groups?g=${g._id}`}><Badge tone="brand">{g.name}</Badge></Link>) : <Badge tone="warn">No batch</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">{s.batches.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge>{b.name}</Badge></Link>)}</div>
                    </td>
                    {manage && (
                      <td className="px-3 py-3 text-right">
                        <button onClick={() => openEdit(s)} title="Edit student" className="text-stone hover:text-brand p-1">
                          <Pencil className="size-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={addOpen} title="Add students" onClose={() => setAddOpen(false)}>
        <p className="text-sm text-stone mb-3">One per line: <code>email</code>, <code>Name &lt;email&gt;</code> or CSV <code>name, email, roll no.</code></p>
        <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Priya Das, priya@college.edu, 22CS041\nrahul@college.edu"} />
        <div className="flex items-center justify-between mt-2">
          <label className="text-xs text-brand cursor-pointer inline-flex items-center gap-1 hover:underline">
            <Upload className="size-3.5" /> Upload .csv
            <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <span className="text-xs text-stone">{parsed.length} valid</span>
        </div>
        {msg && <p className="text-sm mt-3">{msg}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setAddOpen(false)}>Close</Button>
          <Button onClick={add} loading={busy} disabled={!parsed.length}>Add {parsed.length || ""}</Button>
        </div>
      </Modal>

      <Modal open={groupOpen} title={`Add ${sel.size} student(s) to a group`} onClose={() => setGroupOpen(false)}>
        <div className="space-y-4">
          <Field label="Batch">
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              {groups.data?.groups.map((g) => <option key={g._id} value={g._id}>{g.name} ({g.members.length})</option>)}
              <option value="__new">+ New batch…</option>
            </Select>
          </Field>
          {target === "__new" && <Field label="New batch name"><Input autoFocus value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="e.g. CSE A – Lab 1" /></Field>}
          {msg && <ErrorNote>{msg}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setGroupOpen(false)}>Cancel</Button>
            <Button onClick={addToGroup} loading={busy} disabled={target === "__new" && !newGroup.trim()}>Add</Button>
          </div>
        </div>
      </Modal>
      <Modal open={!!editStudent} title={`Edit ${editStudent?.name || editStudent?.email || "student"}`} onClose={() => setEditStudent(null)}>
        <div className="space-y-3">
          <Field label="Name"><Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></Field>
          <Field label="Roll no."><Input value={editForm.rollNo} onChange={(e) => setEditForm({ ...editForm, rollNo: e.target.value })} placeholder="e.g. 22CS041" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Department">
              <Select value={editForm.departmentId} onChange={(e) => setEditForm({ ...editForm, departmentId: e.target.value })}>
                <option value="">No department</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label="Year">
              <Select value={editForm.year} onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}>
                <option value="">No year</option>
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
                <option value="5">5th Year</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setEditStudent(null)}>Cancel</Button>
            <Button onClick={saveEdit} loading={busy}>Save</Button>
          </div>
        </div>
      </Modal>

      <Modal open={bulkOpen} title={`Set department / year for ${sel.size} student(s)`} onClose={() => setBulkOpen(false)}>
        <div className="space-y-3">
          <Field label="Department">
            <Select value={bulkDept} onChange={(e) => setBulkDept(e.target.value)}>
              <option value="__keep">Keep unchanged</option>
              <option value="">No department</option>
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="Year">
            <Select value={bulkYear} onChange={(e) => setBulkYear(e.target.value)}>
              <option value="__keep">Keep unchanged</option>
              <option value="">No year</option>
              <option value="1">1st Year</option>
              <option value="2">2nd Year</option>
              <option value="3">3rd Year</option>
              <option value="4">4th Year</option>
              <option value="5">5th Year</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button onClick={applyBulkDeptYear} loading={busy}>Apply</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
