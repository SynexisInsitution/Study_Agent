"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api, { TOKEN_KEY } from "@/lib/api";
import { AdminProvider, type Me } from "@/lib/admin";
import AdminShell from "@/components/AdminShell";
import { PageLoader } from "@/components/brand/Logo";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  const load = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return router.replace("/login");
    try {
      const { data } = await api.get<Me>("/api/admin/me");
      setMe(data);
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  // Same light/dark & accent choice as the settings toggle
  useEffect(() => {
    let saved: string | null = null;
    let accent: string | null = null;
    try {
      saved = localStorage.getItem("theme");
      accent = localStorage.getItem("accent");
    } catch {}
    document.documentElement.dataset.theme = saved === "dark" ? "dark" : "light";
    if (accent) document.documentElement.dataset.accent = accent;
  }, []);

  // White label: brand colour drives buttons, active states and highlights
  // Ignore legacy orange defaults (#c4622d / #e07a3f) and respect user's chosen accent if set.
  useEffect(() => {
    const b = me?.branding;
    if (!b) return;
    let userAccent: string | null = null;
    try { userAccent = localStorage.getItem("accent"); } catch {}
    const root = document.documentElement.style;
    const raw = (b.primaryColor || "").trim().toLowerCase();
    const isLegacyOrange = ["#c4622d", "#e07a3f", "#b25624"].includes(raw);
    if (!userAccent) {
      const primary = raw && !isLegacyOrange ? b.primaryColor! : "#4f46e5";
      root.setProperty("--color-brand", primary);
      root.setProperty("--color-rust", primary);
      root.setProperty("--color-rust-dark", `color-mix(in srgb, ${primary} 82%, black)`);
    }
    if (b.accentColor && !["#c4622d", "#e07a3f"].includes(b.accentColor.toLowerCase())) {
      root.setProperty("--color-brand-2", b.accentColor);
    }
    document.title = `${b.appName || "Synexis"} · Admin`;
  }, [me?.branding]);

  if (!me) return <div className="h-[100dvh] grid place-items-center bg-paper"><PageLoader label="Loading admin" /></div>;

  return (
    <AdminProvider me={me} refresh={load}>
      <Suspense fallback={<PageLoader />}>
        <AdminShell>
          <div className="w-full max-w-[1400px] px-5 lg:px-8 py-6">{children}</div>
        </AdminShell>
      </Suspense>
    </AdminProvider>
  );
}
