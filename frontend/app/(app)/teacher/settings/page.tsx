"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, Check, Loader2, Mail, ShieldCheck, User } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn, input } from "@/components/teacher/classrooms";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import ThemeSettingCard from "@/components/ThemeSettingCard";

type Profile = {
  _id: string;
  name: string;
  email: string;
  profilePicture?: string;
  role: string;
  createdAt: string;
  institution: { _id: string; name: string; role: string | null } | null;
  workspace?: string;
  memberships?: number;
};

export default function TeacherProfilePage() {
  const [p, setP] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api
      .get("/api/me/profile")
      .then((r) => {
        setP(r.data.profile);
        setName(r.data.profile.name);
      })
      .catch(() => {});
  }, []);

  if (!p) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader size={48} />
      </div>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.patch("/api/me/profile", { name });
      setP({ ...p, name: data.profile.name });
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        localStorage.setItem("user", JSON.stringify({ ...u, name: data.profile.name }));
      } catch {}
      setMsg("Saved");
    } catch (err) {
      setMsg(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "Couldn't save",
      );
    } finally {
      setBusy(false);
    }
  };

  const dirty = name.trim() !== p.name && name.trim().length >= 2;

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <PageHeader
        crumbs={[
          { label: "Teacher", href: "/teacher" },
          { label: "Settings" },
          { label: "Profile" },
        ]}
        title="Profile & Preferences"
        sub="How you appear to students and your institution, plus workspace & theme preferences."
      />

      {/* Profile identity banner */}
      <SpotlightCard variant="surface" className="p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="flex flex-wrap items-center gap-5 min-w-0">
          {p.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.profilePicture}
              alt=""
              referrerPolicy="no-referrer"
              className="w-18 h-18 rounded-2xl border border-line object-cover shrink-0 shadow-sm"
            />
          ) : (
            <span className="w-18 h-18 rounded-2xl border border-line bg-paper shrink-0 flex items-center justify-center font-sans font-semibold text-2xl text-char">
              {p.name[0]}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-sans font-semibold text-xl tracking-tight text-char truncate">
                {p.name}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-rust/25 bg-rust/10 px-2.5 py-0.5 text-[11px] font-medium text-rust capitalize">
                <User size={11} />
                {p.institution?.role || p.role || "Teacher"}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1.5 text-sm text-stone">
              <span className="inline-flex items-center gap-1.5">
                <Mail size={14} className="text-stone/80" />
                {p.email}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={14} className="text-stone/80" />
                Joined {new Date(p.createdAt).toLocaleDateString([], { month: "short", year: "numeric" })}
              </span>
            </div>
            <p className="text-xs text-stone mt-2">
              Your photo and email are synced from your Google account.
            </p>
          </div>
        </div>
      </SpotlightCard>

      {/* Two-column settings grid */}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        {/* Display name */}
        <SpotlightCard variant="surface" className="p-6">
          <form onSubmit={save} className="space-y-4">
            <div>
              <h3 className="font-sans font-semibold text-base text-char">Display name</h3>
              <p className="text-xs text-stone mt-0.5">
                Name shown to students across classrooms, vivas, and reports.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (msg) setMsg("");
                }}
                maxLength={80}
                placeholder="Your display name"
                className={`${input} flex-1`}
              />
              <button
                type="submit"
                disabled={busy || !dirty}
                className={`${btn.primary} shrink-0`}
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : null}
                Save changes
              </button>
            </div>
            {msg && (
              <p
                className={`text-xs inline-flex items-center gap-1.5 ${
                  msg === "Saved" ? "text-emerald-600" : "text-rust"
                }`}
              >
                {msg === "Saved" && <Check size={13} />}
                {msg}
              </p>
            )}
          </form>
        </SpotlightCard>

        {/* Workspace */}
        <SpotlightCard variant="surface" className="p-6 flex flex-col justify-between gap-4 h-full">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-rust/10 text-rust shrink-0 flex items-center justify-center">
              <Building2 size={18} />
            </span>
            <div className="min-w-0">
              <h3 className="font-sans font-semibold text-base text-char">
                {p.institution
                  ? p.institution.name
                  : p.memberships
                    ? "Personal workspace"
                    : "Teaching independently"}
              </h3>
              <p className="text-xs text-stone mt-1 leading-relaxed">
                {p.institution ? (
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck size={13} className="text-rust" />
                    {p.institution.role || "Teacher"} · current workspace
                  </span>
                ) : p.memberships ? (
                  `You also teach at ${p.memberships} institution${p.memberships === 1 ? "" : "s"} — switch from the top of the side panel.`
                ) : (
                  "Not part of an institution yet. Join one using an invite code."
                )}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Link href="/teacher/settings/institution" className={btn.ghost}>
              {p.institution || p.memberships ? "Manage workspaces" : "Join with a code"}
              <ArrowRight size={14} />
            </Link>
          </div>
        </SpotlightCard>
      </div>

      {/* Theme preference */}
      <ThemeSettingCard />
    </div>
  );
}
