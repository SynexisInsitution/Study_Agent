"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus, Trash2 } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, type Teacher } from "@/lib/admin";
import { Card, PageHeader, Button, Modal, Textarea, Select, Spinner, ErrorNote, Empty, Badge, parseEmails } from "@/components/ui";

type Invite = { _id: string; email: string; expiresAt: string };

// Teachers who joined by invite work under the institution. Removing one makes them
// independent again — their own files, classrooms and vivas stay with them.
export default function TeachersPage() {
  const { can } = useAdmin();
  const manage = can("teachers.manage");
  const { data, error, loading, reload } = useGet<{ teachers: (Teacher & { roleId?: string | null })[]; invites: Invite[] }>("/api/admin/teachers");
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
        title="All teachers"
        sub="Teachers working under your institution. Their teacher role decides what they can do in the teacher app (Roles & access → Teacher roles)."
        action={manage && <Button onClick={() => { setOpen(true); setMsg(null); }}><UserPlus className="size-4" /> Invite teachers</Button>}
      />
      <ErrorNote>{error}</ErrorNote>
      <Card>
        {loading ? <Spinner /> : !data?.teachers.length ? <Empty>No teachers yet — invite some.</Empty> : (
          <ul className="divide-y divide-line">
            {data.teachers.map((t) => (
              <li key={t.userId} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <Link href={`/teachers/${t.userId}`} className="font-medium text-sm hover:text-brand">{t.name || t.email}</Link>
                  <p className="text-xs text-stone">{t.email} · joined {new Date(t.joinedAt).toLocaleDateString()}</p>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {t.advises.map((b) => <Link key={b._id} href={`/batches/${b._id}`}><Badge tone="brand">Advisor · {b.name}</Badge></Link>)}
                    {t.batches.filter((b) => !t.advises.some((a) => a._id === b._id)).map((b) => (
                      <Link key={b._id} href={`/batches/${b._id}`}><Badge>{b.name}</Badge></Link>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {troles.data && (
                    <Select value={t.roleId || defaultRole} onChange={(e) => setRole(t.userId, e.target.value)} className="w-48 py-1.5" title="Teacher role">
                      {troles.data.roles.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                    </Select>
                  )}
                  {manage && <Button variant="danger" onClick={() => remove(t)}><Trash2 className="size-4" /></Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {manage && !!data?.invites.length && (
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
