"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Plus, Search, ShieldCheck, Users, Layers, GraduationCap } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { DEPARTMENTS_CHANGED, useAdmin, useGet, useTeachers, type Department } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select, Spinner } from "@/components/ui";

const ORDINAL = (y: number) => (y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : `${y}th`);

export default function DepartmentsPage() {
  const { can } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, loading, reload } = useGet<{ departments: Department[] }>("/api/admin/departments");
  const { teachers } = useTeachers();

  const [q, setQ] = useState("");
  const [open, setOpenState] = useState(false);
  useEffect(() => { if (params.get("new") === "1") setOpenState(true); }, [params]);
  const setOpen = (v: boolean) => { setOpenState(v); if (!v && params.get("new")) router.replace("/departments"); };

  const [form, setForm] = useState({ name: "", code: "", durationYears: "4", hodId: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const departments = useMemo(() => data?.departments || [], [data]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return departments;
    return departments.filter((d) =>
      d.name.toLowerCase().includes(s) ||
      (d.code || "").toLowerCase().includes(s) ||
      (d.hodName || "").toLowerCase().includes(s)
    );
  }, [departments, q]);

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { data: out } = await api.post("/api/admin/departments", {
        name: form.name,
        code: form.code,
        durationYears: Number(form.durationYears) || 4,
        hodId: form.hodId || null,
        description: form.description,
      });
      setOpen(false);
      setForm({ name: "", code: "", durationYears: "4", hodId: "", description: "" });
      window.dispatchEvent(new Event(DEPARTMENTS_CHANGED));
      refreshPanel();
      await reload();
      if (out?.department?._id) router.push(`/departments/${out.department._id}`);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;

  return (
    <div>
      <PageHeader
        title="Departments"
        sub={`${departments.length} department${departments.length === 1 ? "" : "s"} · organize courses, HODs, years, batches, classes & docs`}
        action={can("departments.manage") && (
          <Button onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4" /> New department
          </Button>
        )}
      />

      {departments.length > 0 && (
        <div className="mb-4 max-w-sm relative">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by department name, code or HOD..."
            className="pl-9"
          />
        </div>
      )}

      {!filtered.length ? (
        <Card>
          <Empty>
            {departments.length
              ? "No matching departments. Try clearing your search filter."
              : "No departments yet. Create your first department (e.g. Computer Science, 4-Year Course) and assign an HOD."}
          </Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((d) => (
            <Link key={d._id} href={`/departments/${d._id}`}>
              <Card className="p-4 h-full hover:border-[var(--brand)] transition cursor-pointer flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-[6px] bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink)] truncate">{d.name}</div>
                        <div className="text-[11px] text-[var(--muted)]">{d.durationYears}-Year Course (1st–{ORDINAL(d.durationYears)} Year)</div>
                      </div>
                    </div>
                    {d.code && <Badge tone="brand">{d.code}</Badge>}
                  </div>

                  {d.description && (
                    <p className="text-xs text-[var(--muted)] mt-2.5 line-clamp-2">{d.description}</p>
                  )}

                  <div className="mt-3 flex items-center gap-1.5 text-xs">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                    <span className="text-[var(--muted)]">HOD:</span>
                    <span className="font-medium text-[var(--ink)] truncate">{d.hodName || "Unassigned"}</span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[var(--line)] grid grid-cols-4 gap-2 text-center text-[11px]">
                  <div>
                    <div className="font-semibold text-[var(--ink)] flex items-center justify-center gap-1"><GraduationCap className="w-3 h-3 text-[var(--muted)]" />{d.studentCount}</div>
                    <div className="text-[var(--muted)]">Students</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--ink)]">{d.batchCount}</div>
                    <div className="text-[var(--muted)]">Batches</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--ink)] flex items-center justify-center gap-1"><Layers className="w-3 h-3 text-[var(--muted)]" />{d.classCount}</div>
                    <div className="text-[var(--muted)]">Classes</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--ink)] flex items-center justify-center gap-1"><Users className="w-3 h-3 text-[var(--muted)]" />{d.teacherCount}</div>
                    <div className="text-[var(--muted)]">Teachers</div>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create department">
        <div className="space-y-3">
          {err && <ErrorNote>{err}</ErrorNote>}
          <Field label="Department name *">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Computer Science & Engineering" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. CSE" />
            </Field>
            <Field label="Course duration">
              <Select value={form.durationYears} onChange={(e) => setForm({ ...form, durationYears: e.target.value })}>
                <option value="1">1-Year Course</option>
                <option value="2">2-Year Course</option>
                <option value="3">3-Year Course</option>
                <option value="4">4-Year Course</option>
                <option value="5">5-Year Course</option>
                <option value="6">6-Year Course</option>
              </Select>
            </Field>
          </div>
          <Field label="Head of Department (HOD)">
            <Select value={form.hodId} onChange={(e) => setForm({ ...form, hodId: e.target.value })}>
              <option value="">Unassigned</option>
              {teachers.map((t) => (
                <option key={t.userId} value={t.userId}>{t.name || t.email}</option>
              ))}
            </Select>
          </Field>
          <Field label="Description">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional notes about this department" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={create} disabled={busy || !form.name.trim()}>
              {busy ? "Creating..." : "Create department"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
