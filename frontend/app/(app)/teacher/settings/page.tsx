"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Mail, Building2, CalendarDays, ShieldCheck } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn, input } from "@/components/teacher/classrooms";

type Profile = { _id: string; name: string; email: string; profilePicture?: string; role: string; createdAt: string; institution: { _id: string; name: string; role: string | null } | null; workspace?: string; memberships?: number };

export default function TeacherProfilePage() {
  const [p, setP] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => { api.get("/api/me/profile").then((r) => { setP(r.data.profile); setName(r.data.profile.name); }).catch(() => {}); }, []);
  if (!p) return <div className="h-full flex items-center justify-center"><Loader size={48} /></div>;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const { data } = await api.patch("/api/me/profile", { name });
      setP({ ...p, name: data.profile.name });
      try { const u = JSON.parse(localStorage.getItem("user") || "{}"); localStorage.setItem("user", JSON.stringify({ ...u, name: data.profile.name })); } catch {}
      setMsg("Saved");
    } catch (err) { setMsg((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Couldn't save"); } finally { setBusy(false); }
  };

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-5 max-w-4xl">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Settings" }, { label: "Profile" }]} title="Profile" sub="How you appear to students and your institution." />

      <div className="card p-6 flex flex-wrap items-center gap-5">
        {p.profilePicture
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={p.profilePicture} alt="" referrerPolicy="no-referrer" className="w-20 h-20 border border-line object-cover" />
          : <span className="w-20 h-20 border border-line shrink-0 flex items-center justify-center font-label text-2xl">{p.name[0]}</span>}
        <div className="min-w-0">
          <p className="font-label font-bold text-xl">{p.name}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1 text-sm text-stone">
            <span className="inline-flex items-center gap-1.5"><Mail size={14} />{p.email}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} />Joined {new Date(p.createdAt).toLocaleDateString([], { month: "short", year: "numeric" })}</span>
          </div>
          <p className="text-xs text-stone mt-2">Your photo and email come from your Google account.</p>
        </div>
      </div>

      <form onSubmit={save} className="card p-6 space-y-4">
        <h2 className="font-label font-semibold">Display name</h2>
        <label className="block max-w-md">
          <span className="block text-xs font-medium text-stone mb-1.5">Name shown to students</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={input} />
        </label>
        <div className="flex items-center gap-3">
          <button disabled={busy || name.trim() === p.name || name.trim().length < 2} className={btn.primary}>{busy && <Loader2 size={15} className="animate-spin" />} Save</button>
          {msg && <span className="text-sm text-stone">{msg}</span>}
        </div>
      </form>

      <div className="card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust shrink-0 flex items-center justify-center"><Building2 size={18} /></span>
          <div>
            <p className="font-label font-semibold">{p.institution ? p.institution.name : p.memberships ? "Personal workspace" : "Teaching independently"}</p>
            <p className="text-sm text-stone">{p.institution
              ? <span className="inline-flex items-center gap-1"><ShieldCheck size={13} /> {p.institution.role || "Teacher"} · current workspace</span>
              : p.memberships ? `You also teach at ${p.memberships} institution${p.memberships === 1 ? "" : "s"} — switch from the top of the side panel.` : "Not part of an institution yet."}</p>
          </div>
        </div>
        <Link href="/teacher/settings/institution" className={btn.ghost}>{p.institution || p.memberships ? "Workspaces" : "Join with a code"}</Link>
      </div>
    </div>
  );
}
