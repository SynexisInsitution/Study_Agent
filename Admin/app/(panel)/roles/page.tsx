"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Plus, Trash2, Lock, ShieldCheck, Users, Search, LayoutDashboard, MessageSquare, GraduationCap,
  Layers, Palette, Mail, Plug, Check, Minus,
} from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Permission } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Input, Select, Field, Spinner, ErrorNote, Badge, Empty } from "@/components/ui";

type Role = { _id: string; key: string; name: string; description: string; permissions: Permission[]; system: boolean; members: number };
type Member = { _id: string; email: string; userId: string | null; createdAt: string; roleId: { _id: string; name: string; key: string } };
type Owner = { _id: string; name: string; email: string; profilePicture?: string };

const ORDER: Record<string, number> = { owner: 0, admin: 1, faculty_advisor: 2, viewer: 3 };
const DEFAULT_DESC: Record<string, string> = {
  owner: "Full control of the institution, including roles and billing.",
  admin: "Runs day-to-day operations. Can't change roles.",
  faculty_advisor: "Maintains the batches they advise: rosters, students and batch chat.",
  viewer: "Read-only access to students, teachers and batches.",
};

// One row per module; view / manage columns (null = not applicable)
const MODULES: { label: string; desc: string; icon: typeof Users; view: Permission | null; manage: Permission | null }[] = [
  { label: "Dashboard", desc: "Institution overview and stats", icon: LayoutDashboard, view: "dashboard.view", manage: null },
  { label: "Students & groups", desc: "Student list, groups and group membership", icon: GraduationCap, view: "students.view", manage: "students.manage" },
  { label: "Teachers", desc: "Invite and remove teachers", icon: Users, view: "teachers.view", manage: "teachers.manage" },
  { label: "Batches", desc: "Create batches, assign groups, teachers and advisor", icon: Layers, view: "batches.view", manage: "batches.manage" },
  { label: "Chat", desc: "Staff and batch channels", icon: MessageSquare, view: "chat.use", manage: null },
  { label: "Roles & access", desc: "Roles, permissions and admin users", icon: ShieldCheck, view: null, manage: "roles.manage" },
  { label: "White label", desc: "Name, logo, colours and domain", icon: Palette, view: null, manage: "branding.manage" },
  { label: "Email", desc: "Sender settings and templates", icon: Mail, view: null, manage: "email.manage" },
  { label: "Integrations", desc: "Data flow, signup rules and webhooks", icon: Plug, view: null, manage: "integrations.manage" },
];
const TOTAL = MODULES.reduce((n, m) => n + (m.view ? 1 : 0) + (m.manage ? 1 : 0), 0);

const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("");

