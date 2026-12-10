"use client";

import { Building2, Mail, ShieldCheck, User } from "lucide-react";
import { useAdmin } from "@/lib/admin";
import { PageHeader } from "@/components/ui";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import ThemeSettingCard from "@/components/ThemeSettingCard";

export default function AdminSettingsPage() {
  const { me } = useAdmin();
  const displayName = me.user.name || me.user.email.split("@")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Theme"
        sub="Your admin identity, institution role, and workspace appearance."
      />

      <SpotlightCard variant="surface" className="p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="flex flex-wrap items-center gap-5 min-w-0">
          {me.user.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={me.user.profilePicture}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl border border-line object-cover shrink-0 shadow-sm"
            />
          ) : (
            <span className="w-16 h-16 rounded-2xl border border-line bg-paper shrink-0 flex items-center justify-center font-sans font-semibold text-2xl text-char">
              {displayName[0]?.toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-sans font-semibold text-xl tracking-tight text-char truncate">
                {displayName}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/10 px-2.5 py-0.5 text-[11px] font-medium text-brand">
                <ShieldCheck size={11} />
                {me.role.name}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1.5 text-sm text-stone">
              <span className="inline-flex items-center gap-1.5">
                <Mail size={14} className="text-stone/80" />
                {me.user.email}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 size={14} className="text-stone/80" />
                {me.institution.name}
              </span>
            </div>
            <p className="text-xs text-stone mt-2 inline-flex items-center gap-1.5">
              <User size={12} /> Signed in with Google · {me.permissions.length} active permission{me.permissions.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </SpotlightCard>

      <ThemeSettingCard />
    </div>
  );
}
