"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus, Trash2, Search } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useDepartments, useGet, type Teacher } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Input, Textarea, Select, Spinner, ErrorNote, Empty, Badge, Table, parseEmails } from "@/components/ui";

type Invite = { _id: string; email: string; expiresAt: string };

// Teachers who joined by invite work under the institution. Removing one makes them
// independent again — their own files, classrooms and vivas stay with them.
export default function TeachersPage() {
  const { me, can } = useAdmin();
  const isFa = me.role.key === "faculty_advisor";
  const isHod = me.role.key === "hod";
  const manage = can("teachers.manage");
  const canInvite = can("teachers.invite"); // Suggested by Claude: HOD can invite into their department
  const { data, error, loading, reload } = useGet<{ teachers: (Teacher & { roleId?: string | null })[]; invites: Invite[] }>("/api/admin/teachers");
  const { departments } = useDepartments();
  const troles = useGet<{ roles: { _id: string; key: string; name: string }[] }>(manage && can("roles.manage") ? "/api/admin/roles?scope=teacher" : null);
  const defaultRole = troles.data?.roles.find((r) => r.key === "teacher")?._id || "";
  const setRole = async (userId: string, roleId: string) => {
    await api.patch(`/api/admin/teachers/${userId}/role`, { roleId: roleId === defaultRole ? null : roleId }).catch((e) => alert(errMsg(e)));
    reload();
  };
  const [open, setOpenState] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => { if (params.get("invite") === "1") setOpenState(true); }, [params]);
  const setOpen = (v: boolean) => { setOpenState(v); if (!v && params.get("invite")) router.replace("/teachers"); };
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  const classOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of data?.teachers || []) {
      for (const b of [...(t.advises || []), ...(t.batches || [])]) {
        map.set(String(b._id), b.name);
      }
    }
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [data?.teachers]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.teachers || []).filter((t) => {
      if (s && !(t.name || "").toLowerCase().includes(s) && !t.email.toLowerCase().includes(s)) return false;
      if (classFilter === "advisor") {
        if (!(t.advises || []).length) return false;
      } else if (classFilter === "unassigned") {
        if ((t.advises || []).length || (t.batches || []).length) return false;
      } else if (classFilter !== "all") {
        const has = [...(t.advises || []), ...(t.batches || [])].some((b) => String(b._id) === classFilter);
        if (!has) return false;
      }
      if (roleFilter !== "all" && (t.roleId || defaultRole) !== roleFilter) return false;
      if (deptFilter === "none" && t.departmentId) return false;
      if (deptFilter !== "all" && deptFilter !== "none" && t.departmentId !== deptFilter) return false;
      return true;
    });
  }, [data?.teachers, q, classFilter, deptFilter, roleFilter, defaultRole]);

  const invite = async () => {
    const emails = parseEmails(text).map((e) => e.email);
    if (!emails.length) return setMsg("Enter at least one valid email");
    setBusy(true);
    try {
      const { data } = await api.post("/api/admin/teachers/invite", { emails });
      const sent = data.results.filter((r: { status: string }) => r.status === "sent").length;
      setMsg(`${sent} of ${emails.length} invite(s) sent`);
      setText("");
      reload();
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (t: Teacher) => {
    if (!confirm(`Remove ${t.name || t.email}? They'll keep their own content and work independently.`)) return;
    await api.delete(`/api/admin/teachers/${t.userId}`).catch((e) => alert(errMsg(e)));
    reload();
  };

  const revoke = async (id: string) => {
    await api.delete(`/api/admin/teachers/invites/${id}`).catch((e) => alert(errMsg(e)));
    reload();
  };

  return (
    <>
      <PageHeader
        title={isFa ? "Class teachers" : isHod ? "Department teachers" : "All teachers"}
        sub={
          isFa
            ? "Teachers assigned to your advised class(es)."
            : isHod
              ? "Teachers in your department. Only department teachers can be assigned to your department's classes."
              : "Teachers working under your institution. Their teacher role decides what they can do in the teacher app (Roles & access → Teacher roles)."
        }
        action={canInvite && <Button onClick={() => { setOpen(true); setMsg(null); }}><UserPlus className="size-4" /> Invite teachers</Button>}
      />
      <ErrorNote>{error}</ErrorNote>
      <Card>
        {!loading && !!data?.teachers.length && (
          <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-line bg-paper/40">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search teachers…" className="pl-9 py-1.5" />
            </div>
            <div className="w-44 shrink-0">
              <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="py-1.5" title="Filter by department">
                <option value="all">All departments</option>
                <option value="none">No department</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </Select>
            </div>
            <div className="w-44 shrink-0">
              <Select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="py-1.5" title="Filter by class">
                <option value="all">All classes</option>
                <option value="advisor">Faculty advisors only</option>
                <option value="unassigned">No classes assigned</option>
                {classOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            {troles.data && (
              <div className="w-40 shrink-0">
                <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="py-1.5" title="Filter by role">
                  <option value="all">All roles</option>
                  {troles.data.roles.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                </Select>
              </div>
            )}
            <span className="text-xs text-stone ml-auto tabular-nums whitespace-nowrap">
              {filtered.length} of {data.teachers.length} {data.teachers.length === 1 ? "teacher" : "teachers"}
            </span>
          </div>
        )}

        {loading ? <Spinner /> : !data?.teachers.length ? <Empty>No teachers yet — invite some.</Empty> : !filtered.length ? (
          <Empty>No teachers match your search or filter.</Empty>
        ) : (
          <Table head={["Teacher", "Joined", "Classes", "Role", ""]}>
            {filtered.map((t) => {
              const allClasses = [...t.advises, ...t.batches.filter((b) => !t.advises.some((a) => a._id === b._id))];
              return (
                <tr key={t.userId} className="hover:bg-paper/50">
                  <td className="px-5 py-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center shrink-0 mt-0.5">
                        {(t.name || t.email)[0].toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <Link href={`/teachers/${t.userId}`} className="font-medium text-sm hover:text-brand hover:underline block truncate">
                          {t.name || t.email}
                        </Link>
                        <p className="text-xs text-stone truncate">{t.email}</p>
                        {(t.departmentId || t.advises.length > 0) && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {t.departmentId && (
                              <Link href={`/departments/${t.departmentId}`}>
                                <Badge>{t.departmentName || "Department"}</Badge>
                              </Link>
                            )}
                            {t.advises.map((b) => (
                              <Link key={b._id} href={`/batches/${b._id}`}>
                                <Badge tone="brand">FA · {b.name}</Badge>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-stone whitespace-nowrap">
                    {t.joinedAt ? new Date(t.joinedAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {allClasses.map((b) => (
                        <Link key={b._id} href={`/batches/${b._id}`}>
                          <Badge>{b.name}</Badge>
                        </Link>
                      ))}
                      {!allClasses.length && (
                        <span className="text-xs text-stone">No classes</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {troles.data ? (
                      <Select value={t.roleId || defaultRole} onChange={(e) => setRole(t.userId, e.target.value)} className="w-44 py-1.5" title="Teacher role">
                        {troles.data.roles.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                      </Select>
                    ) : <span className="text-xs text-stone">—</span>}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {manage && (
                      <Button variant="danger" onClick={() => remove(t)} title="Remove teacher">
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>

      {canInvite && !!data?.invites.length && (
        <Card className="mt-6">
          <h2 className="px-5 py-4 border-b border-line font-medium">Pending invites</h2>
          <ul className="divide-y divide-line">
            {data.invites.map((i) => (
              <li key={i._id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span>{i.email} <span className="text-xs text-stone">· expires {new Date(i.expiresAt).toLocaleDateString()}</span></span>
                <Button variant="ghost" onClick={() => revoke(i._id)}>Revoke</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal open={open} title="Invite teachers" onClose={() => setOpen(false)}>
        <p className="text-sm text-stone mb-3">One email per line or comma-separated. They get an email to join your institution.</p>
        <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"asha@school.edu\nravi@school.edu"} />
        {msg && <p className="text-sm mt-3">{msg}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          <Button onClick={invite} loading={busy}>Send invites</Button>
        </div>
      </Modal>
    </>
  );
}
