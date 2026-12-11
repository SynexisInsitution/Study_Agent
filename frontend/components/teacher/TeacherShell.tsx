"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, School, FileText, Users, ClipboardList, BarChart3, Sparkles, Inbox, Settings,
  LogOut, PanelLeftClose, Plus, Search, X, Menu, CalendarDays, Radio, MessageSquare, Trash2, Pencil, Check,
} from "lucide-react";
import api from "@/lib/axios/api";
import { LogoMark } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";
import { CLASSROOMS_CHANGED } from "./classrooms";
import { useTeacherPolicy, resetTeacherPolicy } from "@/lib/teacherPolicy";
import WorkspaceSwitcher from "./WorkspaceSwitcher";
import UploadDocModal, { openUploadDoc } from "./UploadDocModal";
import CreateAssignmentModal, { openCreateAssignment } from "./CreateAssignmentModal";
import { LoadMore, appendPage } from "@/components/ui/Pager";
import CreateHomeworkModal, { openCreateHomework } from "./CreateHomeworkModal";
import TeacherBell from "./TeacherBell";

// ─── Navigation map: rail section → panel links ────────────────────────────
type PanelLink = { label: string; href: string };
type PanelKind = "classrooms" | "assigned" | "docs" | "recent";
type PanelGroup = { title?: string; links: PanelLink[]; dynamic?: PanelKind };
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
      { links: [{ label: "All classrooms", href: `${T}/classrooms` }, { label: "Assigned classes", href: `${T}/batches` }, { label: "Archived", href: `${T}/classrooms/archived` }] },
      { title: "Your classrooms", links: [], dynamic: "classrooms" },
      { title: "Assigned classes", links: [], dynamic: "assigned" },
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
        { label: "My batches", href: `${T}/students/groups` },
        { label: "Join requests", href: `${T}/students/requests` },
      ] },
      { title: "By classroom", links: [], dynamic: "classrooms" },
      { title: "By class", links: [], dynamic: "assigned" },
    ],
  },
  {
    id: "chat", label: "Chat", Icon: MessageSquare, base: `${T}/chat`,
    groups: [],
  },
  {
    id: "assignments", label: "Assign", Icon: ClipboardList, base: `${T}/assignments`,
    action: { label: "New assignment", href: `${T}/assignments/new` },
    groups: [
      { links: [
        { label: "Assignments", href: `${T}/assignments` },
        { label: "Vivas", href: `${T}/vivas` },
      ] },
      { title: "Recent", links: [], dynamic: "recent" },
    ],
  },
  {
    id: "live", label: "Live", Icon: Radio, base: `${T}/live`,
    groups: [],
  },
  {
    id: "calendar", label: "Calendar", Icon: CalendarDays, base: `${T}/calendar`,
    groups: [], // no side panel — Month / Agenda toggle lives on the page
  },
  {
    id: "settings", label: "Settings", Icon: Settings, base: `${T}/settings`,
    groups: [{ links: [
      { label: "Profile", href: `${T}/settings` },
      { label: "Workspaces", href: `${T}/settings/institution` },
      { label: "Notifications", href: `${T}/settings/notifications` },
      { label: "Usage", href: `${T}/settings/usage` },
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
  if (pathname.startsWith("/teacher/batches")) return SECTIONS.find((s) => s.id === "classrooms")!;
  const matches = SECTIONS.filter((s) => s.id !== "home" && pathname.startsWith(s.base));
  return matches.sort((a, b) => b.base.length - a.base.length)[0] || SECTIONS[0];
}

// ─── Panel data (classrooms = StudentGroup for now, docs = UserFile) ───────
type Item = { _id: string; name: string; meta?: string };

const PANEL_LIMIT = 12;
type PanelList = { list: Item[] | null; page: number; pages: number; total: number; loading: boolean };
const emptyList: PanelList = { list: null, page: 0, pages: 1, total: 0, loading: false };

// Each sidebar list: endpoint + how to turn a row into an item. All use ?page&limit&q (infinite scroll + server search).
const PANEL_SOURCES: Record<PanelKind, { url: string; key: string; map: (x: Record<string, unknown>) => Item }> = {
  classrooms: { url: "/api/groups", key: "groups", map: (g) => ({ _id: String(g._id), name: String(g.name), meta: `${g.memberCount ?? 0}` }) },
  assigned: { url: "/api/teacher/batches", key: "batches", map: (b) => ({ _id: String(b._id), name: String(b.name), meta: `${b.studentCount ?? 0}` }) },
  docs: { url: "/api/teacher/docs", key: "docs", map: (f) => ({ _id: String(f._id), name: String(f.fileName) }) },
  // vivas + written assignments together, newest first; _id carries the kind so the link knows where to go
  recent: { url: "/api/teacher/recent-work", key: "items", map: (x) => ({ _id: `${x.kind}:${x._id}`, name: String(x.title), meta: x.kind === "viva" ? "Viva" : "Written" }) },
};

/** Sidebar lists — only the kinds the open section shows are fetched; 12 at a time, filtered server-side. */
function usePanelData(filter: string, kinds: PanelKind[]) {
  const [lists, setLists] = useState<Record<PanelKind, PanelList>>({ classrooms: emptyList, assigned: emptyList, docs: emptyList, recent: emptyList });
  const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(filter.trim()), 300); return () => clearTimeout(t); }, [filter]);

  const load = useCallback((kind: PanelKind, page: number) => {
    const src = PANEL_SOURCES[kind];
    setLists((L) => ({ ...L, [kind]: { ...L[kind], loading: true } }));
    api.get(src.url, { params: { page, limit: PANEL_LIMIT, ...(q ? { q } : {}) } })
      .then((r) => {
        const rawRows: Item[] = kind === "assigned"
          ? ((r.data.batches || []) as Array<{ _id: string; name: string; studentCount?: number; teaching?: Array<{ classroomId: string; subject?: string | null }> }>).flatMap((b) =>
              (b.teaching || []).map((t) => ({
                _id: `room:${t.classroomId}`,
                name: t.subject ? `${b.name} · ${t.subject}` : b.name,
                meta: `${b.studentCount ?? 0}`,
              }))
            )
          : (r.data[src.key] || []).map(src.map);
        setLists((L) => {
          const merged = appendPage(page, L[kind].list, rawRows);
          const seenIds = new Set<string>();
          const seenNames = new Set<string>();
          const deduped = merged.filter((it) => {
            if (seenIds.has(it._id)) return false;
            seenIds.add(it._id);
            if (kind === "docs") {
              const norm = it.name.trim().toLowerCase();
              if (seenNames.has(norm)) return false;
              seenNames.add(norm);
            }
            return true;
          });
          return { ...L, [kind]: { list: deduped, page, pages: r.data.pagination?.pages ?? 1, total: r.data.pagination?.total ?? deduped.length, loading: false } };
        });
      })
      .catch(() => setLists((L) => ({ ...L, [kind]: { ...L[kind], list: L[kind].list || [], loading: false } })));
  }, [q]);

  const kindsKey = kinds.join(",");
  useEffect(() => {
    kinds.forEach((k) => load(k, 1));
    const r = () => kinds.includes("classrooms") && load("classrooms", 1);
    const d = () => kinds.includes("docs") && load("docs", 1);
    const w = () => kinds.includes("recent") && load("recent", 1); // new / edited viva or assignment
    window.addEventListener(CLASSROOMS_CHANGED, r);
    window.addEventListener("synexis:docs-changed", d);
    window.addEventListener("synexis:assignments-changed", w);
    window.addEventListener("synexis:homework-changed", w);
    return () => {
      window.removeEventListener(CLASSROOMS_CHANGED, r);
      window.removeEventListener("synexis:docs-changed", d);
      window.removeEventListener("synexis:assignments-changed", w);
      window.removeEventListener("synexis:homework-changed", w);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, kindsKey]);

  return { lists, more: (k: PanelKind) => load(k, lists[k].page + 1), reload: (k: PanelKind) => load(k, 1) };
}

// ─── Shell ─────────────────────────────────────────────────────────────────
export default function TeacherShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || T;
  const router = useRouter();
  const active = useMemo(() => sectionFor(pathname), [pathname]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const policy = useTeacherPolicy();
  const panelKinds = useMemo(
    () =>
      policy.loading
        ? []
        : [...new Set(active.groups.map((g) => g.dynamic).filter(Boolean) as PanelKind[])].filter(
            (k) => !(k === "classrooms" && policy.institution) && !(k === "assigned" && !policy.institution)
          ),
    [active, policy.institution, policy.loading]
  );
  const { lists, more, reload } = usePanelData(filter, panelKinds);
  type TeacherChatRow = { chatId: string; title: string; updatedAt?: string };
  const [teacherChats, setTeacherChats] = useState<TeacherChatRow[] | null>(null);
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameChatValue, setRenameChatValue] = useState("");
  const [deleteChatTarget, setDeleteChatTarget] = useState<{ chatId: string; title: string } | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [deleteDocTarget, setDeleteDocTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const confirmDeleteDoc = async () => {
    if (!deleteDocTarget) return;
    setDeletingDoc(true);
    try {
      await api.delete(`/api/files/${deleteDocTarget.id}`);
      reload("docs");
      window.dispatchEvent(new Event("synexis:docs-changed"));
      if (pathname.startsWith(`${T}/docs/${deleteDocTarget.id}`)) router.push(`${T}/docs`);
      setDeleteDocTarget(null);
    } catch {
      // ignore
    } finally {
      setDeletingDoc(false);
    }
  };

  const loadTeacherChats = useCallback(() => {
    api.get("/api/chats")
      .then((r) => setTeacherChats(r.data.chats || []))
      .catch(() => setTeacherChats([]));
  }, []);

  useEffect(() => {
    if (active.id === "chat") loadTeacherChats();
  }, [active.id, pathname, loadTeacherChats]);

  const submitTeacherRename = async (chatId: string) => {
    const trimmed = renameChatValue.trim();
    setRenamingChatId(null);
    setRenameChatValue("");
    if (!trimmed) return;
    try {
      const { data } = await api.patch(`/api/chat/${chatId}/title`, { title: trimmed });
      if (data?.success) {
        setTeacherChats((prev) => (prev ? prev.map((c) => (c.chatId === chatId ? { ...c, title: data.title } : c)) : prev));
      }
    } catch {
      // ignore
    }
  };

  const confirmDeleteTeacherChat = async () => {
    if (!deleteChatTarget) return;
    setDeletingChat(true);
    try {
      await api.delete(`/api/chat/${deleteChatTarget.chatId}`);
      setTeacherChats((prev) => (prev ? prev.filter((c) => c.chatId !== deleteChatTarget.chatId) : prev));
      if (pathname === `${T}/chat/${deleteChatTarget.chatId}`) router.push(`${T}/chat`);
      setDeleteChatTarget(null);
    } catch {
      // ignore
    } finally {
      setDeletingChat(false);
    }
  };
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
    if (s.id === active.id) {
      if (s.groups.length > 0 || s.id === "chat") setPanelOpen((o) => !o);
      else router.push(s.base);
    } else {
      setPanelOpen(true);
      router.push(s.base);
    }
  };

  const logout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    localStorage.removeItem("isNewUser");
    resetTeacherPolicy();
    router.push("/login");
  };

  // Institution teachers: role-based actions + the institution's white label
  const brand = policy.branding;
  useEffect(() => {
    const root = document.documentElement.style;
    let userAccent: string | null = null;
    try { userAccent = localStorage.getItem("accent"); } catch {}
    const raw = (brand?.primaryColor || "").trim().toLowerCase();
    const isLegacyOrange = ["#c4622d", "#e07a3f", "#b25624"].includes(raw);
    if (brand?.appName) document.title = brand.appName;
    if (!userAccent && raw && !isLegacyOrange) {
      root.setProperty("--color-rust", brand!.primaryColor!);
      root.setProperty("--color-rust-dark", `color-mix(in srgb, ${brand!.primaryColor!} 82%, black)`);
    } else {
      root.removeProperty("--color-rust");
      root.removeProperty("--color-rust-dark");
    }
    return () => { root.removeProperty("--color-rust"); root.removeProperty("--color-rust-dark"); };
  }, [brand?.primaryColor, brand?.appName]);
  const sectionAction = (s: Section) => (s.id === "classrooms" && !policy.can("classrooms.create")) || (s.action?.href === `${T}/students/invite` && !policy.independent) ? undefined : s.action;

  const activeHref = useMemo(() => {
    const hrefs = active.groups.flatMap((g) => g.links.map((l) => l.href));
    return hrefs.filter((h) => pathname === h || pathname.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0] || "";
  }, [active, pathname]);
  const isActiveLink = (href: string) => href === activeHref;
  const q = filter.trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);

  const PANEL_HREF: Record<PanelKind, (id: string) => string> = {
    classrooms: (id) => (active.id === "students" ? `${T}/students/class/${id}` : `${T}/classrooms/${id}`),
    assigned: (key) => { const [kind, id] = key.split(":"); return kind === "batch" ? `${T}/batches/${id}` : `${T}/classrooms/${id}`; },
    docs: (id) => `${T}/docs/${id}`,
    recent: (key) => { const [kind, id] = key.split(":"); return kind === "viva" ? `${T}/vivas/results/${id}` : `${T}/assignments/${id}`; },
  };
  const dynamicItems = (kind: PanelKind): { list: Item[] | null; href: (id: string) => string; state: PanelList; more: () => void } =>
    ({ list: lists[kind].list, state: lists[kind], more: () => more(kind), href: PANEL_HREF[kind] });

  const rail = (
    <nav aria-label="Main" className="w-[76px] shrink-0 h-full flex flex-col items-center bg-paper border-r border-line py-3">
      <Link href={T} aria-label={brand?.appName || "Synexis home"} title={policy.institution ? `${policy.institution.name}` : undefined} className="mb-3 text-char">
        {brand?.logoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={brand.logoUrl} alt="" className="w-7 h-7 object-contain" />
          : <LogoMark size={28} />}
      </Link>
      <ul className="flex-1 w-full flex flex-col items-center overflow-y-auto [scrollbar-width:none]">
        {SECTIONS.map((s) => {
          const on = s.id === active.id;
          const isDirectLink = s.groups.length === 0 && s.id !== "chat";
          const cls = `w-full flex flex-col items-center gap-0.5 py-1 transition-colors cursor-pointer ${
            on ? "text-rust" : "text-stone hover:text-char"
          }`;
          const inner = (
            <>
              <span className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${on ? "bg-rust/10 text-rust" : "hover:bg-paper-2"}`}>
                <s.Icon size={19} strokeWidth={1.8} />
              </span>
              <span className="font-label text-[10px] tracking-wide">{s.label}</span>
            </>
          );
          return (
            <li key={s.id} className="w-full px-2">
              {isDirectLink ? (
                <Link href={s.base} aria-current={on ? "page" : undefined} title={s.label} className={cls}>
                  {inner}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => onRail(s)}
                  aria-current={on ? "page" : undefined}
                  title={s.label}
                  className={cls}
                >
                  {inner}
                </button>
              )}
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
          <img loading="lazy" decoding="async" src={user.profilePicture} alt={user.name || "Profile"} referrerPolicy="no-referrer" className="w-9 h-9 border border-line object-cover" />
        ) : (
          <span className="w-9 h-9 border border-line flex items-center justify-center font-label text-sm">{(user?.name || "T")[0]}</span>
        )}
      </div>
    </nav>
  );

  const panel = (
    <aside aria-label={`${active.label} navigation`} className="w-[248px] shrink-0 h-full flex flex-col bg-paper-2 border-r border-line">
      <div className="relative z-50 pb-3 border-b border-line"><WorkspaceSwitcher /></div>
      <div className="h-14 px-4 flex items-center justify-between border-b border-line">
        <h2 className="font-label font-bold text-base">{active.label === "Assign" ? "Assignments" : active.label === "Classes" ? "Classrooms" : active.label}</h2>
        <div className="flex items-center gap-1">
          {sectionAction(active) && (
            <Link href={sectionAction(active)!.href} title={sectionAction(active)!.label} className="w-8 h-8 flex items-center justify-center border border-line hover:border-rust hover:text-rust">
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
        {active.id === "chat" ? (
          <>
            <div className="px-1 space-y-1.5">
              <button
                type="button"
                onClick={() => { setMobileOpen(false); router.push(`${T}/chat/chat-${Date.now()}`); }}
                className="w-full font-label text-xs rounded-lg bg-rust text-white px-3 py-2 inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
              >
                <Plus size={14} /> New Chat
              </button>
              <Link
                href={`${T}/chat`}
                className={`flex items-center justify-between px-2.5 py-2 text-sm transition-colors ${
                  pathname === `${T}/chat` ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                }`}
              >
                All insights &amp; chats
              </Link>
            </div>

            <div>
              <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">Recent Chats</p>
              <ul className="space-y-0.5">
                {teacherChats === null && [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse rounded" />)}
                {teacherChats?.length === 0 && <li className="px-2.5 py-2 text-xs text-stone">No chats yet.</li>}
                {teacherChats?.filter((c) => match(c.title || "New Chat")).map((c) => {
                  const href = `${T}/chat/${c.chatId}`;
                  const activeChat = pathname === href;
                  return (
                    <li key={c.chatId} className="group/chat flex items-center gap-1 rounded-md hover:bg-paper pr-1">
                      {renamingChatId === c.chatId ? (
                        <div className="flex items-center gap-1 flex-1 min-w-0 py-0.5 px-1">
                          <input
                            value={renameChatValue}
                            onChange={(e) => setRenameChatValue(e.target.value)}
                            onBlur={() => submitTeacherRename(c.chatId)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") submitTeacherRename(c.chatId);
                              if (e.key === "Escape") { setRenamingChatId(null); setRenameChatValue(""); }
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2 py-1 text-xs bg-paper border border-rust rounded outline-none"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); submitTeacherRename(c.chatId); }}
                            className="p-1 text-[#2f6f6a] cursor-pointer"
                          >
                            <Check size={12} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <Link
                            href={href}
                            className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-md ${
                              activeChat ? "bg-rust/10 text-rust font-medium" : "text-char"
                            }`}
                          >
                            <MessageSquare size={12} className="shrink-0 opacity-70" />
                            <span className="truncate">{c.title || "New Chat"}</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => { setRenamingChatId(c.chatId); setRenameChatValue(c.title || "New Chat"); }}
                            title="Rename chat"
                            className="opacity-0 group-hover/chat:opacity-100 p-1 text-stone hover:text-rust cursor-pointer"
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteChatTarget({ chatId: c.chatId, title: c.title || "New Chat" })}
                            title="Delete chat"
                            className="opacity-0 group-hover/chat:opacity-100 p-1 text-stone hover:text-rust cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : (
        active.groups.map((g, gi) => {
          if (g.dynamic === "classrooms" && policy.institution) return null;
          if (g.dynamic === "assigned" && !policy.institution) return null;
          const items = g.dynamic ? dynamicItems(g.dynamic) : null;
          return (
            <div key={gi}>
              {g.title && <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">{g.title}</p>}
              <ul className="space-y-0.5">
                {g.links.filter((l) => match(l.label) && (l.href !== `${T}/batches` || !policy.independent) && (l.href !== `${T}/students/requests` || policy.independent) && (l.href !== `${T}/students/groups` || policy.independent || policy.can("groups.manage"))).map((l) => (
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
                    <li key={it._id} className="group/item flex items-center gap-1 rounded-md hover:bg-paper pr-1">
                      <Link href={href} title={it.name} className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-sm transition-colors ${
                        pathname.startsWith(href) ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char rounded-md"
                      }`}>
                        <span className="truncate flex-1">{it.name}</span>
                        {it.meta && <span className="font-label text-[11px] text-stone">{it.meta}</span>}
                      </Link>
                      {g.dynamic === "docs" && (
                        <button
                          type="button"
                          onClick={() => setDeleteDocTarget({ id: it._id, name: it.name })}
                          title="Delete doc"
                          className="opacity-0 group-hover/item:opacity-100 p-1 text-stone hover:text-rust cursor-pointer shrink-0"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </li>
                  );
                })}
                {items && items.state.list && (
                  <li><LoadMore page={items.state.page} pages={items.state.pages} total={items.state.total} loading={items.state.loading} onMore={items.more} /></li>
                )}
              </ul>
            </div>
          );
        })
        )}
      </div>
    </aside>
  );

  return (
    <div className="app-surface h-[100dvh] w-full flex bg-paper text-char font-sans antialiased overflow-hidden">
      {/* Desktop */}
      <div className="hidden md:flex h-full">
        {rail}
        {panelOpen && (active.groups.length > 0 || active.id === "chat") && panel}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {rail}
          {(active.groups.length > 0 || active.id === "chat") && panel}
          <button aria-label="Close menu" className="flex-1 bg-char/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="relative z-40 h-14 px-4 md:px-6 flex items-center justify-between border-b border-line bg-paper-2/80 backdrop-blur shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu" className="md:hidden cursor-pointer"><Menu size={20} /></button>
            <span className="font-label text-xs uppercase tracking-[0.18em] text-stone truncate">
              {policy.institution?.name || "Teacher"} · {active.label}
            </span>
          </div>
          <TeacherBell />
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{children}</main>
        <UploadDocModal />
        <CreateAssignmentModal />
        <CreateHomeworkModal />
      </div>

      {deleteChatTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => !deletingChat && setDeleteChatTarget(null)}
        >
          <div className="card w-full max-w-sm p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0">
                  <Trash2 size={16} />
                </span>
                <div>
                  <h3 className="font-semibold text-sm">Delete chat?</h3>
                  <p className="text-xs text-stone mt-0.5">
                    &ldquo;{deleteChatTarget.title}&rdquo; and all its messages will be permanently deleted.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => setDeleteChatTarget(null)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => setDeleteChatTarget(null)}
                className="font-label text-xs rounded-lg border border-line bg-paper px-3.5 py-2 hover:border-char cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChat}
                onClick={confirmDeleteTeacherChat}
                className="font-label text-xs rounded-lg bg-rust text-white px-3.5 py-2 hover:opacity-90 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {deletingChat ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteDocTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => !deletingDoc && setDeleteDocTarget(null)}
        >
          <div className="card w-full max-w-sm p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0">
                  <Trash2 size={16} />
                </span>
                <div>
                  <h3 className="font-semibold text-sm">Delete doc?</h3>
                  <p className="text-xs text-stone mt-0.5">
                    &ldquo;{deleteDocTarget.name}&rdquo; and its sections will be permanently deleted.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingDoc}
                onClick={() => setDeleteDocTarget(null)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingDoc}
                onClick={() => setDeleteDocTarget(null)}
                className="font-label text-xs rounded-lg border border-line bg-paper px-3.5 py-2 hover:border-char cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingDoc}
                onClick={confirmDeleteDoc}
                className="font-label text-xs rounded-lg bg-rust text-white px-3.5 py-2 hover:opacity-90 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {deletingDoc ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