export default function RolesPage() {
  const { me } = useAdmin();
  const roles = useGet<{ roles: Role[] }>("/api/admin/roles");
  const members = useGet<{ members: Member[]; owners: Owner[] }>("/api/admin/members");
  const [tab, setTab] = useState<"roles" | "users" | "teachers">("roles");
  const [err, setErr] = useState<string | null>(null);

  const list = useMemo(
    () => [...(roles.data?.roles || [])].sort((a, b) => (ORDER[a.key] ?? 9) - (ORDER[b.key] ?? 9) || a.name.localeCompare(b.name)),
    [roles.data]
  );

  if (roles.loading || members.loading) return <Spinner />;
  const userCount = (members.data?.owners.length || 0) + (members.data?.members.length || 0);

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); await Promise.all([roles.reload(), members.reload()]); return true; } catch (e) { setErr(errMsg(e)); return false; }
  };

  return (
    <>
      <PageHeader title="Roles & access" sub={`Control who can open the ${me.institution.name} admin panel and what they can do.`} />

      <div className="flex gap-6 border-b border-line mb-6">
        {([["roles", "Admin roles", list.length], ["users", "Admin users", userCount], ["teachers", "Teacher roles", null]] as const).map(([k, label, n]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px pb-3 text-sm flex items-center gap-2 border-b-2 transition ${tab === k ? "border-brand text-char font-medium" : "border-transparent text-stone hover:text-char"}`}>
            {label} {n !== null && <span className="text-xs bg-paper border border-line px-1.5 py-0.5 tabular-nums">{n}</span>}
          </button>
        ))}
      </div>

      <div className="mb-4"><ErrorNote>{err || roles.error || members.error}</ErrorNote></div>

      {tab === "roles" && <RolesTab list={list} run={run} />}
      {tab === "users" && <UsersTab list={list} owners={members.data?.owners || []} members={members.data?.members || []} run={run} />}
      {tab === "teachers" && <TeacherRolesTab />}
    </>
  );
}

/* ─────────────── Roles & permissions ─────────────── */

function RolesTab({ list, run }: { list: Role[]; run: (fn: () => Promise<unknown>) => Promise<boolean> }) {
  const [selectedId, setSelectedId] = useState(list[1]?._id || list[0]?._id);
  const role = list.find((r) => r._id === selectedId) || list[0];
  const [draft, setDraft] = useState<Permission[]>(role?.permissions || []);
  const [desc, setDesc] = useState(role?.description || "");
  const [saving, setSaving] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");

  useEffect(() => { setDraft(role?.permissions || []); setDesc(role?.description || ""); }, [role?._id, role?.permissions, role?.description]);

  if (!role) return null;
  const locked = role.key === "owner";
  const perms = locked ? MODULES.flatMap((m) => [m.view, m.manage]).filter(Boolean) as Permission[] : draft;
  const dirty = !locked && (desc !== (role.description || "") || [...draft].sort().join() !== [...role.permissions].sort().join());

  // Manage implies view; removing view removes manage
  const toggle = (m: typeof MODULES[number], col: "view" | "manage") => {
    if (locked) return;
    const p = m[col]!;
    const on = draft.includes(p);
    let next = on ? draft.filter((x) => x !== p) : [...draft, p];
    if (!on && col === "manage" && m.view && !next.includes(m.view)) next.push(m.view);
    if (on && col === "view" && m.manage) next = next.filter((x) => x !== m.manage);
    setDraft(next);
  };

  const save = async () => {
    setSaving(true);
    await run(() => api.patch(`/api/admin/roles/${role._id}`, { permissions: draft, description: desc }));
    setSaving(false);
  };

  const createRole = async () => {
    const base = list.find((r) => r._id === copyFrom);
    const ok = await run(async () => {
      const { data } = await api.post("/api/admin/roles", { name: newName.trim(), permissions: base?.permissions || ["dashboard.view"] });
      setSelectedId(data.role._id);
    });
    if (ok) { setNewOpen(false); setNewName(""); setCopyFrom(""); }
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
    <div className="grid lg:grid-cols-[280px_1fr] gap-6">
      {/* Role list */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-stone uppercase tracking-wide">Roles</p>
          <button onClick={() => setNewOpen(true)} className="text-xs text-brand flex items-center gap-1 hover:underline"><Plus className="size-3.5" /> New role</button>
        </div>
        <Card className="divide-y divide-line">
          {list.map((r) => {
            const active = r._id === role._id;
            const count = r.key === "owner" ? TOTAL : r.permissions.length;
            return (
              <button key={r._id} onClick={() => setSelectedId(r._id)}
                className={`w-full text-left px-4 py-3 border-l-2 transition ${active ? "border-brand bg-brand/5" : "border-transparent hover:bg-paper"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-medium flex items-center gap-1.5 ${active ? "text-brand" : ""}`}>
                    {r.key === "owner" && <Lock className="size-3" />}{r.name}
                  </span>
                  <span className="text-xs text-stone flex items-center gap-1"><Users className="size-3" />{r.members}</span>
                </div>
                <p className="text-xs text-stone mt-0.5 line-clamp-1">{r.description || DEFAULT_DESC[r.key] || "Custom role"}</p>
                <div className="mt-2 h-1 bg-line overflow-hidden"><div className="h-full bg-brand/70" style={{ width: `${(count / TOTAL) * 100}%` }} /></div>
              </button>
            );
          })}
        </Card>
      </div>

      {/* Permission matrix */}
      <Card>
        <div className="px-6 py-5 border-b border-line flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{role.name}</h2>
              <Badge>{role.system ? "Built-in" : "Custom"}</Badge>
            </div>
            {locked ? (
              <p className="text-sm text-stone mt-1 flex items-center gap-1.5"><Lock className="size-3.5" /> Owners always have every permission. This role can't be edited.</p>
            ) : (
              <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={DEFAULT_DESC[role.key] || "Describe what this role is for"}
                className="mt-1 w-full max-w-xl bg-transparent text-sm text-stone outline-none border-b border-transparent focus:border-line placeholder:text-stone/70" />
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-stone tabular-nums">{perms.length} / {TOTAL} permissions</span>
            {!role.system && (
              <Button variant="danger" onClick={() => confirm(`Delete role "${role.name}"?`) && run(() => api.delete(`/api/admin/roles/${role._id}`))}>
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-stone uppercase tracking-wide border-b border-line bg-paper/60">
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
                    <div>
                      <p className="font-medium">{m.label}</p>
                      <p className="text-xs text-stone">{m.desc}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3.5 text-center"><Cell m={m} col="view" /></td>
                <td className="px-4 py-3.5 text-center"><Cell m={m} col="manage" /></td>
              </tr>
            ))}
          </tbody>
        </table>

        {dirty && (
          <div className="sticky bottom-0 flex items-center justify-between gap-3 px-6 py-3 border-t border-line bg-paper-2">
            <span className="text-sm text-stone">You have unsaved changes</span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => { setDraft(role.permissions); setDesc(role.description || ""); }}>Discard</Button>
              <Button onClick={save} loading={saving}>Save changes</Button>
            </div>
          </div>
        )}
      </Card>

      <Modal open={newOpen} title="Create role" onClose={() => setNewOpen(false)}>
        <div className="space-y-4">
          <Field label="Role name"><Input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. HOD, Exam Coordinator" /></Field>
          <Field label="Start from" hint="Copies permissions; you can adjust them after.">
            <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">Blank (dashboard only)</option>
              {list.filter((r) => r.key !== "owner").map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={createRole} disabled={!newName.trim()}>Create role</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/* ─────────────── Admin users ─────────────── */

function UsersTab({ list, owners, members, run }: {
  list: Role[]; owners: Owner[]; members: Member[]; run: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const assignable = list.filter((r) => r.key !== "owner");

  const rows = [
    ...owners.map((o) => ({ id: o._id, name: o.name, email: o.email, pic: o.profilePicture, role: "Owner", owner: true, active: true, added: null as string | null, roleId: "" })),
    ...members.map((m) => ({ id: m._id, name: "", email: m.email, pic: undefined, role: m.roleId?.name || "—", owner: false, active: !!m.userId, added: m.createdAt, roleId: m.roleId?._id })),
  ].filter((r) => !q || r.email.includes(q.toLowerCase()) || r.name.toLowerCase().includes(q.toLowerCase()));

  const add = async () => {
    if (await run(() => api.post("/api/admin/members", { email, roleId }))) { setEmail(""); setOpen(false); }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users" className="pl-9" />
        </div>
        <Button onClick={() => { setRoleId(assignable.find((r) => r.key === "admin")?._id || assignable[0]?._id || ""); setOpen(true); }}>
          <Plus className="size-4" /> Add user
        </Button>
      </div>

      <Card>
        {!rows.length ? <Empty>No users match.</Empty> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-stone uppercase tracking-wide border-b border-line bg-paper/60">
                <th className="text-left font-medium px-5 py-3">User</th>
                <th className="text-left font-medium px-5 py-3 w-56">Role</th>
                <th className="text-left font-medium px-5 py-3 w-36">Status</th>
                <th className="text-left font-medium px-5 py-3 w-32">Added</th>
                <th className="px-5 py-3 w-14" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-paper/50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {r.pic
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={r.pic} alt="" className="size-8 rounded-full" />
                        : <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center">{initials(r.name || r.email)}</span>}
                      <div className="min-w-0">
                        <p className="font-medium truncate">{r.name || r.email.split("@")[0]}</p>
                        <p className="text-xs text-stone truncate">{r.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {r.owner ? (
                      <span className="inline-flex items-center gap-1.5 text-sm"><Lock className="size-3.5 text-stone" /> Owner</span>
                    ) : (
                      <Select value={r.roleId} onChange={(e) => run(() => api.patch(`/api/admin/members/${r.id}`, { roleId: e.target.value }))} className="py-1.5">
                        {assignable.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                      </Select>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className={`size-1.5 rounded-full ${r.active ? "bg-green-600" : "bg-amber-500"}`} />
                      {r.active ? "Active" : "Invited"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-stone">{r.added ? new Date(r.added).toLocaleDateString() : "—"}</td>
                  <td className="px-5 py-3 text-right">
                    {!r.owner && (
                      <button onClick={() => confirm(`Remove ${r.email} from the admin panel?`) && run(() => api.delete(`/api/admin/members/${r.id}`))}
                        className="text-stone hover:text-red-700" aria-label="Remove"><Trash2 className="size-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-stone mt-3">Users sign in to this panel with Google using the email listed here.</p>

      <Modal open={open} title="Add admin user" onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <Field label="Google account email"><Input autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hod@college.edu" /></Field>
          <Field label="Role">
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {assignable.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
            </Select>
          </Field>
          <p className="text-xs text-stone">{assignable.find((r) => r._id === roleId)?.description || DEFAULT_DESC[assignable.find((r) => r._id === roleId)?.key || ""] || ""}</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={add} disabled={!email.trim() || !roleId}>Add user</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/* ─────────────── Teacher roles (what institution teachers can do in the teacher app) ─────────────── */

const TEACHER_PERMS: { p: string; label: string; desc: string }[] = [
  { p: "classrooms.create", label: "Create classrooms", desc: "Start new classrooms in the teacher app." },
  { p: "classrooms.delete", label: "Delete classrooms", desc: "Permanently delete their classrooms." },
  { p: "groups.manage", label: "Manage groups", desc: "Create, edit and delete their own student groups." },
  { p: "classrooms.direct", label: "Add students directly to classrooms", desc: "Off = students join classrooms only through linked groups." },
  { p: "students.external", label: "Add students outside the institution list", desc: "Off = only students already in your Students list can be used." },
];

function TeacherRolesTab() {
  const { data, loading, error, reload, setData } = useGet<{ roles: Role[] }>("/api/admin/roles?scope=teacher");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = data?.roles || [];
  const role = list.find((r) => r._id === selectedId) || list[0];

  useEffect(() => { setDraft(role?.permissions || []); }, [role?._id, role?.permissions]);
  if (loading) return <Spinner />;
  if (!role) return <ErrorNote>{error}</ErrorNote>;
  const dirty = [...draft].sort().join() !== [...role.permissions].sort().join();

  const save = async () => {
    setSaving(true); setErr(null);
    try {
      await api.patch(`/api/admin/roles/${role._id}`, { permissions: draft });
      setData({ roles: list.map((r) => (r._id === role._id ? { ...r, permissions: draft as Permission[] } : r)) });
    } catch (e) { setErr(errMsg(e)); } finally { setSaving(false); }
  };
  const create = async () => {
    const name = prompt("Teacher role name (e.g. Guest faculty)");
    if (!name?.trim()) return;
    try { const { data } = await api.post("/api/admin/roles", { name, scope: "teacher", permissions: ["groups.manage"] }); await reload(); setSelectedId(data.role._id); }
    catch (e) { setErr(errMsg(e)); }
  };
  const remove = async () => {
    if (!confirm(`Delete "${role.name}"? Its teachers move to the default Teacher role.`)) return;
    try { await api.delete(`/api/admin/roles/${role._id}`); setSelectedId(null); reload(); } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <>
      <p className="text-sm text-stone mb-4 max-w-3xl">
        These apply to teachers who work <b className="text-char">under your institution</b>, inside the teacher app. Independent teachers aren&apos;t affected.
        Assign a role to each teacher on the <a href="/teachers" className="text-brand underline">Teachers</a> page.
      </p>
      <div className="mb-4"><ErrorNote>{err}</ErrorNote></div>
      <div className="grid lg:grid-cols-[280px_1fr] gap-6">
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-stone uppercase tracking-wide">Teacher roles</p>
            <button onClick={create} className="text-xs text-brand flex items-center gap-1 hover:underline"><Plus className="size-3.5" /> New role</button>
          </div>
          <Card className="divide-y divide-line">
            {list.map((r) => (
              <button key={r._id} onClick={() => setSelectedId(r._id)}
                className={`w-full text-left px-4 py-3 border-l-2 transition ${r._id === role._id ? "border-brand bg-brand/5" : "border-transparent hover:bg-paper"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-medium ${r._id === role._id ? "text-brand" : ""}`}>{r.name}{r.key === "teacher" && <span className="text-xs text-stone font-normal"> · default</span>}</span>
                  <span className="text-xs text-stone flex items-center gap-1"><Users className="size-3" />{r.members}</span>
                </div>
                <p className="text-xs text-stone mt-0.5 line-clamp-1">{r.description || "Custom teacher role"}</p>
              </button>
            ))}
          </Card>
        </div>

        <Card>
          <div className="px-6 py-5 border-b border-line flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{role.name}</h2><Badge>{role.system ? "Built-in" : "Custom"}</Badge></div>
              <p className="text-sm text-stone mt-1">{role.description || "Custom teacher role"}</p>
            </div>
            {!role.system && <Button variant="danger" onClick={remove}><Trash2 className="size-4" /></Button>}
          </div>
          <ul className="divide-y divide-line">
            {TEACHER_PERMS.map(({ p, label, desc }) => {
              const on = draft.includes(p);
              return (
                <li key={p}>
                  <label className="flex items-center justify-between gap-4 px-6 py-4 cursor-pointer hover:bg-paper/50">
                    <span><span className="text-sm font-medium block">{label}</span><span className="text-xs text-stone">{desc}</span></span>
                    <button type="button" role="switch" aria-checked={on} onClick={() => setDraft(on ? draft.filter((x) => x !== p) : [...draft, p])}
                      className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition ${on ? "bg-brand" : "bg-line"}`}>
                      <span className={`block size-4 rounded-full bg-white transition ${on ? "translate-x-4" : ""}`} />
                    </button>
                  </label>
                </li>
              );
            })}
          </ul>
          {dirty && (
            <div className="flex items-center justify-between gap-3 px-6 py-3 border-t border-line bg-paper-2">
              <span className="text-sm text-stone">You have unsaved changes</span>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setDraft(role.permissions)}>Discard</Button>
                <Button onClick={save} loading={saving}>Save changes</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
