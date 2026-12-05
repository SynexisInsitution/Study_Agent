"use client";

import { useEffect, useState } from "react";
import { Bell, Mail, Loader2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn } from "@/components/teacher/classrooms";

type Pref = { inApp: boolean; email: boolean };
type Data = { types: { key: string; label: string; desc: string }[]; prefs: Record<string, Pref>; unread: number };

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition cursor-pointer ${on ? "bg-rust" : "bg-line"}`}>
      <span className={`block size-4 rounded-full bg-white transition ${on ? "translate-x-4" : ""}`} />
    </button>
  );
}

export default function TeacherNotificationsPage() {
  const [d, setD] = useState<Data | null>(null);
  const [prefs, setPrefs] = useState<Record<string, Pref>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => { api.get("/api/me/notification-prefs").then((r) => { setD(r.data); setPrefs(r.data.prefs); }).catch(() => {}); }, []);
  if (!d) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const dirty = JSON.stringify(prefs) !== JSON.stringify(d.prefs);
  const flip = (k: string, f: keyof Pref) => setPrefs({ ...prefs, [k]: { ...prefs[k], [f]: !prefs[k][f] } });
  const save = async () => {
    setBusy(true); setMsg("");
    try { const { data } = await api.put("/api/me/notification-prefs", { prefs }); setD({ ...d, prefs: data.prefs }); setPrefs(data.prefs); setMsg("Saved"); }
    catch { setMsg("Couldn't save"); } finally { setBusy(false); }
  };
  const readAll = async () => { await api.post("/api/notifications/read-all").catch(() => {}); setD({ ...d, unread: 0 }); };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5 max-w-4xl">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Settings", href: "/teacher/settings" }, { label: "Notifications" }]}
        title="Notifications" sub="Choose what you hear about, and where." />

      <div className="card p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust shrink-0 flex items-center justify-center"><Bell size={18} /></span>
          <div><p className="font-label font-semibold">{d.unread ? `${d.unread} unread` : "You're all caught up"}</p><p className="text-sm text-stone">In-app notifications show in the bell.</p></div>
        </div>
        {d.unread > 0 && <button onClick={readAll} className={btn.ghost}>Mark all as read</button>}
      </div>

      <div className="card overflow-hidden">
        <div className="grid grid-cols-[1fr_80px_80px] items-center px-6 py-3 border-b border-line bg-paper/60 font-label text-[11px] uppercase tracking-[0.12em] text-stone">
          <span>Notify me about</span>
          <span className="text-center inline-flex items-center justify-center gap-1"><Bell size={12} /> In app</span>
          <span className="text-center inline-flex items-center justify-center gap-1"><Mail size={12} /> Email</span>
        </div>
        <ul className="divide-y divide-line">
          {d.types.map((t) => (
            <li key={t.key} className="grid grid-cols-[1fr_80px_80px] items-center px-6 py-4">
              <span><span className="block text-sm font-medium">{t.label}</span><span className="text-xs text-stone">{t.desc}</span></span>
              <span className="flex justify-center"><Switch on={prefs[t.key]?.inApp} onChange={() => flip(t.key, "inApp")} label={`${t.label} in app`} /></span>
              <span className="flex justify-center"><Switch on={prefs[t.key]?.email} onChange={() => flip(t.key, "email")} label={`${t.label} by email`} /></span>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 px-6 py-3 border-t border-line bg-paper/40">
          <span className="text-xs text-stone">Email notifications start once email delivery is set up.</span>
          <div className="flex items-center gap-3">
            {msg && <span className="text-sm text-stone">{msg}</span>}
            <button onClick={save} disabled={!dirty || busy} className={btn.primary}>{busy && <Loader2 size={15} className="animate-spin" />} Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
