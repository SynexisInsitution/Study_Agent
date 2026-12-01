"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, School, FileText, Users, ClipboardList, BarChart3, Sparkles, Inbox, Settings,
  LogOut, PanelLeftClose, Plus, Search, X, Menu, CalendarDays,
} from "lucide-react";
import api from "@/lib/axios/api";
import { LogoMark } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";
import { CLASSROOMS_CHANGED } from "./classrooms";
import UploadDocModal, { openUploadDoc } from "./UploadDocModal";
import CreateAssignmentModal, { openCreateAssignment } from "./CreateAssignmentModal";
import { LoadMore, appendPage } from "@/components/ui/Pager";
import CreateHomeworkModal, { openCreateHomework } from "./CreateHomeworkModal";

// ─── Navigation map: rail section → panel links ────────────────────────────
type PanelLink = { label: string; href: string };
type PanelGroup = { title?: string; links: PanelLink[]; dynamic?: "classrooms" | "docs" };
type Section = {
  id: string;
  label: string;
  Icon: typeof LayoutDashboard;
  base: string;
  action?: { label: string; href: string };
  groups: PanelGroup[];
};

const T = "/teacher";

export const SECTIONS: Section[] = [
  {
    id: "home", label: "Home", Icon: LayoutDashboard, base: `${T}`,
    groups: [{ links: [
      { label: "Overview", href: `${T}` },
      { label: "Performance", href: `${T}/home/performance` },
      { label: "Top students", href: `${T}/home/top` },
      { label: "Needs help", href: `${T}/home/needs-help` },
      { label: "Activity", href: `${T}/home/activity` },
    ] }],
  },
  {
    id: "classrooms", label: "Classes", Icon: School, base: `${T}/classrooms`,
    action: { label: "New classroom", href: `${T}/classrooms/new` },
    groups: [
      { links: [{ label: "All classrooms", href: `${T}/classrooms` }, { label: "Archived", href: `${T}/classrooms/archived` }] },
      { title: "Your classrooms", links: [], dynamic: "classrooms" },
    ],
  },
  {
    id: "docs", label: "Docs", Icon: FileText, base: `${T}/docs`,
    action: { label: "Upload doc", href: `${T}/docs/upload` },
    groups: [
      { links: [{ label: "All docs", href: `${T}/docs` }, { label: "Unassigned", href: `${T}/docs/unassigned` }] },
      { title: "Recent docs", links: [], dynamic: "docs" },
    ],
  },
  {
    id: "students", label: "Students", Icon: Users, base: `${T}/students`,
    action: { label: "Invite students", href: `${T}/students/invite` },
    groups: [
      { links: [
        { label: "All students", href: `${T}/students` },
        { label: "Needs help", href: `${T}/students/needs-help` },
        { label: "Inactive", href: `${T}/students/inactive` },
        { label: "Groups", href: `${T}/students/groups` },
        { label: "Join requests", href: `${T}/students/requests` },
        { label: "Compare", href: `${T}/students/compare` },
      ] },
      { title: "By classroom", links: [], dynamic: "classrooms" },
    ],
  },
  {
    id: "assignments", label: "Assign", Icon: ClipboardList, base: `${T}/assignments`,
    action: { label: "New assignment", href: `${T}/assignments/new` },
    groups: [
      { links: [
        { label: "Assignments", href: `${T}/assignments` },
        { label: "Vivas", href: `${T}/vivas` },
      ] },
    ],
  },
  {
    id: "calendar", label: "Calendar", Icon: CalendarDays, base: `${T}/calendar`,
    groups: [{ links: [
      { label: "Month", href: `${T}/calendar` },
      { label: "Agenda", href: `${T}/calendar?view=agenda` },
    ] }],
  },
  {
    id: "settings", label: "Settings", Icon: Settings, base: `${T}/settings`,
    groups: [{ links: [
      { label: "Profile", href: `${T}/settings` },
      { label: "Notifications", href: `${T}/settings/notifications` },
      { label: "Viva defaults", href: `${T}/settings/viva` },
      { label: "Plan & billing", href: `${T}/settings/billing` },
      { label: "Data & account", href: `${T}/settings/account` },
    ] }],
  },
];

export function sectionFor(pathname: string): Section {
  // Legacy doc pages live outside /teacher but belong to the Docs section
  if (pathname.startsWith("/access")) return SECTIONS.find((s) => s.id === "docs")!;
  if (pathname.startsWith("/teacher/vivas")) return SECTIONS.find((s) => s.id === "assignments")!;
  const matches = SECTIONS.filter((s) => s.id !== "home" && pathname.startsWith(s.base));
  return matches.sort((a, b) => b.base.length - a.base.length)[0] || SECTIONS[0];
}

// ─── Panel data (classrooms = StudentGroup for now, docs = UserFile) ───────
type Item = { _id: string; name: string; meta?: string };

