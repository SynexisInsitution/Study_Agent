"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api, { TOKEN_KEY } from "@/lib/api";
import { AdminProvider, type Me } from "@/lib/admin";
import Sidebar from "@/components/Sidebar";
import { Spinner } from "@/components/ui";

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

  // White label: drive the brand colours from institution settings
  useEffect(() => {
    const b = me?.branding;
    if (!b) return;
    const root = document.documentElement.style;
    if (b.primaryColor) root.setProperty("--color-brand", b.primaryColor);
    if (b.accentColor) root.setProperty("--color-brand-2", b.accentColor);
    document.title = `${b.appName || "Study Agent"} · Admin`;
  }, [me?.branding]);

  if (!me) return <div className="min-h-screen grid place-items-center"><Spinner /></div>;

  return (
    <AdminProvider me={me} refresh={load}>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 min-w-0 p-8 max-w-6xl">{children}</main>
      </div>
    </AdminProvider>
  );
}
