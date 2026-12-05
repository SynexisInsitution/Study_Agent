"use client";

import { useState } from "react";
import { Plus, Trash2, Lock } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useGet, type Permission } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Input, Select, Field, Spinner, ErrorNote, Badge } from "@/components/ui";

type Role = { _id: string; key: string; name: string; description: string; permissions: Permission[]; system: boolean; members: number };
type Member = { _id: string; email: string; userId: string | null; roleId: { _id: string; name: string; key: string } };
type Owner = { _id: string; name: string; email: string };

const GROUPS: { label: string; perms: { p: Permission; label: string }[] }[] = [
  { label: "General", perms: [{ p: "dashboard.view", label: "View dashboard" }, { p: "chat.use", label: "Use chat" }] },
  { label: "Students", perms: [{ p: "students.view", label: "View" }, { p: "students.manage", label: "Add / remove" }] },
  { label: "Teachers", perms: [{ p: "teachers.view", label: "View" }, { p: "teachers.manage", label: "Invite / remove" }] },
  { label: "Batches", perms: [{ p: "batches.view", label: "View" }, { p: "batches.manage", label: "Create, assign teachers & advisor" }] },
  {
    label: "Settings",
    perms: [
      { p: "roles.manage", label: "Roles & admin access" },
      { p: "branding.manage", label: "White label" },
      { p: "email.manage", label: "Email & templates" },
      { p: "integrations.manage", label: "Integrations & data flow" },
    ],
  },
];

export default function RolesPage() {
  const roles = useGet<{ roles: Role[] }>("/api/admin/roles");
  const members = useGet<{ members: Member[]; owners: Owner[] }>("/api/admin/members");
  const [selected, setSelected] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newRole, setNewRole] = useState(false);
  const [roleName, setRoleName] = useState("");
  const [addMember, setAddMember] = useState(false);
  const [mEmail, setMEmail] = useState("");
  const [mRole, setMRole] = useState("");

  if (roles.loading || members.loading) return <Spinner />;
  const list = roles.data?.roles || [];
  const role = list.find((r) => r._id === selected) || list[0];

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); roles.reload(); members.reload(); } catch (e) { setErr(errMsg(e)); }
  };

  const togglePerm = (p: Permission) => {
    if (!role || role.key === "owner") return;
    const permissions = role.permissions.includes(p) ? role.permissions.filter((x) => x !== p) : [...role.permissions, p];
    roles.setData({ roles: list.map((r) => (r._id === role._id ? { ...r, permissions } : r)) }); // optimistic
    run(() => api.patch(`/api/admin/roles/${role._id}`, { permissions }));
  };

  return (
    <>
      <PageHeader title="Roles & access" sub="Decide who can open this admin panel and what each role can do." />
      <div className="mb-4"><ErrorNote>{err || roles.error}</ErrorNote></div>

      <div className="grid lg:grid-cols-[240px_1fr] gap-4 mb-8">
        <Card className="p-2 h-fit">
          {list.map((r) => (
            <button
              key={r._id}
              onClick={() => setSelected(r._id)}
              className={`w-full text-left rounded-lg px-3 py-2 text-sm flex items-center justify-between ${role?._id === r._id ? "bg-brand/10 text-brand" : "hover:bg-paper"}`}
            >
              <span>{r.name}</span>
              <span className="text-xs text-stone">{r.members}</span>
            </button>
          ))}
          <button onClick={() => setNewRole(true)} className="w-full text-left rounded-lg px-3 py-2 text-sm text-stone hover:bg-paper flex items-center gap-2">
            <Plus className="size-4" /> New role
          </button>
        </Card>

        {role && (
          <Card className="p-5">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-semibold flex items-center gap-2">
                  {role.name} {role.system && <Badge>Built-in</Badge>}
                </h2>
                {role.key === "owner" && <p className="text-xs text-stone mt-1 flex items-center gap-1"><Lock className="size-3" /> Owners always have every permission.</p>}
              </div>
              {!role.system && (
                <Button variant="danger" onClick={() => confirm(`Delete role "${role.name}"?`) && run(() => api.delete(`/api/admin/roles/${role._id}`))}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              {GROUPS.map((g) => (
                <div key={g.label}>
                  <p className="text-xs font-medium text-stone uppercase tracking-wide mb-2">{g.label}</p>
                  {g.perms.map(({ p, label }) => (
                    <label key={p} className="flex items-center gap-2 text-sm py-1">
                      <input
                        type="checkbox"
                        checked={role.permissions.includes(p)}
                        disabled={role.key === "owner"}
                        onChange={() => togglePerm(p)}
                        className="accent-[var(--color-brand)]"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      <div className="flex items-end justify-between mb-3">
        <div>
          <h2 className="text-lg font-semibold">Admin panel users</h2>
          <p className="text-sm text-stone">They sign in here with Google using this email.</p>
        </div>
        <Button onClick={() => { setAddMember(true); setMRole(list.find((r) => r.key === "admin")?._id || ""); }}><Plus className="size-4" /> Add user</Button>
      </div>
      <Card>
        <ul className="divide-y divide-line">
          {members.data?.owners.map((o) => (
            <li key={o._id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span><span className="font-medium">{o.name}</span> <span className="text-stone">{o.email}</span></span>
              <Badge tone="brand">Owner</Badge>
            </li>
          ))}
          {members.data?.members.map((m) => (
            <li key={m._id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span>
                {m.email} {!m.userId && <Badge tone="warn">Not signed in yet</Badge>}
              </span>
              <div className="flex items-center gap-2">
                <Select value={m.roleId?._id} onChange={(e) => run(() => api.patch(`/api/admin/members/${m._id}`, { roleId: e.target.value }))} className="w-44">
                  {list.filter((r) => r.key !== "owner").map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                </Select>
                <Button variant="danger" onClick={() => confirm(`Remove ${m.email}?`) && run(() => api.delete(`/api/admin/members/${m._id}`))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={newRole} title="New role" onClose={() => setNewRole(false)}>
        <Field label="Role name"><Input value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="e.g. HOD, Coordinator" /></Field>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setNewRole(false)}>Cancel</Button>
          <Button
            disabled={!roleName.trim()}
            onClick={() => run(async () => {
              const { data } = await api.post("/api/admin/roles", { name: roleName, permissions: ["dashboard.view"] });
              setSelected(data.role._id); setRoleName(""); setNewRole(false);
            })}
          >Create</Button>
        </div>
      </Modal>

      <Modal open={addMember} title="Give admin panel access" onClose={() => setAddMember(false)}>
        <div className="space-y-4">
          <Field label="Google account email"><Input value={mEmail} onChange={(e) => setMEmail(e.target.value)} placeholder="hod@college.edu" /></Field>
          <Field label="Role" hint="Pick Faculty Advisor for teachers who maintain a batch — they only see the batches they advise.">
            <Select value={mRole} onChange={(e) => setMRole(e.target.value)}>
              {list.filter((r) => r.key !== "owner").map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddMember(false)}>Cancel</Button>
            <Button onClick={() => run(async () => { await api.post("/api/admin/members", { email: mEmail, roleId: mRole }); setMEmail(""); setAddMember(false); })}>Add</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
