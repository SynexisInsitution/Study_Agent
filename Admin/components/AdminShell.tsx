"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard, Building2, GraduationCap, Layers, Users, MessageSquare, Settings, LogOut, PanelLeftClose, Plus, Search, X, Menu, Sparkles, Pencil, Trash2, Check,
} from "lucide-react";
import api, { TOKEN_KEY } from "@/lib/api";
import { DEPARTMENTS_CHANGED, useAdmin, type Permission } from "@/lib/admin";
import { LogoMark } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";

/** Fire after creating/renaming/deleting groups, batches, teachers or channels so the panel lists refresh. */
export const ADMIN_DATA_CHANGED = "admin:data-changed";
export const refreshPanel = () => window.dispatchEvent(new Event(ADMIN_DATA_CHANGED));

type Item = { _id: string; name: string; meta?: string };
type Dyn = {
  title: string; url: string; map: (data: Record<string, unknown>) => Item[]; href: (id: string) => string; perm?: Permission; icon?: typeof Users;
  /** Optional row actions (shown on hover) */
  renameUrl?: (id: string) => string; deleteUrl?: (id: string) => string; afterDelete?: string;
};
type Link_ = { label: string; href: string; perm?: Permission };
type Section = {
  id: string; label: string; Icon: typeof Users; base: string[]; perm?: Permission; anyPerm?: Permission[];
  action?: { label: string; href: string; perm: Permission; hideForRoles?: string[] }; // Suggested by Claude: hideForRoles
  links: Link_[]; dynamic?: Dyn[];
};

const asArr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