const PANEL_LIMIT = 12;
type PanelList = { list: Item[] | null; page: number; pages: number; total: number; loading: boolean };
const emptyList: PanelList = { list: null, page: 0, pages: 1, total: 0, loading: false };

/** Sidebar lists: 12 at a time from the server (infinite scroll), filtered server-side by the panel search. */
function usePanelData(filter: string) {
  const [classrooms, setClassrooms] = useState<PanelList>(emptyList);
  const [docs, setDocs] = useState<PanelList>(emptyList);
  const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(filter.trim()), 300); return () => clearTimeout(t); }, [filter]);

  const loadClassrooms = useCallback((page: number) => {
    setClassrooms((c) => ({ ...c, loading: true }));
    api.get("/api/groups", { params: { page, limit: PANEL_LIMIT, ...(q ? { q } : {}) } })
      .then((r) => {
        const rows: Item[] = (r.data.groups || []).map((g: { _id: string; name: string; memberCount?: number }) => ({ _id: g._id, name: g.name, meta: `${g.memberCount ?? 0}` }));
        setClassrooms((c) => ({ list: appendPage(page, c.list, rows), page, pages: r.data.pagination?.pages ?? 1, total: r.data.pagination?.total ?? rows.length, loading: false }));
      })
      .catch(() => setClassrooms((c) => ({ ...c, list: c.list || [], loading: false })));
  }, [q]);
  const loadDocs = useCallback((page: number) => {
    setDocs((d) => ({ ...d, loading: true }));
    api.get("/api/files", { params: { page, limit: PANEL_LIMIT, ...(q ? { q } : {}) } })
      .then((r) => {
        const rows: Item[] = (r.data.files || []).map((f: { _id: string; fileName: string }) => ({ _id: f._id, name: f.fileName }));
        setDocs((d) => ({ list: appendPage(page, d.list, rows), page, pages: r.data.pagination?.pages ?? 1, total: r.data.pagination?.total ?? rows.length, loading: false }));
      })
      .catch(() => setDocs((d) => ({ ...d, list: d.list || [], loading: false })));
  }, [q]);

  useEffect(() => {
    loadClassrooms(1); loadDocs(1);
    const r = () => loadClassrooms(1);
    window.addEventListener(CLASSROOMS_CHANGED, r);
    return () => window.removeEventListener(CLASSROOMS_CHANGED, r);
  }, [loadClassrooms, loadDocs]);

  return { classrooms, docs, moreClassrooms: () => loadClassrooms(classrooms.page + 1), moreDocs: () => loadDocs(docs.page + 1) };
}

