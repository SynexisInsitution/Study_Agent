"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { Plus } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, useTeachers, BATCHES_CHANGED, type Batch, type Group } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Input, Select, Field, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

export default function BatchesPage() {
  const { me, can } = useAdmin();
  const isHod = me.role.key === "hod";
  const router = useRouter();
  const { data, error, loading } = useGet<{ batches: Batch[] }>("/api/admin/batches");
  const { teachers, nameOf } = useTeachers();
  const { departments } = useDepartments();
  const [deptFilter, setDeptFilter] = useState("");
  const groups = useGet<{ groups: Group[] }>(can("batches.manage") ? "/api/admin/groups" : null);
  const [pickedGroups, setPickedGroups] = useState<string[]>([]);
  const params = useSearchParams();
  const [open, setOpenState] = useState(false);
  useEffect(() => { if (params.get("new") === "1") setOpenState(true); }, [params]);
  const setOpen = (v: boolean) => { setOpenState(v); if (!v && params.get("new")) router.replace("/batches"); };
  const [form, setForm] = useState({ name: "", code: "", year: "", advisorId: "", departmentId: "" });
  useEffect(() => {
    if (isHod && open && !form.departmentId && departments.length) {
      setForm((f) => ({ ...f, departmentId: departments[0]._id }));
    }
  }, [isHod, open, form.departmentId, departments]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { data } = await api.post("/api/admin/batches", {
        ...form,
        departmentId: form.departmentId || null,
        advisorId: form.advisorId || null,
        teacherIds: form.advisorId ? [form.advisorId] : [],
        groupIds: pickedGroups,
      });
      window.dispatchEvent(new Event(BATCHES_CHANGED));
      router.push(`/batches/${data.batch._id}`);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="All classes"
        sub="A class is made of student batches, with assigned teachers and a faculty advisor who maintains it."
        action={can("batches.manage") && <Button onClick={() => setOpen(true)}><Plus className="size-4" /> New class</Button>}
      />
      <ErrorNote>{error}</ErrorNote>
      {!loading && !!data?.batches.length && (
        <div className="mb-4 max-w-xs">
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="">All departments</option>
            <option value="__none">No department</option>
            {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </Select>
        </div>
      )}
      {loading ? <Spinner /> : !data?.batches.length ? <Card><Empty>No classes yet.</Empty></Card> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {data.batches
            .filter((b) => !deptFilter || (deptFilter === "__none" ? !b.departmentId : b.departmentId === deptFilter))
            .map((b) => (
            <Link key={b._id} href={`/batches/${b._id}`}>
              <Card className="p-4 h-full hover:border-brand/40 transition">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{b.name}</p>
                  {b.code && <Badge>{b.code}</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  {b.year && <span className="text-xs text-stone">{b.year}</span>}
                  {b.departmentName && <Badge tone="brand">{b.departmentName}</Badge>}
                </div>
                <p className="text-sm text-stone mt-3">
                  {b.groups.length} groups · {b.studentCount} students · {b.teacherIds.length} teachers · {b.subjects?.length || 0} courses
                </p>
                {!!b.subjects?.length && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {b.subjects.slice(0, 4).map((s, idx) => (
                      <Badge key={s._id || `${s.subject}-${idx}`}>{s.subjectCode ? `${s.subjectCode} · ` : ""}{s.subject}</Badge>
                    ))}
                    {b.subjects.length > 4 && <Badge>+{b.subjects.length - 4}</Badge>}
                  </div>
                )}
                <p className="text-xs mt-2">
                  {b.advisorId ? <>Advisor: <span className="font-medium">{nameOf(b.advisorId)}</span></> : <Badge tone="warn">No advisor</Badge>}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} title="New class" onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="CSE 2026 – Section A" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="CSE-A" /></Field>
            <Field label="Year / term"><Input value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="2026–27" /></Field>
          </div>
          <Field label="Department">
            <Select
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              disabled={isHod && departments.length <= 1}
            >
              {!isHod && <option value="">— None —</option>}
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="Faculty advisor" hint="Can be changed later.">
            <Select value={form.advisorId} onChange={(e) => setForm({ ...form, advisorId: e.target.value })}>
              <option value="">— None —</option>
              {teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name || t.email}</option>)}
            </Select>
          </Field>
          <Field label="Student batches" hint="You can add or remove batches later.">
            <div className="border border-line max-h-40 overflow-auto divide-y divide-line">
              {!groups.data?.groups.length ? <p className="text-sm text-stone px-3 py-2.5">No batches yet — create them under Batches.</p> :
                groups.data.groups.map((g) => (
                  <label key={g._id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer">
                    <input type="checkbox" className="accent-[var(--color-brand)]" checked={pickedGroups.includes(g._id)}
                      onChange={() => setPickedGroups((p) => p.includes(g._id) ? p.filter((x) => x !== g._id) : [...p, g._id])} />
                    <span className="flex-1">{g.name}</span><span className="text-xs text-stone">{g.members.length}</span>
                  </label>
                ))}
            </div>
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={create} loading={busy} disabled={!form.name.trim()}>Create</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
