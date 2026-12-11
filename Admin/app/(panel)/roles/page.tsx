"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, Trash2, Lock, ChevronDown, ShieldCheck, Users, Search, LayoutDashboard, Building2, GraduationCap,
  Layers, Palette, Mail, Plug, Check, Minus,
} from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Permission } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Input, Select, Field, Spinner, ErrorNote, Badge, Empty, btn } from "@/components/ui";

type Role = { _id: string; key: string; name: string; description: string; permissions: Permission[]; system: boolean; members: number };
type Member = { _id: string; email: string; userId: string | null; createdAt: string; roleId: { _id: string; name: string; key: string } };
type Owner = { _id: string; name: string; email: string; profilePicture?: string };

const ORDER: Record<string, number> = { owner: 0, admin: 1, hod: 2, faculty_advisor: 3, viewer: 4 };
const DEFAULT_DESC: Record<string, string> = {
  owner: "Full control of the institution, including roles and billing.",
  admin: "Runs day-to-day operations. Can't change roles.",
  hod: "Sees their department's classes, usage, batches, students, and teachers.",
  faculty_advisor: "Maintains the classes they advise: rosters, students, and usage.",
  viewer: "Read-only access to students, teachers and classes.",
};

// One row per module; view / manage columns (null = not applicable)
const MODULES: { label: string; desc: string; icon: typeof Users; view: Permission | null; manage: Permission | null }[] = [
  { label: "Dashboard", desc: "Institution overview and stats", icon: LayoutDashboard, view: "dashboard.view", manage: null },
  { label: "Departments", desc: "Departments, HODs, course duration and year-wise views", icon: Building2, view: "departments.view", manage: "departments.manage" },
  { label: "Students & batches", desc: "Student list, batches and batch membership", icon: GraduationCap, view: "students.view", manage: "students.manage" },
  { label: "Teachers", desc: "Invite and remove teachers", icon: Users, view: "teachers.view", manage: "teachers.manage" },
  { label: "Classes", desc: "Create classes, assign batches, teachers and advisor", icon: Layers, view: "batches.view", manage: "batches.manage" },
  { label: "Roles & access", desc: "Roles, permissions and admin users", icon: ShieldCheck, view: null, manage: "roles.manage" },
  { label: "White label", desc: "Name, logo, colours and domain", icon: Palette, view: null, manage: "branding.manage" },
  { label: "Email", desc: "Sender settings and templates", icon: Mail, view: null, manage: "email.manage" },
  { label: "Integrations", desc: "Data flow, signup rules and webhooks", icon: Plug, view: null, manage: "integrations.manage" },
];
const TOTAL = MODULES.reduce((n, m) => n + (m.view ? 1 : 0) + (m.manage ? 1 : 0), 0);

const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("");

type TRoleFull = Role & { scope?: string };
type Sel = { scope: "admin" | "teacher"; id: string };