const SECTIONS: Section[] = [
  { id: "home", label: "Home", Icon: LayoutDashboard, base: ["/dashboard"], perm: "dashboard.view", links: [{ label: "Overview", href: "/dashboard" }] },
  {
    id: "departments", label: "Departments", Icon: Building2, base: ["/departments"], perm: "departments.view",
    action: { label: "New department", href: "/departments?new=1", perm: "departments.manage", hideForRoles: ["hod"] },
    links: [{ label: "All departments", href: "/departments" }],
    dynamic: [{
      title: "Departments", url: "/api/admin/departments", href: (id) => `/departments/${id}`,
      map: (d) => asArr(d.departments).map((dep) => ({ _id: String(dep._id), name: String(dep.name), meta: dep.code ? String(dep.code) : String(dep.studentCount ?? "") })),
    }],
  },
  {
    id: "students", label: "Students", Icon: GraduationCap, base: ["/students"], perm: "students.view",
    action: { label: "New batch", href: "/students/groups?new=1", perm: "students.manage" },
    links: [
      { label: "All students", href: "/students" },
      { label: "Not in a batch", href: "/students?view=ungrouped" },
      { label: "Invitations", href: "/students/invitations" },
      { label: "Join requests", href: "/students/requests" }, // Suggested by Claude: FA / HOD approve student join requests here
      { label: "All batches", href: "/students/groups" },
    ],
    dynamic: [{
      title: "Batches", url: "/api/admin/groups", href: (id) => `/students/groups?g=${id}`,
      map: (d) => asArr(d.groups).map((g) => ({ _id: String(g._id), name: String(g.name), meta: String(asArr(g.members).length) })),
    }],
  },
  {
    id: "batches", label: "Classes", Icon: Layers, base: ["/batches"], perm: "batches.view",
    action: { label: "New class", href: "/batches?new=1", perm: "batches.manage" },
    links: [
      { label: "All classes", href: "/batches" },
      { label: "All courses", href: "/batches/courses" },
    ],
    dynamic: [{
      title: "Your classes", url: "/api/admin/batches", href: (id) => `/batches/${id}`,
      map: (d) => asArr(d.batches).map((b) => ({ _id: String(b._id), name: String(b.name), meta: String(b.studentCount ?? "") })),
    }],
  },
  {
    id: "teachers", label: "Teachers", Icon: Users, base: ["/teachers"], perm: "teachers.view",
    action: { label: "Invite teachers", href: "/teachers?invite=1", perm: "teachers.invite" }, // Suggested by Claude: HOD can invite
    links: [{ label: "All teachers", href: "/teachers" }],
    dynamic: [{
      title: "Faculty", url: "/api/admin/teachers", href: (id) => `/teachers/${id}`,
      map: (d) => asArr(d.teachers).map((t) => ({ _id: String(t.userId), name: String(t.name || t.email), meta: asArr(t.advises).length ? "Advisor" : undefined })),
    }],
  },
  {
    id: "chat", label: "Ask AI", Icon: Sparkles, base: ["/chat"], perm: "dashboard.view",
    action: { label: "New question", href: "/chat/ai", perm: "dashboard.view" },
    links: [{ label: "Ask Synexis", href: "/chat/ai" }],
    dynamic: [{
      title: "Recent questions", url: "/api/admin/ai/chats", href: (id) => `/chat/ai?c=${id}`, perm: "dashboard.view", icon: Sparkles,
      renameUrl: (id) => `/api/admin/ai/chats/${id}`, deleteUrl: (id) => `/api/admin/ai/chats/${id}`, afterDelete: "/chat/ai",
      map: (d) => asArr(d.chats).map((c) => ({ _id: String(c._id), name: String(c.title || "New question") })),
    }],
  },
  {
    id: "settings", label: "Settings", Icon: Settings, base: ["/settings", "/roles", "/branding", "/email", "/integrations", "/usage", "/join-code"],
    anyPerm: ["roles.manage", "branding.manage", "email.manage", "integrations.manage", "dashboard.view", "students.view"],
    links: [
      { label: "Profile & theme", href: "/settings" },
      { label: "Usage", href: "/usage", perm: "dashboard.view" },
      { label: "Roles & access", href: "/roles", perm: "roles.manage" },
      { label: "White label", href: "/branding", perm: "branding.manage" },
      { label: "Email & templates", href: "/email", perm: "email.manage" },
      { label: "Integrations", href: "/integrations", perm: "integrations.manage" },
      { label: "Join code & requests", href: "/join-code", perm: "teachers.invite" }, // Suggested by Claude: HOD gets their department code
    ],
  },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { me, can } = useAdmin();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const router = useRouter();
  const b = me.branding;

  const sections = useMemo(
    () => SECTIONS.filter((s) => !(s.id === "departments" && me.role.key === "faculty_advisor") && (s.perm ? can(s.perm) : s.anyPerm?.some(can))),
    [can, me.role.key]
  );
  const active = sections.find((s) => s.base.some((p) => pathname === p || pathname.startsWith(p + "/"))) || sections[0];

  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<(Item[] | null)[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");

  useEffect(() => { try { setPanelOpen(localStorage.getItem("adminPanel") !== "closed"); } catch {} }, []);
  const togglePanel = (v: boolean) => { setPanelOpen(v); try { localStorage.setItem("adminPanel", v ? "open" : "closed"); } catch {} };
  useEffect(() => { setMobileOpen(false); }, [pathname, search]);
  useEffect(() => { setFilter(""); }, [active?.id]);

  const dyns = useMemo(() => (active?.dynamic || []).filter((d) => !d.perm || can(d.perm)), [active, can]);
  const loadItems = useCallback(async () => {
    if (!dyns.length) return setItems([]);
    const lists = await Promise.all(dyns.map((d) => api.get(d.url).then((r) => d.map(r.data)).catch(() => [] as Item[])));
    setItems(lists);
  }, [dyns]);
  useEffect(() => { setItems(dyns.map(() => null)); loadItems(); }, [loadItems, dyns]);
  useEffect(() => {
    const h = () => loadItems();
    window.addEventListener(ADMIN_DATA_CHANGED, h);
    window.addEventListener("admin:batches-changed", h);
    window.addEventListener(DEPARTMENTS_CHANGED, h);
    return () => {
      window.removeEventListener(ADMIN_DATA_CHANGED, h);
      window.removeEventListener("admin:batches-changed", h);
      window.removeEventListener(DEPARTMENTS_CHANGED, h);
    };
  }, [loadItems]);

  const current = search ? `${pathname}?${search}` : pathname;
  const links = (active?.links || []).filter((l) => !l.perm || can(l.perm));
  // Exact match for links with a query; otherwise the longest matching path (ignoring query links)
  const activeHref = useMemo(() => {
    const q = links.find((l) => l.href.includes("?") && current.startsWith(l.href));
    if (q) return q.href;
    if (search && dyns.length && current.includes("?") && !current.startsWith("/students?")) return "";
    return links.filter((l) => !l.href.includes("?") && (pathname === l.href || pathname.startsWith(l.href + "/")))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href || "";
  }, [links, current, pathname, search, dyns]);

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

  const action = active?.action && can(active.action.perm) && !active.action.hideForRoles?.includes(me.role.key) ? active.action : null;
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

      {(dyns.length > 0 || links.length > 4) && (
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

        {dyns.map((dyn, di) => {
          const list = items[di];
          return (
            <div key={dyn.title}>
              <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">{dyn.title}</p>
              <ul className="space-y-0.5">
                {list == null && [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse" />)}
                {list?.length === 0 && <li className="px-2.5 py-2 text-xs text-stone">Nothing here yet.</li>}
                {list?.filter((it) => match(it.name)).map((it) => {
                  const href = dyn.href(it._id);
                  const on = href.includes("?") ? current === href : pathname.startsWith(href);
                  const Icon = dyn.icon || (active.id === "chat" ? MessageSquare : null);
                  const submitRename = async () => {
                    const t = renameVal.trim();
                    setRenaming(null);
                    if (!t || t === it.name || !dyn.renameUrl) return;
                    setItems((all) => all.map((l, li) => (li === di && l ? l.map((x) => (x._id === it._id ? { ...x, name: t } : x)) : l)));
                    try {
                      await api.patch(dyn.renameUrl(it._id), { title: t });
                      window.dispatchEvent(new CustomEvent("admin:item-renamed", { detail: { id: it._id, name: t } }));
                    } catch { loadItems(); }
                  };
                  const remove = async () => {
                    if (!dyn.deleteUrl || !confirm(`Delete “${it.name}”?`)) return;
                    try {
                      await api.delete(dyn.deleteUrl(it._id));
                      setItems((all) => all.map((l, li) => (li === di && l ? l.filter((x) => x._id !== it._id) : l)));
                      if (on && dyn.afterDelete) router.push(dyn.afterDelete);
                    } catch { loadItems(); }
                  };
                  if (renaming === it._id) {
                    return (
                      <li key={it._id} className="flex items-center gap-1 px-1 py-0.5">
                        <input autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} maxLength={120}
                          onBlur={submitRename}
                          onKeyDown={(e) => { if (e.key === "Enter") submitRename(); if (e.key === "Escape") setRenaming(null); }}
                          className="flex-1 min-w-0 px-2 py-1.5 text-sm bg-paper border border-brand rounded-md outline-none" />
                        <button type="button" onMouseDown={(e) => { e.preventDefault(); submitRename(); }} className="p-1.5 text-brand cursor-pointer" aria-label="Save name"><Check size={13} /></button>
                      </li>
                    );
                  }
                  return (
                    <li key={it._id} className={`group/item flex items-center rounded-md transition-colors ${on ? "bg-brand/10" : "hover:bg-paper"}`}>
                      <Link href={href} title={it.name} className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-sm ${on ? "text-brand font-medium" : "text-char"}`}>
                        {Icon && <Icon size={13} className="shrink-0 opacity-60" />}
                        <span className="truncate flex-1">{it.name}</span>
                        {it.meta && <span className="font-label text-[11px] text-stone">{it.meta}</span>}
                      </Link>
                      {(dyn.renameUrl || dyn.deleteUrl) && (
                        <span className="flex items-center pr-1 opacity-0 group-hover/item:opacity-100 focus-within:opacity-100 transition-opacity">
                          {dyn.renameUrl && (
                            <button type="button" onClick={() => { setRenaming(it._id); setRenameVal(it.name); }} title="Rename" aria-label="Rename"
                              className="p-1.5 rounded text-stone hover:text-brand hover:bg-paper-2 cursor-pointer"><Pencil size={12} /></button>
                          )}
                          {dyn.deleteUrl && (
                            <button type="button" onClick={remove} title="Delete" aria-label="Delete"
                              className="p-1.5 rounded text-stone hover:text-red-700 hover:bg-paper-2 cursor-pointer"><Trash2 size={12} /></button>
                          )}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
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