// ─── Shell ─────────────────────────────────────────────────────────────────
export default function TeacherShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || T;
  const router = useRouter();
  const active = useMemo(() => sectionFor(pathname), [pathname]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const { classrooms, docs, moreClassrooms, moreDocs } = usePanelData(filter);
  // Any link to /teacher/docs/upload(?class=id) opens the upload modal instead of a page
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest?.("a");
      const href = a?.getAttribute("href") || "";
      const qs = new URLSearchParams(href.split("?")[1] || "");
      if (href.startsWith("/teacher/docs/upload")) { e.preventDefault(); openUploadDoc(qs.get("class") || undefined); }
      else if (href.startsWith("/teacher/vivas/new")) { e.preventDefault(); openCreateAssignment({ classId: qs.get("class") || undefined, fileId: qs.get("doc") || undefined }); }
      else if (href.startsWith("/teacher/assignments/new")) { e.preventDefault(); openCreateHomework({ classId: qs.get("class") || undefined }); }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  const user = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("user") || "{}"); } catch { return {}; }
  }, []);

  // close the mobile drawer on navigation
  useEffect(() => { setTimeout(() => setMobileOpen(false), 0); }, [pathname]);

  const onRail = (s: Section) => {
    if (s.id === active.id) setPanelOpen((o) => !o);
    else { setPanelOpen(true); router.push(s.base); }
  };

  const logout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    localStorage.removeItem("isNewUser");
    router.push("/login");
  };

  const isActiveLink = (href: string) => pathname === href;
  const q = filter.trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);

  const dynamicItems = (kind: "classrooms" | "docs"): { list: Item[] | null; href: (id: string) => string; state: PanelList; more: () => void } =>
    kind === "classrooms"
      ? { list: classrooms.list, state: classrooms, more: moreClassrooms, href: (id) => (active.id === "students" ? `${T}/students/class/${id}` : `${T}/classrooms/${id}`) }
      : { list: docs.list, state: docs, more: moreDocs, href: (id) => `${T}/docs/${id}` };

  const rail = (
    <nav aria-label="Main" className="w-[76px] shrink-0 h-full flex flex-col items-center bg-paper border-r border-line py-3">
      <Link href={T} aria-label="Synexis home" className="mb-3 text-char"><LogoMark size={28} /></Link>
      <ul className="flex-1 w-full flex flex-col items-center overflow-y-auto [scrollbar-width:none]">
        {SECTIONS.map((s) => {
          const on = s.id === active.id;
          return (
            <li key={s.id} className="w-full px-2">
              <button
                type="button"
                onClick={() => onRail(s)}
                aria-current={on ? "page" : undefined}
                title={s.label}
                className={`w-full flex flex-col items-center gap-0.5 py-1 transition-colors cursor-pointer ${
                  on ? "text-rust" : "text-stone hover:text-char"
                }`}
              >
                <span className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${on ? "bg-rust/10 text-rust" : "hover:bg-paper-2"}`}>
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
        <button type="button" onClick={logout} title="Log out" className="w-11 h-11 flex items-center justify-center text-stone hover:text-rust cursor-pointer">
          <LogOut size={18} />
        </button>
        {user?.profilePicture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.profilePicture} alt={user.name || "Profile"} referrerPolicy="no-referrer" className="w-9 h-9 border border-line object-cover" />
        ) : (
          <span className="w-9 h-9 border border-line flex items-center justify-center font-label text-sm">{(user?.name || "T")[0]}</span>
        )}
      </div>
    </nav>
  );

  const panel = (
    <aside aria-label={`${active.label} navigation`} className="w-[248px] shrink-0 h-full flex flex-col bg-paper-2 border-r border-line">
      <div className="h-14 px-4 flex items-center justify-between border-b border-line">
        <h2 className="font-label font-bold text-base">{active.label === "Assign" ? "Assignments" : active.label === "Classes" ? "Classrooms" : active.label}</h2>
        <div className="flex items-center gap-1">
          {active.action && (
            <Link href={active.action.href} title={active.action.label} className="w-8 h-8 flex items-center justify-center border border-line hover:border-rust hover:text-rust">
              <Plus size={16} />
            </Link>
          )}
          <button type="button" onClick={() => setPanelOpen(false)} title="Close panel (click the section icon to reopen)" aria-label="Close panel"
            className="w-8 h-8 hidden md:flex items-center justify-center rounded-lg text-stone hover:bg-paper hover:text-char cursor-pointer">
            <PanelLeftClose size={16} />
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} title="Close" className="w-8 h-8 flex md:hidden items-center justify-center text-stone cursor-pointer">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="px-3 pt-3">
        <label className="flex items-center gap-2 border border-line bg-paper rounded-lg px-3 py-2 focus-within:border-rust">
          <Search size={14} className="text-stone" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" className="bg-transparent outline-none text-sm w-full" />
        </label>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {active.groups.map((g, gi) => {
          const items = g.dynamic ? dynamicItems(g.dynamic) : null;
          return (
            <div key={gi}>
              {g.title && <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">{g.title}</p>}
              <ul className="space-y-0.5">
                {g.links.filter((l) => match(l.label)).map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className={`flex items-center justify-between px-2.5 py-2 text-sm transition-colors ${
                      isActiveLink(l.href) ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                    }`}>
                      {l.label}
                    </Link>
                  </li>
                ))}
                {items && items.list === null && (
                  [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse" />)
                )}
                {items && items.list?.length === 0 && (
                  <li className="px-2.5 py-2 text-xs text-stone">Nothing here yet.</li>
                )}
                {items?.list?.filter((it) => match(it.name)).map((it) => {
                  const href = items.href(it._id);
                  return (
                    <li key={it._id}>
                      <Link href={href} title={it.name} className={`group flex items-center gap-2 px-2.5 py-2 text-sm transition-colors ${
                        pathname.startsWith(href) ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                      }`}>
                        <span className="truncate flex-1">{it.name}</span>
                        {it.meta && <span className="font-label text-[11px] text-stone">{it.meta}</span>}
                      </Link>
                    </li>
                  );
                })}
                {items && items.state.list && (
                  <li><LoadMore page={items.state.page} pages={items.state.pages} total={items.state.total} loading={items.state.loading} onMore={items.more} /></li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </aside>
  );

  return (
    <div className="app-surface h-[100dvh] w-full flex bg-paper text-char font-sans antialiased overflow-hidden">
      {/* Desktop */}
      <div className="hidden md:flex h-full">
        {rail}
        {panelOpen && panel}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {rail}
          {panel}
          <button aria-label="Close menu" className="flex-1 bg-char/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="md:hidden h-14 px-4 flex items-center gap-3 border-b border-line">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu" className="cursor-pointer"><Menu size={20} /></button>
          <LogoMark size={24} />
          <span className="font-label font-bold">{active.label}</span>
        </div>
        <main className="flex-1 min-h-0 overflow-y-auto">{children}</main>
        <UploadDocModal />
        <CreateAssignmentModal />
        <CreateHomeworkModal />
      </div>
    </div>
  );
}
