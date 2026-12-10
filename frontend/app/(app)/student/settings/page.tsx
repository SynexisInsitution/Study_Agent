"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { User, ArrowRight } from "lucide-react";
import JoinWithCode from "@/components/JoinWithCode";
import ThemeSettingCard from "@/components/ThemeSettingCard";

export default function StudentSettingsPage() {
  const [user, setUser] = useState<{ name?: string; email?: string }>({});

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setUser(JSON.parse(localStorage.getItem("user") || "{}"));
      } catch {
        // ignore
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Settings</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Student Settings</h1>
        <p className="text-stone text-sm mt-1">Join an institution or batch with a code, and manage your account.</p>
      </div>

      <ThemeSettingCard />

      <JoinWithCode role="student" />

      <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0">
            <User size={18} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-sm text-char truncate">{user.name || "Student"}</p>
            <p className="text-xs text-stone truncate">{user.email || ""}</p>
          </div>
        </div>
        <Link
          href="/profile"
          className="font-label text-xs rounded-lg border border-line bg-paper px-3.5 py-2 hover:border-rust hover:text-rust transition-colors inline-flex items-center gap-1.5"
        >
          Account &amp; Profile <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}
