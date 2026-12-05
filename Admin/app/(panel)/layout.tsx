"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api, { TOKEN_KEY } from "@/lib/api";
import { AdminProvider, type Me } from "@/lib/admin";
import Sidebar from "@/components/Sidebar";
import { Spinner } from "@/components/ui";
import { Menu } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [expanded, setExpandedState] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try { if (localStorage.getItem("adminSidebar") === "collapsed") setExpandedState(false); } catch {}
  }, []);
  const setExpanded = (v: boolean) => {
    setExpandedState(v);
    try { localStorage.setItem("adminSidebar", v ? "open" : "collapsed"); } catch {}
  };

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

  // Same light/dark choice as the landing page toggle
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("theme"); } catch {}
    document.documentElement.dataset.theme = saved === "dark" ? "dark" : "light";
  }, []);

  // White label: drive the brand colours from institution settings
  useEffect(() => {
    const b = me?.branding;
    if (!b) return;
    const root = document.documentElement.style;
    if (b.primaryColor) root.setProperty("--color-brand", b.primaryColor);
    if (b.accentColor) root.setProperty("--color-brand-2", b.accentColor);
    document.title = `${b.appName || "Synexis"} · Admin`;
  }, [me?.branding]);

  if (!me) return <div className="min-h-screen grid place-items-center"><Spinner /></div>;

  return (
    <AdminProvider me={me} refresh={load}>
      <div className="app-surface flex min-h-screen bg-paper text-char">
        <Sidebar expanded={expanded} setExpanded={setExpanded} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
        <div className="flex-1 min-w-0">
          {/* Mobile top bar */}
          <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center gap-3 border-b border-line bg-paper-2">
            <button onClick={() => setMobileOpen(true)} aria-label="Open menu" className="text-char"><Menu className="size-5" /></button>
            <LogoMark size={22} className="text-char" />
            <span className="text-sm font-semibold truncate">{me.institution.name}</span>
          </header>
          <main className="p-4 sm:p-8 max-w-6xl">{children}</main>
        </div>
      </div>
    </AdminProvider>
  );
}
