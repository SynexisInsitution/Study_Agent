"use client";

import { useState } from "react";
import Link from "next/link";
import { Pin, PinOff, Trash2, Megaphone, TrendingUp, Users, Activity, Award } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useGet } from "@/lib/admin";
import { Card, Button, Input, Textarea, Spinner, ErrorNote, Empty, Badge } from "@/components/ui";

/* ───────────── Performance (viva results) ───────────── */

type Perf = {
  summary: { students: number; attempted: number; vivas: number; avg: number | null; bands: Record<string, number> };
  students: { email: string; name: string; vivas: number; avg: number | null; best: number | null; last: number | null; lastAt: string | null; weakTopics: string[] }[];
  recent: { _id: string; email: string; name: string; doc: string; pct: number; completedAt: string }[];
};

const tone = (p: number | null) => (p == null ? "text-stone" : p >= 85 ? "text-green-700" : p >= 70 ? "text-char" : p >= 50 ? "text-amber-700" : "text-red-700");

export function PerformanceTab({ batchId }: { batchId: string }) {
  const { data, loading, error } = useGet<Perf>(`/api/admin/batches/${batchId}/performance`);
  const [sort, setSort] = useState<"avg" | "name" | "vivas">("avg");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const s = data.summary;
  const maxBand = Math.max(1, ...Object.values(s.bands));
  const rows = [...data.students].sort((a, b) =>
    sort === "name" ? (a.name || a.email).localeCompare(b.name || b.email) : sort === "vivas" ? b.vivas - a.vivas : (b.avg ?? -1) - (a.avg ?? -1));

  const tiles = [
    { label: "Class average", value: s.avg == null ? "—" : `${s.avg}%`, icon: TrendingUp },
    { label: "Students attempted", value: `${s.attempted} / ${s.students}`, icon: Users },
    { label: "Vivas completed", value: s.vivas, icon: Activity },
    { label: "Top score", value: rows[0]?.avg != null ? `${rows[0].avg}%` : "—", icon: Award },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(({ label, value, icon: I }) => (
          <Card key={label} className="p-4"><I className="size-4 text-stone" /><p className="text-2xl font-semibold mt-2 tabular-nums">{value}</p><p className="text-xs text-stone">{label}</p></Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-4">
        <Card>
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <h3 className="font-medium">Results by student</h3>
            <div className="flex border border-line text-xs">
              {(["avg", "vivas", "name"] as const).map((k) => (
                <button key={k} onClick={() => setSort(k)} className={`px-2.5 py-1.5 ${sort === k ? "bg-brand/10 text-brand" : "text-stone"}`}>{k === "avg" ? "Score" : k === "vivas" ? "Vivas" : "Name"}</button>
              ))}
            </div>
          </div>
          {!rows.length ? <Empty>No students in this batch yet.</Empty> : (
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-paper-2">
                  <tr className="text-xs text-stone uppercase tracking-wide border-b border-line text-left">
                    <th className="px-5 py-2.5 font-medium">Student</th>
                    <th className="px-3 py-2.5 font-medium text-right">Vivas</th>
                    <th className="px-3 py-2.5 font-medium text-right">Avg</th>
                    <th className="px-3 py-2.5 font-medium text-right">Best</th>
                    <th className="px-5 py-2.5 font-medium">Weak topics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.email} className="hover:bg-paper/50">
                      <td className="px-5 py-2.5"><Link href={`/students/${encodeURIComponent(r.email)}`} className="font-medium hover:text-brand">{r.name || r.email.split("@")[0]}</Link><p className="text-xs text-stone">{r.email}</p></td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.vivas || <span className="text-stone">0</span>}</td>
                      <td className={`px-3 py-2.5 text-right tabular-nums font-medium ${tone(r.avg)}`}>{r.avg == null ? "—" : `${r.avg}%`}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-stone">{r.best == null ? "—" : `${r.best}%`}</td>
                      <td className="px-5 py-2.5"><div className="flex flex-wrap gap-1">{r.weakTopics.map((t) => <Badge key={t} tone="warn">{t}</Badge>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="font-medium mb-4">Score distribution</h3>
            <div className="space-y-3">
              {Object.entries(s.bands).map(([band, n]) => (
                <div key={band}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-stone">{band}%</span><span className="tabular-nums">{n}</span></div>
                  <div className="h-2 bg-line"><div className="h-full bg-brand" style={{ width: `${(n / maxBand) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <h3 className="font-medium px-5 py-4 border-b border-line">Recent vivas</h3>
            {!data.recent.length ? <p className="text-sm text-stone px-5 py-4">No vivas completed yet.</p> : (
              <ul className="divide-y divide-line">
                {data.recent.map((v) => (
                  <li key={v._id} className="px-5 py-2.5 text-sm flex items-center justify-between gap-2">
                    <span className="min-w-0"><span className="font-medium block truncate">{v.name || v.email.split("@")[0]}</span><span className="text-xs text-stone truncate block">{v.doc}</span></span>
                    <span className={`tabular-nums font-medium ${tone(v.pct)}`}>{v.pct}%</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Stream (announcements only) ───────────── */

type Ann = { _id: string; authorName: string; title: string; text: string; pinned: boolean; createdAt: string };

export function StreamTab({ batchId }: { batchId: string }) {
  const { data, loading, error, reload } = useGet<{ announcements: Ann[]; canPost: boolean }>(`/api/admin/batches/${batchId}/announcements`);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const post = async () => {
    setBusy(true); setErr(null);
    try { await api.post(`/api/admin/batches/${batchId}/announcements`, { title, text, pinned: pin }); setTitle(""); setText(""); setPin(false); reload(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const act = (fn: () => Promise<unknown>) => fn().then(reload).catch((e) => setErr(errMsg(e)));

  if (loading) return <Spinner />;
  const items = data?.announcements || [];

  return (
    <div className="max-w-3xl space-y-4">
      <ErrorNote>{err || error}</ErrorNote>
      {data?.canPost && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Megaphone className="size-4 text-brand" /> New announcement</div>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share an update with every student in this batch…" className="font-sans" />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm text-stone"><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} className="accent-[var(--color-brand)]" /> Pin to top</label>
            <Button onClick={post} loading={busy} disabled={!text.trim()}>Post</Button>
          </div>
        </Card>
      )}

      {!items.length ? <Card><Empty><Megaphone className="size-6 mx-auto mb-2 text-stone" />No announcements yet.</Empty></Card> :
        items.map((a) => (
          <Card key={a._id} className={`p-5 ${a.pinned ? "border-brand/40" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="size-8 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center">{(a.authorName || "?")[0]}</span>
                <div>
                  <p className="text-sm font-medium">{a.authorName}</p>
                  <p className="text-xs text-stone">{new Date(a.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
                </div>
                {a.pinned && <Badge tone="brand">Pinned</Badge>}
              </div>
              {data?.canPost && (
                <div className="flex gap-2 text-stone">
                  <button title={a.pinned ? "Unpin" : "Pin"} onClick={() => act(() => api.patch(`/api/admin/batches/${batchId}/announcements/${a._id}`, { pinned: !a.pinned }))} className="hover:text-char">
                    {a.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                  </button>
                  <button title="Delete" onClick={() => confirm("Delete this announcement?") && act(() => api.delete(`/api/admin/batches/${batchId}/announcements/${a._id}`))} className="hover:text-red-700">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )}
            </div>
            {a.title && <h4 className="font-semibold mt-4">{a.title}</h4>}
            <p className={`text-sm whitespace-pre-wrap ${a.title ? "mt-1" : "mt-4"}`}>{a.text}</p>
          </Card>
        ))}
    </div>
  );
}