export default function RolesPage() {
  const { me } = useAdmin();
  const roles = useGet<{ roles: Role[] }>("/api/admin/roles");
  const troles = useGet<{ roles: TRoleFull[] }>("/api/admin/roles?scope=teacher");
  const members = useGet<{ members: Member[]; owners: Owner[] }>("/api/admin/members");
  const [tab, setTab] = useState<"roles" | "users">("roles");
  const [sel, setSel] = useState<Sel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newScope, setNewScope] = useState<"admin" | "teacher">("admin");
  const [newName, setNewName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");

  const list = useMemo(
    () => [...(roles.data?.roles || [])].sort((a, b) => (ORDER[a.key] ?? 9) - (ORDER[b.key] ?? 9) || a.name.localeCompare(b.name)),
    [roles.data]
  );
  const tlist = useMemo(
    () => {
      const tOrder: Record<string, number> = { faculty_advisor_teacher: 0, teacher: 1 };
      return [...(troles.data?.roles || [])].sort((a, b) => (tOrder[a.key] ?? 9) - (tOrder[b.key] ?? 9) || a.name.localeCompare(b.name));
    },
    [troles.data]
  );

  if (roles.loading || members.loading || troles.loading) return <Spinner />;

  const current: Sel = sel && (sel.scope === "admin" ? list : tlist).some((r) => r._id === sel.id) ? sel : { scope: "admin", id: list[0]?._id || "" };
  const adminRole = current.scope === "admin" ? list.find((r) => r._id === current.id) : undefined;
  const teacherRole = current.scope === "teacher" ? tlist.find((r) => r._id === current.id) : undefined;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); await Promise.all([roles.reload(), members.reload(), troles.reload()]); return true; } catch (e) { setErr(errMsg(e)); return false; }
  };

  const createRole = async () => {
    const pool = newScope === "admin" ? list : tlist;
    const base = pool.find((r) => r._id === copyFrom);
    const ok = await run(async () => {
      const { data } = await api.post("/api/admin/roles", {
        name: newName.trim(), scope: newScope,
        permissions: base?.permissions || (newScope === "admin" ? ["dashboard.view"] : ["groups.manage"]),
      });
      setSel({ scope: newScope, id: data.role._id });
    });
    if (ok) { setNewOpen(false); setNewName(""); setCopyFrom(""); }
  };

  return (
    <>
      <PageHeader
        title="Roles & access"
        sub={`Control who can open the ${me.institution.name} admin panel, what they can do, and what institution teachers can do in the teacher app.`}
        action={tab === "roles" && <Button onClick={() => { setNewScope(current.scope); setCopyFrom(""); setNewOpen(true); }}><Plus className="size-4" /> New role</Button>}
      />

      <div className="flex gap-6 border-b border-line mb-6">
        {([["roles", "Roles", list.length + tlist.length], ["users", "Users", null]] as const).map(([k, label, n]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px pb-3 text-sm flex items-center gap-2 border-b-2 transition cursor-pointer ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>
            {label} {n !== null && <span className="text-xs bg-paper border border-line px-1.5 py-0.5 tabular-nums">{n}</span>}
          </button>
        ))}
      </div>

      <div className="mb-4"><ErrorNote>{err || roles.error || members.error || troles.error}</ErrorNote></div>

      {tab === "roles" && (
        <div className="space-y-5">
          <RoleSelect admin={list} teacher={tlist} owners={members.data?.owners.length || 0} value={current} onChange={setSel} />
          {adminRole && <AdminRoleDetail key={adminRole._id} role={adminRole} members={members.data?.members || []} owners={members.data?.owners || []} run={run} onDeleted={() => setSel(null)} />}
          {teacherRole && <TeacherRoleDetail key={teacherRole._id} role={teacherRole} run={run} onDeleted={() => setSel(null)} />}
        </div>
      )}
      {tab === "users" && <PeopleTab list={list} owners={members.data?.owners || []} members={members.data?.members || []} run={run} />}

      <Modal open={newOpen} title="Create role" onClose={() => setNewOpen(false)}>
        <div className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-stone mb-1.5">Role for</span>
            <div className="grid grid-cols-2 gap-2">
              {([["admin", "Admin panel", "People who open this admin panel"], ["teacher", "Teachers", "What institution teachers can do"]] as const).map(([k, l, d]) => (
                <button key={k} type="button" onClick={() => { setNewScope(k); setCopyFrom(""); }}
                  className={`text-left border rounded-lg px-3 py-2.5 transition cursor-pointer ${newScope === k ? "border-brand bg-brand/[0.05]" : "border-line hover:border-brand/40"}`}>
                  <span className={`block text-sm font-medium ${newScope === k ? "text-brand" : ""}`}>{l}</span>
                  <span className="block text-xs text-stone mt-0.5">{d}</span>
                </button>
              ))}
            </div>
          </div>
          <Field label="Role name"><Input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={newScope === "admin" ? "e.g. HOD, Exam Coordinator" : "e.g. Guest faculty"} /></Field>
          <Field label="Start from" hint="Copies permissions; you can adjust them after.">
            <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">Blank</option>
              {(newScope === "admin" ? list.filter((r) => r.key !== "owner") : tlist).map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={createRole} disabled={!newName.trim()}>Create role</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/* ─────────────── Role selector (dropdown) ─────────────── */

function RoleSelect({ admin, teacher, owners, value, onChange }: {
  admin: Role[]; teacher: TRoleFull[]; owners: number; value: Sel; onChange: (s: Sel) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const tTotal = TEACHER_PERMS.length;
  const info = (scope: "admin" | "teacher", r: Role) => ({
    people: scope === "admin" && r.key === "owner" ? owners : r.members,
    count: scope === "admin" ? (r.key === "owner" ? TOTAL : r.permissions.length) : r.permissions.length,
    total: scope === "admin" ? TOTAL : tTotal,
  });
  const cur = (value.scope === "admin" ? admin : teacher).find((r) => r._id === value.id);
  const curInfo = cur ? info(value.scope, cur) : null;
  const match = (r: Role) => !q || r.name.toLowerCase().includes(q.toLowerCase());

  const Option = ({ scope, r }: { scope: "admin" | "teacher"; r: Role }) => {
    const i = info(scope, r);
    const on = value.scope === scope && value.id === r._id;
    return (
      <button type="button" onClick={() => { onChange({ scope, id: r._id }); setOpen(false); setQ(""); }}
        className={`w-full text-left px-3 py-2.5 flex items-center gap-3 rounded-md transition cursor-pointer ${on ? "bg-brand/10" : "hover:bg-paper"}`}>
        <span className="flex-1 min-w-0">
          <span className={`flex items-center gap-1.5 text-sm font-medium ${on ? "text-brand" : ""}`}>
            {r.key === "owner" && <Lock className="size-3" />}{r.name}
            {(r.key === "teacher" && scope === "teacher") && <span className="text-[11px] text-stone font-normal">· default</span>}
          </span>
          <span className="block text-xs text-stone truncate">{r.description || DEFAULT_DESC[r.key] || "Custom role"}</span>
        </span>
        <span className="text-[11px] text-stone font-label tabular-nums whitespace-nowrap flex items-center gap-1"><Users className="size-3" />{i.people}</span>
        <span className="text-[11px] text-stone font-label tabular-nums w-10 text-right">{i.count}/{i.total}</span>
        {on ? <Check className="size-4 text-brand" /> : <span className="size-4" />}
      </button>
    );
  };

  return (
    <div ref={ref} className="relative max-w-xl">
      <span className="block text-xs font-medium text-stone mb-1.5">Role</span>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className={`w-full card px-4 py-3 flex items-center gap-3 text-left cursor-pointer transition ${open ? "!border-brand" : "hover:!border-brand/40"}`}>
        <span className="size-9 rounded-lg bg-brand/10 text-brand grid place-items-center shrink-0">
          {value.scope === "admin" ? <ShieldCheck className="size-4" /> : <GraduationCap className="size-4" />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2">
            <span className="font-label font-semibold truncate">{cur?.name || "Select a role"}</span>
            <Badge>{value.scope === "admin" ? "Admin panel" : "Teacher"}</Badge>
          </span>
          {curInfo && <span className="block text-xs text-stone mt-0.5">{curInfo.people} {curInfo.people === 1 ? "person" : "people"} · {curInfo.count} of {curInfo.total} permissions</span>}
        </span>
        <ChevronDown className={`size-4 text-stone transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-2 w-full card popover-solid shadow-xl p-2">
          <div className="relative mb-2">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search roles" className="pl-9 py-2" />
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            <p className="px-3 pt-1 pb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">Admin panel roles</p>
            {admin.filter(match).map((r) => <Option key={r._id} scope="admin" r={r} />)}
            <p className="px-3 pt-3 pb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone border-t border-line mt-2">Teacher roles</p>
            {teacher.filter(match).map((r) => <Option key={r._id} scope="teacher" r={r} />)}
            {!admin.filter(match).length && !teacher.filter(match).length && <p className="px-3 py-4 text-sm text-stone text-center">No roles match.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────── Admin role detail ─────────────── */

function AdminRoleDetail({ role, members, owners, run, onDeleted }: {
  role: Role; members: Member[]; owners: Owner[]; run: (fn: () => Promise<unknown>) => Promise<boolean>; onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<Permission[]>(role.permissions);
  const [desc, setDesc] = useState(role.description || "");
  const [saving, setSaving] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [assignEmail, setAssignEmail] = useState("");
  const [assigning, setAssigning] = useState(false);

  useEffect(() => { setDraft(role.permissions); setDesc(role.description || ""); }, [role.permissions, role.description]);

  const locked = role.key === "owner";
  const perms = locked ? MODULES.flatMap((m) => [m.view, m.manage]).filter(Boolean) as Permission[] : draft;
  const dirty = !locked && (desc !== (role.description || "") || [...draft].sort().join() !== [...role.permissions].sort().join());
  const inRole = members.filter((m) => m.roleId?._id === role._id);
  const others = members.filter((m) => m.roleId?._id !== role._id);

  const toggle = (m: typeof MODULES[number], col: "view" | "manage") => {
    if (locked) return;
    const p = m[col]!;
    const on = draft.includes(p);
    let next = on ? draft.filter((x) => x !== p) : [...draft, p];
    if (!on && col === "manage" && m.view && !next.includes(m.view)) next.push(m.view);
    if (on && col === "view" && m.manage) next = next.filter((x) => x !== m.manage);
    setDraft(next);
  };
  const save = async () => { setSaving(true); await run(() => api.patch(`/api/admin/roles/${role._id}`, { permissions: draft, description: desc })); setSaving(false); };
  const assign = async () => {
    setAssigning(true);
    const ok = await run(async () => {
      await Promise.all([...pick].map((id) => api.patch(`/api/admin/members/${id}`, { roleId: role._id })));
      if (assignEmail.trim()) await api.post("/api/admin/members", { email: assignEmail.trim(), roleId: role._id });
    });
    setAssigning(false);
    if (ok) { setAssignOpen(false); setPick(new Set()); setAssignEmail(""); }
  };

  const Cell = ({ m, col }: { m: typeof MODULES[number]; col: "view" | "manage" }) => {
    const p = m[col];
    if (!p) return <Minus className="size-4 text-line mx-auto" />;
    const on = perms.includes(p);
    return (
      <button type="button" onClick={() => toggle(m, col)} disabled={locked} aria-pressed={on}
        className={`size-5 mx-auto grid place-items-center border transition ${on ? "bg-brand border-brand text-white" : "border-line bg-paper-2 hover:border-brand"} ${locked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}>
        {on && <Check className="size-3.5" strokeWidth={3} />}
      </button>
    );
  };

  return (
    <>
      <Card>
        <div className="px-6 py-5 border-b border-line flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="font-label text-lg font-bold">{role.name}</h2>
              <Badge>{role.system ? "Built-in" : "Custom"}</Badge>
            </div>
            {locked ? (
              <p className="text-sm text-stone mt-1 flex items-center gap-1.5"><Lock className="size-3.5" /> Owners always have every permission. This role can&apos;t be edited or assigned.</p>
            ) : (
              <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={DEFAULT_DESC[role.key] || "Describe what this role is for"}
                className="mt-1 w-full max-w-xl bg-transparent text-sm text-stone outline-none border-b border-transparent focus:border-line placeholder:text-stone/70" />
            )}
            <PermBar on={perms.length} total={TOTAL} />
          </div>
          <div className="flex items-center gap-2">
            {!locked && <Button onClick={() => { setPick(new Set()); setAssignEmail(""); setAssignOpen(true); }}><Users className="size-4" /> Assign users</Button>}
            {!role.system && (
              <Button variant="danger" onClick={async () => { if (confirm(`Delete role "${role.name}"?`) && await run(() => api.delete(`/api/admin/roles/${role._id}`))) onDeleted(); }}>
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60">
              <th className="text-left font-medium px-6 py-3">Module</th>
              <th className="font-medium px-4 py-3 w-24">View</th>
              <th className="font-medium px-4 py-3 w-24">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {MODULES.map((m) => (
              <tr key={m.label} className="hover:bg-paper/50">
                <td className="px-6 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="size-8 grid place-items-center border border-line text-stone"><m.icon className="size-4" /></span>
                    <div><p className="font-medium">{m.label}</p><p className="text-xs text-stone">{m.desc}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3.5 text-center"><Cell m={m} col="view" /></td>
                <td className="px-4 py-3.5 text-center"><Cell m={m} col="manage" /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {dirty && <SaveBar onDiscard={() => { setDraft(role.permissions); setDesc(role.description || ""); }} onSave={save} saving={saving} />}
      </Card>

      <Card>
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <h3 className="font-label font-semibold">People with this role <span className="text-stone font-normal">({locked ? owners.length : inRole.length})</span></h3>
          {!locked && <button onClick={() => setAssignOpen(true)} className="text-sm text-brand hover:underline flex items-center gap-1 cursor-pointer"><Plus className="size-3.5" /> Assign</button>}
        </div>
        {(locked ? owners.length : inRole.length) === 0 ? (
          <Empty>No one has this role yet. Click <b>Assign users</b> to give it to someone.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {locked
              ? owners.map((o) => (
                <li key={o._id} className="flex items-center gap-3 px-6 py-3 text-sm">
                  <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center">{initials(o.name || o.email)}</span>
                  <span><span className="font-medium">{o.name}</span> <span className="text-stone">{o.email}</span></span>
                </li>
              ))
              : inRole.map((m) => (
                <li key={m._id} className="flex items-center justify-between gap-3 px-6 py-3 text-sm">
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center shrink-0">{initials(m.email)}</span>
                    <span className="truncate">{m.email}</span>
                    {!m.userId && <Badge tone="warn">Not signed in yet</Badge>}
                  </span>
                  <button onClick={() => confirm(`Remove ${m.email} from the admin panel?`) && run(() => api.delete(`/api/admin/members/${m._id}`))}
                    className="text-stone hover:text-red-700" aria-label="Remove"><Trash2 className="size-4" /></button>
                </li>
              ))}
          </ul>
        )}
      </Card>

      <Modal open={assignOpen} title={`Assign “${role.name}”`} onClose={() => setAssignOpen(false)}>
        <div className="space-y-5">
          <div>
            <p className="text-xs font-medium text-stone mb-2">Existing admin users</p>
            {!others.length ? <p className="text-sm text-stone">Everyone already has this role, or there are no other admin users yet.</p> : (
              <div className="border border-line max-h-56 overflow-auto divide-y divide-line">
                {others.map((m) => (
                  <label key={m._id} className="flex items-center gap-3 px-3 py-2.5 text-sm cursor-pointer hover:bg-paper/50">
                    <input type="checkbox" checked={pick.has(m._id)} className="accent-[var(--color-brand)]"
                      onChange={() => setPick((p) => { const n = new Set(p); if (n.has(m._id)) n.delete(m._id); else n.add(m._id); return n; })} />
                    <span className="flex-1 truncate">{m.email}</span>
                    <span className="text-xs text-stone">now: {m.roleId?.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <Field label="Or add someone new" hint="They'll sign in to the admin panel with this Google account.">
            <Input value={assignEmail} onChange={(e) => setAssignEmail(e.target.value)} placeholder="hod@college.edu" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button onClick={assign} loading={assigning} disabled={!pick.size && !assignEmail.trim()}>Assign</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function PermBar({ on, total }: { on: number; total: number }) {
  return (
    <div className="mt-4 max-w-xl">
      <div className="flex justify-between text-xs mb-1.5"><span className="text-stone">Permissions</span><span className="font-label tabular-nums">{on} of {total}</span></div>
      <div className="h-1.5 rounded-full bg-line overflow-hidden"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(on / total) * 100}%` }} /></div>
    </div>
  );
}

function SaveBar({ onDiscard, onSave, saving }: { onDiscard: () => void; onSave: () => void; saving: boolean }) {
  return (
    <div className="sticky bottom-0 flex items-center justify-between gap-3 px-6 py-3 border-t border-line bg-paper-2">
      <span className="text-sm text-stone">You have unsaved changes</span>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onDiscard}>Discard</Button>
        <Button onClick={onSave} loading={saving}>Save changes</Button>
      </div>
    </div>
  );
}

/* ─────────────── Teacher role detail ─────────────── */

function TeacherRoleDetail({ role, run, onDeleted }: { role: TRoleFull; run: (fn: () => Promise<unknown>) => Promise<boolean>; onDeleted: () => void }) {
  const [draft, setDraft] = useState<string[]>(role.permissions);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(role.permissions); }, [role.permissions]);
  const dirty = [...draft].sort().join() !== [...role.permissions].sort().join();
  const save = async () => { setSaving(true); await run(() => api.patch(`/api/admin/roles/${role._id}`, { permissions: draft })); setSaving(false); };

  return (
    <Card>
      <div className="px-6 py-5 border-b border-line flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-label text-lg font-bold">{role.name}</h2>
            <Badge>{role.system ? "Built-in" : "Custom"}</Badge>
            {role.key === "teacher" && <Badge tone="brand">Default for new teachers</Badge>}
          </div>
          <p className="text-sm text-stone mt-1">{role.description || "Custom teacher role"} Applies to teachers working under your institution, inside the teacher app.</p>
          <PermBar on={draft.length} total={TEACHER_PERMS.length} />
        </div>
        <div className="flex items-center gap-2">
          <a href="/teachers" className={btn.ghost}><Users className="size-4" /> Assign on Teachers</a>
          {!role.system && (
            <Button variant="danger" onClick={async () => { if (confirm(`Delete "${role.name}"? Its teachers move to the default Teacher role.`) && await run(() => api.delete(`/api/admin/roles/${role._id}`))) onDeleted(); }}>
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>
      <ul className="divide-y divide-line">
        {TEACHER_PERMS.map(({ p, label, desc }) => {
          const on = draft.includes(p);
          return (
            <li key={p}>
              <label className="flex items-center justify-between gap-4 px-6 py-4 cursor-pointer hover:bg-paper/50">
                <span><span className="text-sm font-medium block">{label}</span><span className="text-xs text-stone">{desc}</span></span>
                <button type="button" role="switch" aria-checked={on} onClick={() => setDraft(on ? draft.filter((x) => x !== p) : [...draft, p])}
                  className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition cursor-pointer ${on ? "bg-brand" : "bg-line"}`}>
                  <span className={`block size-4 rounded-full bg-white transition ${on ? "translate-x-4" : ""}`} />
                </button>
              </label>
            </li>
          );
        })}
      </ul>
      {dirty && <SaveBar onDiscard={() => setDraft(role.permissions)} onSave={save} saving={saving} />}
    </Card>
  );
}

const TEACHER_PERMS: { p: string; label: string; desc: string }[] = [
  { p: "classrooms.create", label: "Create classrooms", desc: "Start new classrooms in the teacher app." },
  { p: "classrooms.delete", label: "Delete classrooms", desc: "Permanently delete their classrooms." },
  { p: "groups.manage", label: "Manage batches", desc: "Create, edit and delete their own student batches." },
  { p: "classrooms.direct", label: "Add students directly to classrooms", desc: "Off = students join classrooms only through linked batches." },
  { p: "students.external", label: "Add students outside the institution list", desc: "Off = only students already in your Students list can be used." },
];

/* ─────────────── Users: everyone with access and what they can do ─────────────── */

type TeacherRow = { userId: string; name: string; email: string; roleId?: string | null; joinedAt: string };
type TRole = { _id: string; key: string; name: string; permissions: string[] };
type Row = {
  id: string; kind: "owner" | "admin" | "teacher"; name: string; email: string; pic?: string;
  roleId: string; roleName: string; perms: string[]; active: boolean; since: string | null;
};

const ADMIN_PERM_LABEL: Record<string, string> = {
  "dashboard.view": "Dashboard", "students.view": "View students", "students.manage": "Manage students",
  "teachers.view": "View teachers", "teachers.manage": "Manage teachers", "teachers.invite": "Invite teachers & join code",
  "departments.view": "View departments", "departments.manage": "Manage departments", "chat.use": "Staff chat", // Suggested by Claude "batches.view": "View classes",
  "batches.manage": "Manage classes", "roles.manage": "Roles & access", "branding.manage": "White label",
  "email.manage": "Email", "integrations.manage": "Integrations",
};
const TEACHER_PERM_LABEL: Record<string, string> = {
  "classrooms.create": "Create classrooms", "classrooms.delete": "Delete classrooms", "groups.manage": "Manage batches",
  "classrooms.direct": "Add students directly", "students.external": "Outside students",
};

function PeopleTab({ list, owners, members, run }: {
  list: Role[]; owners: Owner[]; members: Member[]; run: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
  const teachers = useGet<{ teachers: TeacherRow[] }>("/api/admin/teachers");
  const troles = useGet<{ roles: TRole[] }>("/api/admin/roles?scope=teacher");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "owner" | "admin" | "teacher">("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const assignable = list.filter((r) => r.key !== "owner");
  const ownerRole = list.find((r) => r.key === "owner");
  const defaultT = troles.data?.roles.find((r) => r.key === "teacher");

  const rows: Row[] = useMemo(() => [
    ...owners.map((o) => ({ id: o._id, kind: "owner" as const, name: o.name, email: o.email, pic: o.profilePicture, roleId: ownerRole?._id || "", roleName: "Owner", perms: ownerRole?.permissions || [], active: true, since: null })),
    ...members.map((m) => {
      const r = list.find((x) => x._id === m.roleId?._id);
      return { id: m._id, kind: "admin" as const, name: "", email: m.email, roleId: m.roleId?._id || "", roleName: r?.name || m.roleId?.name || "—", perms: r?.permissions || [], active: !!m.userId, since: m.createdAt };
    }),
    ...(teachers.data?.teachers || []).map((t) => {
      const r = troles.data?.roles.find((x) => x._id === t.roleId) || defaultT;
      return { id: t.userId, kind: "teacher" as const, name: t.name, email: t.email, roleId: r?._id || "", roleName: r?.name || "Teacher", perms: r?.permissions || [], active: true, since: t.joinedAt };
    }),
  ], [owners, members, list, ownerRole, teachers.data, troles.data, defaultT]);

  const roleOptions = useMemo(() => {
    const out: { id: string; name: string }[] = [];
    for (const r of list) out.push({ id: r._id, name: r.name });
    for (const r of troles.data?.roles || []) out.push({ id: r._id, name: `${r.name} (Teacher)` });
    return out;
  }, [list, troles.data]);

  const shown = rows.filter((r) =>
    (kind === "all" || r.kind === kind) &&
    (roleFilter === "all" || r.roleId === roleFilter) &&
    (!q || r.email.includes(q.toLowerCase()) || r.name.toLowerCase().includes(q.toLowerCase()))
  );
  const count = (k: Row["kind"]) => rows.filter((r) => r.kind === k).length;

  const changeRole = (r: Row, id: string) => run(async () => {
    if (r.kind === "admin") await api.patch(`/api/admin/members/${r.id}`, { roleId: id });
    if (r.kind === "teacher") { await api.patch(`/api/admin/teachers/${r.id}/role`, { roleId: id === defaultT?._id ? null : id }); await teachers.reload(); }
  });
  const add = async () => {
    if (await run(() => api.post("/api/admin/members", { email, roleId }))) { setEmail(""); setAddOpen(false); }
  };

  const KIND: Record<Row["kind"], { label: string; tone: "brand" | "neutral" | "warn" }> = {
    owner: { label: "Owner", tone: "brand" }, admin: { label: "Admin panel", tone: "neutral" }, teacher: { label: "Teacher", tone: "neutral" },
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className="pl-9" />
        </div>
        <div className="flex border border-line text-sm">
          {([["all", `Everyone (${rows.length})`], ["owner", `Owners (${count("owner")})`], ["admin", `Admin panel (${count("admin")})`], ["teacher", `Teachers (${count("teacher")})`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setKind(k)} className={`px-3 py-2 cursor-pointer ${kind === k ? "bg-brand/10 text-brand" : "text-stone hover:text-char"}`}>{l}</button>
          ))}
        </div>
        <div className="w-48 shrink-0">
          <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="py-1.5" title="Filter by role">
            <option value="all">All roles</option>
            {roleOptions.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </Select>
        </div>
        <Button className="ml-auto" onClick={() => { setRoleId(assignable.find((r) => r.key === "admin")?._id || assignable[0]?._id || ""); setAddOpen(true); }}>
          <Plus className="size-4" /> Add admin user
        </Button>
      </div>

      <Card>
        {teachers.loading ? <Spinner /> : !shown.length ? <Empty>No one matches.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="font-label text-[11px] text-stone uppercase tracking-[0.12em] border-b border-line bg-paper/60 text-left">
                  <th className="px-5 py-3 font-medium">Person</th>
                  <th className="px-5 py-3 font-medium w-32">Type</th>
                  <th className="px-5 py-3 font-medium w-52">Role</th>
                  <th className="px-5 py-3 font-medium">What they can do</th>
                  <th className="px-5 py-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => {
                  const labels = r.kind === "teacher" ? TEACHER_PERM_LABEL : ADMIN_PERM_LABEL;
                  const total = Object.keys(labels).length;
                  const expanded = open === r.kind + r.id;
                  return (
                    <tr key={r.kind + r.id} className="align-top hover:bg-paper/50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {r.pic
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={r.pic} alt="" className="size-8 rounded-full" />
                            : <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center shrink-0">{initials(r.name || r.email)}</span>}
                          <div className="min-w-0">
                            <p className="font-medium truncate">{r.name || r.email.split("@")[0]}</p>
                            <p className="text-xs text-stone truncate">{r.email}</p>
                            {!r.active && <p className="text-[11px] text-amber-700 mt-0.5">Not signed in yet</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3"><Badge tone={KIND[r.kind].tone}>{KIND[r.kind].label}</Badge></td>
                      <td className="px-5 py-3">
                        {r.kind === "owner" ? <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5 text-stone" /> Owner</span> : (
                          <Select value={r.roleId} onChange={(e) => changeRole(r, e.target.value)} className="py-1.5">
                            {(r.kind === "admin" ? assignable : troles.data?.roles || []).map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                          </Select>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <button onClick={() => setOpen(expanded ? null : r.kind + r.id)} className="w-full text-left cursor-pointer group">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 flex gap-0.5 h-1.5 max-w-[220px]">
                              {Object.keys(labels).map((p) => <span key={p} className={`flex-1 rounded-full ${r.perms.includes(p) ? "bg-brand" : "bg-line"}`} />)}
                            </div>
                            <span className="font-label text-[11px] text-stone tabular-nums">{r.perms.filter((p) => labels[p]).length}/{total}</span>
                            <span className="text-[11px] text-brand group-hover:underline">{expanded ? "Hide" : "Details"}</span>
                          </div>
                        </button>
                        {expanded && (
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {Object.entries(labels).map(([p, l]) => {
                              const on = r.perms.includes(p);
                              return (
                                <span key={p} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] border ${on ? "border-brand/30 bg-brand/[0.06] text-char" : "border-line text-stone line-through"}`}>
                                  {on ? <Check className="size-3 text-brand" /> : <Minus className="size-3" />}{l}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {r.kind === "admin" && (
                          <button onClick={() => confirm(`Remove ${r.email} from the admin panel?`) && run(() => api.delete(`/api/admin/members/${r.id}`))}
                            className="text-stone hover:text-red-700" aria-label="Remove"><Trash2 className="size-4" /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-stone mt-3">Admin-panel users sign in here with Google. Teachers use the teacher app; their role limits what they can do there. Remove teachers from the Teachers page.</p>

      <Modal open={addOpen} title="Add admin user" onClose={() => setAddOpen(false)}>
        <div className="space-y-4">
          <Field label="Google account email"><Input autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hod@college.edu" /></Field>
          <Field label="Role">
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {assignable.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={add} disabled={!email.trim() || !roleId}>Add user</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

