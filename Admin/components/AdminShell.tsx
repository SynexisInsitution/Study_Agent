"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard, GraduationCap, Layers, Users, MessageSquare, Settings, LogOut, PanelLeftClose, Plus, Search, X, Menu,
} from "lucide-react";
import api, { TOKEN_KEY } from "@/lib/api";
import { useAdmin, type Permission } from "@/lib/admin";
import { LogoMark } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";

/** Fire after creating/renaming/deleting groups, batches, teachers or channels so the panel lists refresh. */
export const ADMIN_DATA_CHANGED = "admin:data-changed";
export const refreshPanel = () => window.dispatchEvent(new Event(ADMIN_DATA_CHANGED));

type Item = { _id: string; name: string; meta?: string };
type Dyn = { title: string; url: string; map: (data: Record<string, unknown>) => Item[]; href: (id: string) => string };
type Link_ = { label: string; href: string; perm?: Permission };
type Section = {
  id: string; label: string; Icon: typeof Users; base: string[]; perm?: Permission; anyPerm?: Permission[];
  action?: { label: string; href: string; perm: Permission };
  links: Link_[]; dynamic?: Dyn;
};

const asArr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

const SECTIONS: Section[] = [
  { id: "home", label: "Home", Icon: LayoutDashboard, base: ["/dashboard"], perm: "dashboard.view", links: [{ label: "Overview", href: "/dashboard" }] },
  {
    id: "students", label: "Students", Icon: GraduationCap, base: ["/students"], perm: "students.view",
    action: { label: "New group", href: "/students/groups?new=1", perm: "students.manage" },
    links: [
      { label: "All students", href: "/students" },
      { label: "Not in a group", href: "/students?view=ungrouped" },
      { label: "Invitations", href: "/students/invitations" },
      { label: "Join requests", href: "/students/requests" },
      { label: "All groups", href: "/students/groups" },
    ],
    dynamic: {
      title: "Groups", url: "/api/admin/groups", href: (id) => `/students/groups?g=${id}`,
      map: (d) => asArr(d.groups).map((g) => ({ _id: String(g._id), name: String(g.name), meta: String(asArr(g.members).length) })),
    },
  },
  {
    id: "batches", label: "Batches", Icon: Layers, base: ["/batches"], perm: "batches.view",
    action: { label: "New batch", href: "/batches?new=1", perm: "batches.manage" },
    links: [{ label: "All batches", href: "/batches" }],
    dynamic: {
      title: "Your batches", url: "/api/admin/batches", href: (id) => `/batches/${id}`,
      map: (d) => asArr(d.batches).map((b) => ({ _id: String(b._id), name: String(b.name), meta: String(b.studentCount ?? "") })),
    },
  },
  {
    id: "teachers", label: "Teachers", Icon: Users, base: ["/teachers"], perm: "teachers.view",
    action: { label: "Invite teachers", href: "/teachers?invite=1", perm: "teachers.manage" },
    links: [{ label: "All teachers", href: "/teachers" }],
    dynamic: {
      title: "Faculty", url: "/api/admin/teachers", href: (id) => `/teachers/${id}`,
      map: (d) => asArr(d.teachers).map((t) => ({ _id: String(t.userId), name: String(t.name || t.email), meta: asArr(t.advises).length ? "Advisor" : undefined })),
    },
  },
  {
    id: "chat", label: "Chat", Icon: MessageSquare, base: ["/chat"], perm: "chat.use",
    action: { label: "New channel", href: "/chat?new=1", perm: "chat.use" },
    links: [],
    dynamic: {
      title: "Channels", url: "/api/admin/channels", href: (id) => `/chat?c=${id}`,
      map: (d) => asArr(d.channels).map((c) => ({ _id: String(c._id), name: String(c.name), meta: c.kind === "batch" ? "batch" : undefined })),
    },
  },
  {
    id: "settings", label: "Settings", Icon: Settings, base: ["/roles", "/branding", "/email", "/integrations"],
    anyPerm: ["roles.manage", "branding.manage", "email.manage", "integrations.manage"],
    links: [
      { label: "Roles & access", href: "/roles", perm: "roles.manage" },
      { label: "White label", href: "/branding", perm: "branding.manage" },
      { label: "Email & templates", href: "/email", perm: "email.manage" },
      { label: "Integrations", href: "/integrations", perm: "integrations.manage" },
    ],
  },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { me, can } = useAdmin();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const router = useRouter();
  const b = me.branding;

  const sections = useMemo(() => SECTIONS.filter((s) => (s.perm ? can(s.perm) : s.anyPerm?.some(can))), [can]);
  const active = sections.find((s) => s.base.some((p) => pathname === p || pathname.startsWith(p + "/"))) || sections[0];

  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);

  useEffect(() => { try { setPanelOpen(localStorage.getItem("adminPanel") !== "closed"); } catch {} }, []);
  const togglePanel = (v: boolean) => { setPanelOpen(v); try { localStorage.setItem("adminPanel", v ? "open" : "closed"); } catch {} };
  useEffect(() => { setMobileOpen(false); }, [pathname, search]);
  useEffect(() => { setFilter(""); }, [active?.id]);

  const loadItems = useCallback(async () => {
    const dyn = active?.dynamic;
    if (!dyn) return setItems(null);
    try { const { data } = await api.get(dyn.url); setItems(dyn.map(data)); } catch { setItems([]); }
  }, [active]);
  useEffect(() => { setItems(null); loadItems(); }, [loadItems]);
  useEffect(() => {
    const h = () => loadItems();
    window.addEventListener(ADMIN_DATA_CHANGED, h);
    window.addEventListener("admin:batches-changed", h);
    return () => { window.removeEventListener(ADMIN_DATA_CHANGED, h); window.removeEventListener("admin:batches-changed", h); };
  }, [loadItems]);

  const current = search ? `${pathname}?${search}` : pathname;
  const links = (active?.links || []).filter((l) => !l.perm || can(l.perm));
  // Exact match for links with a query; otherwise the longest matching path (ignoring query links)
  const activeHref = useMemo(() => {
    const q = links.find((l) => l.href.includes("?") && current.startsWith(l.href));
    if (q) return q.href;
    if (search && active?.dynamic && current.includes("?")) return "";
    return links.filter((l) => !l.href.includes("?") && (pathname === l.href || pathname.startsWith(l.href + "/")))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href || "";
  }, [links, current, pathname, search, active]);

  const match = (s: string) => !filter.trim() || s.toLowerCase().includes(filter.trim().toLowerCase());
  const onRail = (s: Section) => {
    if (s.id === active?.id) { togglePanel(!panelOpen); return; }
    togglePanel(true);
    router.push(s.links.find((l) => !l.perm || can(l.perm))?.href || s.base[0]);
  };
  const logout = () => { localStorage.removeItem(TOKEN_KEY); router.replace("/login"); };

  const rail = (
    <nav aria-label="Main" className="w-[76px] shrink-0 h-full flex flex-col items-center bg-paper border-r border-line py-3">
      <Link href="/dashboard" title={me.institution.name} className="mb-3 text-char">
        {b?.logoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={b.logoUrl} alt="" className="w-7 h-7 object-contain" />
          : <LogoMark size={28} />}
      </Link>
      <ul className="flex-1 w-full flex flex-col items-center overflow-y-auto [scrollbar-width:none]">
        {sections.map((s) => {
          const on = s.id === active?.id;
          return (
            <li key={s.id} className="w-full px-2">
              <button type="button" onClick={() => onRail(s)} title={s.label} aria-current={on ? "page" : undefined}
                className={`w-full flex flex-col items-center gap-0.5 py-1 transition-colors cursor-pointer ${on ? "text-brand" : "text-stone hover:text-char"}`}>
                <span className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${on ? "bg-brand/10 text-brand" : "hover:bg-paper-2"}`}>
                  <s.Icon size={19} strokeWidth={1.8} />
                </span>
                <span className="font-label text-[10px] tracking-wide">{s.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col items-center gap-1.5 pt-2 border-t border-line w-full">
        <ThemeToggle />
        <button type="button" onClick={logout} title="Sign out" className="w-11 h-11 flex items-center justify-center text-stone hover:text-brand cursor-pointer">
          <LogOut size={18} />
        </button>
        {me.user.profilePicture
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={me.user.profilePicture} alt={me.user.name} title={`${me.user.name} · ${me.role.name}`} referrerPolicy="no-referrer" className="w-9 h-9 border border-line object-cover" />
          : <span title={me.user.name} className="w-9 h-9 border border-line flex items-center justify-center font-label text-sm">{me.user.name[0]}</span>}
      </div>
    </nav>
  );

  const action = active?.action && can(active.action.perm) ? active.action : null;
  const panel = active && (
    <aside aria-label={`${active.label} navigation`} className="w-[248px] shrink-0 h-full flex flex-col bg-paper-2 border-r border-line">
      <div className="h-14 px-4 flex items-center justify-between border-b border-line">
        <div className="min-w-0">
          <h2 className="font-label font-bold text-base leading-tight">{active.label}</h2>
          <p className="text-[11px] text-stone truncate">{me.institution.name}</p>
        </div>
        <div className="flex items-center gap-1">
          {action && (
            <Link href={action.href} title={action.label} className="w-8 h-8 flex items-center justify-center border border-line hover:border-brand hover:text-brand">
              <Plus size={16} />
            </Link>
          )}
          <button type="button" onClick={() => togglePanel(false)} title="Close panel (click the section icon to reopen)" aria-label="Close panel"
            className="w-8 h-8 hidden md:flex items-center justify-center rounded-lg text-stone hover:bg-paper hover:text-char cursor-pointer">
            <PanelLeftClose size={16} />
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close" className="w-8 h-8 flex md:hidden items-center justify-center text-stone cursor-pointer">
            <X size={16} />
          </button>
        </div>
      </div>

      {(active.dynamic || links.length > 4) && (
        <div className="px-3 pt-3">
          <label className="flex items-center gap-2 border border-line bg-paper rounded-lg px-3 py-2 focus-within:border-brand">
            <Search size={14} className="text-stone" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" className="bg-transparent outline-none text-sm w-full" />
          </label>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {links.length > 0 && (
          <ul className="space-y-0.5">
            {links.filter((l) => match(l.label)).map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={`flex items-center justify-between px-2.5 py-2 text-sm rounded-md transition-colors ${
                  activeHref === l.href ? "bg-brand/10 text-brand font-medium" : "text-char hover:bg-paper"}`}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {active.dynamic && (
          <div>
            <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">{active.dynamic.title}</p>
            <ul className="space-y-0.5">
              {items === null && [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse" />)}
              {items?.length === 0 && <li className="px-2.5 py-2 text-xs text-stone">Nothing here yet.</li>}
              {items?.filter((it) => match(it.name)).map((it) => {
                const href = active.dynamic!.href(it._id);
                const on = href.includes("?") ? current === href : pathname.startsWith(href);
                return (
                  <li key={it._id}>
                    <Link href={href} title={it.name} className={`flex items-center gap-2 px-2.5 py-2 text-sm rounded-md transition-colors ${
                      on ? "bg-brand/10 text-brand font-medium" : "text-char hover:bg-paper"}`}>
                      {active.id === "chat" && <MessageSquare size={13} className="shrink-0 opacity-60" />}
                      <span className="truncate flex-1">{it.name}</span>
                      {it.meta && <span className="font-label text-[11px] text-stone">{it.meta}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {!b?.hidePoweredBy && (
        <p className="px-4 py-2.5 border-t border-line font-label text-[10px] uppercase tracking-[0.2em] text-stone">{b?.appName || "Synexis"} · Admin</p>
      )}
    </aside>
  );

  return (
    <div className="app-surface h-[100dvh] w-full flex bg-paper text-char overflow-hidden">
      <div className="hidden md:flex h-full">
        {rail}
        {panelOpen && panel}
      </div>

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {rail}
          {panel}
          <button aria-label="Close menu" className="flex-1 bg-char/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="md:hidden h-14 px-4 flex items-center gap-3 border-b border-line bg-paper-2">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu" className="cursor-pointer"><Menu size={20} /></button>
          <LogoMark size={24} />
          <span className="font-label font-bold">{active?.label}</span>
          <span className="ml-auto text-xs text-stone truncate max-w-[45%]">{me.institution.name}</span>
        </div>
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
