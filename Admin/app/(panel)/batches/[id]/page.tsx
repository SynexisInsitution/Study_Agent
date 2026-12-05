"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2, UserPlus, MessageSquare } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet, useTeachers, type Batch } from "@/lib/admin";
import { Card, Button, Input, Select, Field, Textarea, Spinner, ErrorNote, Badge, Modal, parseEmails } from "@/components/ui";

export default function BatchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { can } = useAdmin();
  const full = can("batches.manage");
  const roster = full || can("students.manage");
  const { data, error, loading, setData } = useGet<{ batch: Batch }>(`/api/admin/batches/${id}`);
  const { teachers, nameOf } = useTeachers();
  const [addOpen, setAddOpen] = useState(false);
  const [addText, setAddText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const b = data.batch;

  const patch = async (body: Partial<Batch> & { addStudents?: unknown[]; removeEmails?: string[] }) => {
    setErr(null);
    try {
      const { data } = await api.patch(`/api/admin/batches/${id}`, body);
      setData({ batch: data.batch });
      return true;
    } catch (e) {
      setErr(errMsg(e));
      return false;
    }
  };

  const toggleTeacher = (uid: string) => {
    const has = b.teacherIds.includes(uid);
    if (has && b.advisorId === uid) return setErr("Change the advisor before removing them from the batch");
    patch({ teacherIds: has ? b.teacherIds.filter((t) => t !== uid) : [...b.teacherIds, uid] });
  };

  const addStudents = async () => {
    const list = parseEmails(addText);
    if (!list.length) return setErr("No valid emails found");
    if (await patch({ addStudents: list })) { setAddText(""); setAddOpen(false); }
  };

  const del = async () => {
    if (!confirm(`Delete batch "${b.name}"? Students keep their accounts.`)) return;
    await api.delete(`/api/admin/batches/${id}`);
    router.replace("/batches");
  };

  const openChat = async () => {
    const { data } = await api.post("/api/admin/channels", { batchId: id });
    router.push(`/chat?c=${data.channel._id}`);
  };

  return (
    <>
      <Link href="/batches" className="inline-flex items-center gap-1 text-sm text-stone hover:text-char mb-4"><ArrowLeft className="size-4" /> Batches</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">{b.name}</h1>
          <p className="text-sm text-stone">{[b.code, b.year].filter(Boolean).join(" · ") || "—"}</p>
        </div>
        <div className="flex gap-2">
          {can("chat.use") && <Button variant="ghost" onClick={openChat}><MessageSquare className="size-4" /> Batch chat</Button>}
          {full && <Button variant="danger" onClick={del}><Trash2 className="size-4" /> Delete</Button>}
        </div>
      </div>
      <div className="mb-4"><ErrorNote>{err}</ErrorNote></div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          {full && (
            <Card className="p-5 space-y-3">
              <h2 className="font-medium">Details</h2>
              <Field label="Name"><Input defaultValue={b.name} onBlur={(e) => e.target.value !== b.name && patch({ name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Code"><Input defaultValue={b.code} onBlur={(e) => e.target.value !== b.code && patch({ code: e.target.value })} /></Field>
                <Field label="Year"><Input defaultValue={b.year} onBlur={(e) => e.target.value !== b.year && patch({ year: e.target.value })} /></Field>
              </div>
            </Card>
          )}

          <Card className="p-5 space-y-3">
            <h2 className="font-medium">Faculty advisor</h2>
            <p className="text-xs text-stone">Maintains this batch: roster, students and batch chat.</p>
            {full ? (
              <Select value={b.advisorId || ""} onChange={(e) => patch({ advisorId: e.target.value || null })}>
                <option value="">— None —</option>
                {teachers.map((t) => <option key={t.userId} value={t.userId}>{t.name || t.email}</option>)}
              </Select>
            ) : (
              <p className="text-sm font-medium">{b.advisorId ? nameOf(b.advisorId) : "None"}</p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="font-medium mb-3">Assigned teachers</h2>
            {teachers.length === 0 && <p className="text-sm text-stone">No teachers in the institution yet.</p>}
            <ul className="space-y-1.5">
              {teachers.map((t) => {
                const on = b.teacherIds.includes(t.userId);
                if (!full && !on) return null;
                return (
                  <li key={t.userId}>
                    <label className="flex items-center gap-2 text-sm">
                      {full && <input type="checkbox" checked={on} onChange={() => toggleTeacher(t.userId)} className="accent-[var(--color-brand)]" />}
                      <span className="flex-1">{t.name || t.email}</span>
                      {b.advisorId === t.userId && <Badge tone="brand">Advisor</Badge>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <h2 className="font-medium">Students <span className="text-stone font-normal">({b.students.length})</span></h2>
            {roster && <Button onClick={() => setAddOpen(true)}><UserPlus className="size-4" /> Add students</Button>}
          </div>
          {b.students.length === 0 ? <p className="text-sm text-stone p-5">No students yet.</p> : (
            <ul className="divide-y divide-line max-h-[60vh] overflow-auto">
              {b.students.map((s) => (
                <li key={s.email} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span><span className="font-medium">{s.name || "—"}</span> <span className="text-stone">{s.email}</span></span>
                  {roster && (
                    <button onClick={() => patch({ removeEmails: [s.email] })} className="text-stone hover:text-red-700"><Trash2 className="size-4" /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={addOpen} title="Add students" onClose={() => setAddOpen(false)}>
        <p className="text-sm text-stone mb-3">One per line: <code>email</code> or <code>Name &lt;email&gt;</code>. Paste straight from a spreadsheet column.</p>
        <Textarea rows={8} value={addText} onChange={(e) => setAddText(e.target.value)} placeholder={"Priya Das <priya@college.edu>\nrahul@college.edu"} />
        <p className="text-xs text-stone mt-2">{parseEmails(addText).length} valid</p>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
          <Button onClick={addStudents}>Add</Button>
        </div>
      </Modal>
    </>
  );
}
