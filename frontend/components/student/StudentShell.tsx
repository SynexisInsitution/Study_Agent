"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, School, FileText, Award, CalendarDays, Bell, Check, X, CheckCheck,
  LogOut, PanelLeftClose, Search, Menu, Mail, UserMinus, Mic, MessageSquare, Plus,
  BookOpen, ChevronRight, ChevronDown, Pencil, Trash2, Settings,
} from "lucide-react";
import api from "@/lib/axios/api";
import { LogoMark, Loader } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";

export const STUDENT_CHANGED = "synexis:student-changed";

type PanelLink = { label: string; href: string };
type PanelKind = "classrooms" | "docs";
type PanelGroup = { title?: string; links: PanelLink[]; dynamic?: PanelKind };
type Section = {
  id: string;
  label: string;
  Icon: typeof LayoutDashboard;
  base: string;
  groups: PanelGroup[];
};

const S = "/student";

export const STUDENT_SECTIONS: Section[] = [
  {
    id: "overview",
    label: "Overview",
    Icon: LayoutDashboard,
    base: S,
    groups: [
      {
        links: [
          { label: "Overview", href: S },
          { label: "All classes", href: `${S}/classrooms` },
          { label: "All assignments", href: `${S}/assignments` },
          { label: "All marks", href: `${S}/results` },
        ],
      },
    ],
  },
  {
    id: "classrooms",
    label: "Classes",
    Icon: School,
    base: `${S}/classrooms`,
    groups: [
      { links: [{ label: "All classes", href: `${S}/classrooms` }] },
      { title: "Your classes", links: [], dynamic: "classrooms" },
    ],
  },
  {
    id: "chat",
    label: "Chat",
    Icon: MessageSquare,
    base: `${S}/chat`,
    groups: [],
  },
  {
    id: "docs",
    label: "Docs",
    Icon: FileText,
    base: `${S}/docs`,
    groups: [
      { links: [{ label: "All assigned docs", href: `${S}/docs` }] },
      { title: "Assigned docs", links: [], dynamic: "docs" },
    ],
  },
  {
    id: "results",
    label: "Results",
    Icon: Award,
    base: `${S}/results`,
    groups: [
      {
        links: [
          { label: "All marks & results", href: `${S}/results` },
          { label: "Assignments", href: `${S}/assignments` },
        ],
      },
    ],
  },
  {
    id: "calendar",
    label: "Calendar",
    Icon: CalendarDays,
    base: `${S}/calendar`,
    groups: [],
  },
  {
    id: "settings",
    label: "Settings",
    Icon: Settings,
    base: `${S}/settings`,
    groups: [],
  },
];

function sectionFor(pathname: string): Section {
  if (pathname.startsWith(`${S}/assignments`)) return STUDENT_SECTIONS[0];
  const matches = STUDENT_SECTIONS.filter((sec) => sec.id !== "overview" && pathname.startsWith(sec.base));
  return matches.sort((a, b) => b.base.length - a.base.length)[0] || STUDENT_SECTIONS[0];
}

type ModalSection = { _id: string; title: string; pageStart: number; pageEnd: number; mode?: "assign" | "full" | "see"; parseStatus?: string; topics?: string[] };
type Item = { _id: string; name: string; meta?: string; sections?: ModalSection[] };
type ChatRow = { chatId: string; title: string; updatedAt: string; fileId?: string; fileName?: string; sectionTitle?: string };
type Note = {
  _id: string;
  type: string;
  title: string;
  body: string;
  actorName: string;
  status: "pending" | "accepted" | "declined" | null;
  read: boolean;
  createdAt: string;
  link?: string;
  data: { groupId?: string; groupName?: string; fileId?: string; homeworkId?: string; assignmentId?: string };
};

// Where clicking a notification takes the student (works for old notifications too).
const noteHref = (n: Note): string | null => {
  switch (n.type) {
    case "homework_assigned":
    case "viva_assigned": return "/student/assignments";
    case "doc_assigned": return n.data?.groupId ? `/student/classrooms/${n.data.groupId}` : "/student/docs";
    case "class_invite":
    case "class_removed": return "/student/classrooms";
    default: return n.link || null;
  }
};

const ICON: Record<string, { I: typeof Bell; cls: string }> = {
  class_invite: { I: Mail, cls: "bg-rust/10 text-rust" },
  class_removed: { I: UserMinus, cls: "bg-line text-stone" },
  doc_assigned: { I: FileText, cls: "bg-[#2f6f6a]/10 text-[#2f6f6a]" },
  viva_assigned: { I: Mic, cls: "bg-[#6b5ca5]/10 text-[#6b5ca5]" },
  homework_assigned: { I: FileText, cls: "bg-rust/10 text-rust" },
  homework_graded: { I: Check, cls: "bg-[#2f6f6a]/10 text-[#2f6f6a]" },
};

const ago = (d: string) => {
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 6e4);
  return m < 60 ? `${Math.max(1, m)}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};

export default function StudentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || S;
  const router = useRouter();
  const active = useMemo(() => sectionFor(pathname), [pathname]);

  const [panelOpen, setPanelOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [classes, setClasses] = useState<Item[] | null>(null);
  const [docs, setDocs] = useState<Item[] | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [expandedBooks, setExpandedBooks] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ chatId: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sectionModal, setSectionModal] = useState<{ fileId: string; fileName: string } | null>(null);
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const [modalSections, setModalSections] = useState<ModalSection[]>([]);
  const [modalLoading, setModalLoading] = useState(false);

  const [notes, setNotes] = useState<Note[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [busyNote, setBusyNote] = useState<string | null>(null);
  const bellRef = useRef<HTMLDivElement>(null);

  const user = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("user") || "{}"); } catch { return {}; }
  }, []);

  const loadSidebar = useCallback(() => {
    api.get("/api/student/classrooms")
      .then((r) => {
        type C = { _id: string; name: string; docs?: unknown[]; pipelineId?: string | null; round?: number | null };
        // Rounds of the same class collapse into one entry: name of the first round,
        // link to the furthest round the student has reached.
        const list: C[] = r.data.classrooms || [];
        const byPipe = new Map<string, C[]>();
        const rows: { _id: string; name: string; meta: string }[] = [];
        for (const c of list) {
          if (!c.pipelineId) { rows.push({ _id: c._id, name: c.name, meta: `${(c.docs || []).length}d` }); continue; }
          if (!byPipe.has(c.pipelineId)) byPipe.set(c.pipelineId, []);
          byPipe.get(c.pipelineId)!.push(c);
        }
        for (const rs of byPipe.values()) {
          rs.sort((a, b) => (a.round || 1) - (b.round || 1));
          const last = rs[rs.length - 1];
          rows.push({ _id: last._id, name: rs[0].name, meta: rs.length > 1 ? `R${last.round}` : `${(last.docs || []).length}d` });
        }
        setClasses(rows);
      })
      .catch(() => setClasses([]));
    api.get("/api/student/docs")
      .then((r) => {
        const seenIds = new Set<string>();
        const seenNames = new Set<string>();
        const mapped = (r.data.docs || [])
          .map((d: { _id: string; fileName: string; sections?: ModalSection[] }) => {
            const parsed = (d.sections || []).filter((s) => s.parseStatus === "parsed" && (s.topics || []).length > 0);
            return {
              _id: d._id,
              name: d.fileName,
              meta: `${parsed.length}s`,
              sections: parsed,
            };
          })
          .filter((d: Item) => {
            if ((d.sections || []).length === 0) return false;
            if (seenIds.has(d._id)) return false;
            seenIds.add(d._id);
            const norm = d.name.trim().toLowerCase();
            if (seenNames.has(norm)) return false;
            seenNames.add(norm);
            return true;
          });
        setDocs(mapped);
      })
      .catch(() => setDocs([]));
    api.get("/api/chats")
      .then((r) => setChats(r.data.chats || []))
      .catch(() => setChats([]));
    loadNotes();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Only notifications change on their own; classes/docs/chats refresh on events.
  function loadNotes() {
    api.get("/api/notifications")
      .then((r) => { setNotes(r.data.items || []); setUnread(r.data.unread || 0); })
      .catch(() => setNotes([]));
  }

  useEffect(() => {
    loadSidebar();
    const h = () => loadSidebar();
    window.addEventListener(STUDENT_CHANGED, h);
    window.addEventListener("chatOpened", h);
    window.addEventListener("chatTitleUpdated", h);
    window.addEventListener("sidebarRefresh", h);
    // Poll just notifications, every 60s, and only while the tab is visible
    // (was 4 requests every 30s, even in background tabs).
    const t = setInterval(() => { if (!document.hidden) loadNotes(); }, 60000);
    const onVisible = () => { if (!document.hidden) loadNotes(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(STUDENT_CHANGED, h);
      window.removeEventListener("chatOpened", h);
      window.removeEventListener("chatTitleUpdated", h);
      window.removeEventListener("sidebarRefresh", h);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(t);
    };
  }, [loadSidebar]);

  useEffect(() => { setTimeout(() => setMobileOpen(false), 0); }, [pathname]);

  useEffect(() => {
    if (!bellOpen) return;
    const close = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [bellOpen]);

  const respond = async (n: Note, accept: boolean) => {
    setBusyNote(n._id);
    try {
      await api.post(`/api/notifications/${n._id}/respond`, { accept });
      loadSidebar();
      window.dispatchEvent(new Event(STUDENT_CHANGED));
    } finally {
      setBusyNote(null);
    }
  };
  const readAll = async () => { await api.post("/api/notifications/read-all"); loadSidebar(); };
  const markRead = (n: Note) => { if (!n.read) api.post(`/api/notifications/${n._id}/read`).then(loadSidebar); };

  const onRail = (sec: Section) => {
    if (sec.id === active.id) setPanelOpen((o) => !o);
    else { setPanelOpen(true); router.push(sec.base); }
  };

  const logout = () => {
    ["authToken", "user", "isNewUser"].forEach((k) => localStorage.removeItem(k));
    router.push("/login");
  };

  const activeHref = useMemo(() => {
    const hrefs = active.groups.flatMap((g) => g.links.map((l) => l.href));
    return hrefs.filter((h) => pathname === h || (h !== S && pathname.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0] || "";
  }, [active, pathname]);

  const q = filter.trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);

  const toggleBook = (id: string) => {
    setExpandedBooks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startSectionChat = (fileId: string, fileName: string, s: ModalSection) => {
    const params = new URLSearchParams({
      fileId,
      fileName,
      sectionId: s._id,
      sectionTitle: s.title,
      pageStart: String(s.pageStart),
      pageEnd: String(s.pageEnd),
    });
    setSectionModal(null);
    setMobileOpen(false);
    router.push(`${S}/chat/chat-${Date.now()}?${params.toString()}`);
  };

  const startBookChat = (fileId: string, fileName: string) => {
    const params = new URLSearchParams({ fileId, fileName });
    setSectionModal(null);
    setMobileOpen(false);
    router.push(`${S}/chat/chat-${Date.now()}?${params.toString()}`);
  };

  const openBookChatPicker = (fileId: string, fileName: string) => {
    const doc = (docs || []).find((d) => d._id === fileId);
    const secs = (doc?.sections || []).filter((s) => s.parseStatus === "parsed" && (s.topics || []).length > 0);
    setModalLoading(false);
    setModalSections(secs);
    setSectionModal({ fileId, fileName });
  };

  const submitRename = async (chatId: string) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    setRenameValue("");
    if (!trimmed) return;
    try {
      const { data } = await api.patch(`/api/chat/${chatId}/title`, { title: trimmed });
      if (data?.success) {
        setChats((prev) => (prev || []).map((c) => (c.chatId === chatId ? { ...c, title: data.title } : c)));
      }
    } catch {}
  };

  const confirmDeleteChat = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/api/chat/${deleteTarget.chatId}`);
      if (data?.success) {
        setChats((prev) => (prev || []).filter((c) => c.chatId !== deleteTarget.chatId));
        if (pathname === `${S}/chat/${deleteTarget.chatId}`) router.push(`${S}/chat`);
        setDeleteTarget(null);
      }
    } catch {
    } finally {
      setDeleting(false);
    }
  };

  const rail = (
    <nav aria-label="Student navigation" className="w-[76px] shrink-0 h-full flex flex-col items-center bg-paper border-r border-line py-3">
      <Link href={S} aria-label="Synexis student home" className="mb-3 text-char"><LogoMark size={28} /></Link>
      <ul className="flex-1 w-full flex flex-col items-center overflow-y-auto [scrollbar-width:none]">
        {STUDENT_SECTIONS.map((s) => {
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
          <img loading="lazy" decoding="async" src={user.profilePicture} alt={user.name || "Profile"} referrerPolicy="no-referrer" className="w-9 h-9 border border-line object-cover rounded-md" />
        ) : (
          <span className="w-9 h-9 border border-line rounded-md flex items-center justify-center font-label text-sm">{(user?.name || "S")[0]}</span>
        )}
      </div>
    </nav>
  );

  const panel = (
    <aside aria-label={`${active.label} navigation`} className="w-[248px] shrink-0 h-full flex flex-col bg-paper-2 border-r border-line">
      <div className="h-14 px-4 flex items-center justify-between border-b border-line">
        <h2 className="font-label font-bold text-base">{active.label}</h2>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPanelOpen(false)} title="Close panel" aria-label="Close panel"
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
                onClick={() => { setMobileOpen(false); setBookPickerOpen(true); }}
                className="w-full font-label text-xs rounded-lg bg-rust text-white px-3 py-2 inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
              >
                <Plus size={14} /> Create Chat
              </button>
              <Link
                href={`${S}/chat`}
                className={`flex items-center justify-between px-2.5 py-2 text-sm transition-colors ${
                  pathname === `${S}/chat` ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                }`}
              >
                All books &amp; chats
              </Link>
            </div>

            <div>
              <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">Books &amp; Chats</p>
              <ul className="space-y-1">
                {docs === null && [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse rounded" />)}
                {docs?.length === 0 && <li className="px-2.5 py-2 text-xs text-stone">No assigned books yet.</li>}
                {docs?.filter((d) => {
                  const bookChats = (chats || []).filter((c) => c.fileId === d._id);
                  return match(d.name) || bookChats.some((c) => match(c.title || ""));
                }).map((d) => {
                  const bookChats = (chats || []).filter((c) => c.fileId === d._id && match(c.title || ""));
                  const isExp = expandedBooks.has(d._id) || (!!q && bookChats.length > 0);
                  return (
                    <li key={d._id} className="space-y-0.5">
                      <div className="group flex items-center gap-1 px-1.5 py-1.5 rounded-md hover:bg-paper">
                        <button
                          type="button"
                          onClick={() => toggleBook(d._id)}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                          title={d.name}
                        >
                          {isExp ? <ChevronDown size={13} className="text-stone shrink-0" /> : <ChevronRight size={13} className="text-stone shrink-0" />}
                          <BookOpen size={14} className="text-[#2f6f6a] shrink-0" />
                          <span className="text-sm truncate flex-1">{d.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startBookChat(d._id, d.name)}
                          title={`New chat in ${d.name}`}
                          className="w-6 h-6 rounded flex items-center justify-center text-stone hover:text-rust hover:bg-rust/10 cursor-pointer shrink-0"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                      {isExp && (
                        <ul className="pl-5 space-y-0.5 border-l border-line ml-3">
                          {bookChats.length === 0 ? (
                            <li className="px-2 py-1 text-[11px] text-stone">No chats yet</li>
                          ) : (
                            bookChats.map((c) => {
                              const href = `${S}/chat/${c.chatId}`;
                              const activeChat = pathname === href;
                              return (
                                <li key={c.chatId} className="group/chat flex items-center gap-1 rounded-md hover:bg-paper pr-1">
                                  {renamingId === c.chatId ? (
                                    <div className="flex items-center gap-1 flex-1 min-w-0 py-0.5">
                                      <input
                                        value={renameValue}
                                        onChange={(e) => setRenameValue(e.target.value)}
                                        onBlur={() => submitRename(c.chatId)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") submitRename(c.chatId);
                                          if (e.key === "Escape") { setRenamingId(null); setRenameValue(""); }
                                        }}
                                        autoFocus
                                        className="flex-1 min-w-0 px-2 py-1 text-xs bg-paper border border-rust rounded outline-none"
                                      />
                                      <button
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => submitRename(c.chatId)}
                                        title="Save"
                                        className="p-1 text-[#2f6f6a] hover:bg-[#2f6f6a]/10 rounded cursor-pointer shrink-0"
                                      >
                                        <Check size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => { setRenamingId(null); setRenameValue(""); }}
                                        title="Cancel"
                                        className="p-1 text-stone hover:text-char rounded cursor-pointer shrink-0"
                                      >
                                        <X size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <Link
                                        href={c.fileId ? `${href}?${new URLSearchParams({ fileId: c.fileId, ...(d.name ? { fileName: d.name } : {}) }).toString()}` : href}
                                        title={c.title || "New Chat"}
                                        className={`flex-1 min-w-0 flex items-center gap-1.5 px-2 py-1.5 text-xs rounded-md transition-colors ${
                                          activeChat ? "bg-rust/10 text-rust font-medium" : "text-char"
                                        }`}
                                      >
                                        <MessageSquare size={12} className="shrink-0 opacity-70" />
                                        <span className="truncate">{c.title || "New Chat"}</span>
                                      </Link>
                                      <button
                                        type="button"
                                        onClick={() => { setRenamingId(c.chatId); setRenameValue(c.title || ""); }}
                                        title="Rename"
                                        className="opacity-0 group-hover/chat:opacity-100 p-1 text-stone hover:text-char cursor-pointer"
                                      >
                                        <Pencil size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget({ chatId: c.chatId, title: c.title || "New Chat" })}
                                        title="Delete"
                                        className="opacity-0 group-hover/chat:opacity-100 p-1 text-stone hover:text-rust cursor-pointer"
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    </>
                                  )}
                                </li>
                              );
                            })
                          )}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            {(() => {
              const general = (chats || []).filter((c) => !c.fileId && match(c.title || ""));
              if (general.length === 0) return null;
              return (
                <div>
                  <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">General Chats</p>
                  <ul className="space-y-0.5">
                    {general.map((c) => {
                      const href = `${S}/chat/${c.chatId}`;
                      const activeChat = pathname === href;
                      return (
                        <li key={c.chatId} className="group/chat flex items-center gap-1 rounded-md hover:bg-paper pr-1">
                          {renamingId === c.chatId ? (
                            <div className="flex items-center gap-1 flex-1 min-w-0 py-0.5 px-1">
                              <input
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={() => submitRename(c.chatId)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") submitRename(c.chatId);
                                  if (e.key === "Escape") { setRenamingId(null); setRenameValue(""); }
                                }}
                                autoFocus
                                className="flex-1 min-w-0 px-2 py-1 text-xs bg-paper border border-rust rounded outline-none"
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => { e.preventDefault(); submitRename(c.chatId); }}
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
                                onClick={() => { setRenamingId(c.chatId); setRenameValue(c.title || "New Chat"); }}
                                title="Rename"
                                className="opacity-0 group-hover/chat:opacity-100 p-1 text-stone hover:text-rust cursor-pointer"
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ chatId: c.chatId, title: c.title || "New Chat" })}
                                title="Delete"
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
              );
            })()}
          </>
        ) : (
          active.groups.map((g, gi) => {
            const list = g.dynamic === "classrooms" ? classes : g.dynamic === "docs" ? docs : null;
            const hrefOf = (id: string) => (g.dynamic === "classrooms" ? `${S}/classrooms/${id}` : `${S}/docs?doc=${id}`);
            return (
              <div key={gi}>
                {g.title && <p className="px-2 mb-1.5 font-label text-[11px] uppercase tracking-[0.18em] text-stone">{g.title}</p>}
                <ul className="space-y-0.5">
                  {g.links.filter((l) => match(l.label)).map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className={`flex items-center justify-between px-2.5 py-2 text-sm transition-colors ${
                        l.href === activeHref ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                      }`}>
                        {l.label}
                      </Link>
                    </li>
                  ))}
                  {g.dynamic && list === null && [0, 1, 2].map((i) => <li key={i} className="mx-2.5 my-2 h-4 bg-line/60 animate-pulse rounded" />)}
                  {g.dynamic && list?.length === 0 && <li className="px-2.5 py-2 text-xs text-stone">Nothing here yet.</li>}
                  {list?.filter((it) => match(it.name)).map((it) => {
                    const href = hrefOf(it._id);
                    const isOn = g.dynamic === "classrooms" && pathname.startsWith(href);
                    return (
                      <li key={it._id} className="group flex items-center gap-1">
                        <Link href={href} title={it.name} className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-sm transition-colors ${
                          isOn ? "bg-rust/10 text-rust font-medium rounded-md" : "text-char hover:bg-paper rounded-md"
                        }`}>
                          <span className="truncate flex-1">{it.name}</span>
                          {it.meta && <span className="font-label text-[11px] text-stone">{it.meta}</span>}
                        </Link>
                        {g.dynamic === "docs" && (
                          <button
                            type="button"
                            onClick={() => startBookChat(it._id, it.name)}
                            title={`Start chat on ${it.name}`}
                            className="w-7 h-7 rounded-md flex items-center justify-center text-stone hover:text-rust hover:bg-rust/10 cursor-pointer shrink-0"
                          >
                            <Plus size={13} />
                          </button>
                        )}
                      </li>
                    );
                  })}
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
      <div className="hidden md:flex h-full">
        {rail}
        {panelOpen && (active.groups.length > 0 || active.id === "chat") && panel}
      </div>

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {rail}
          {(active.groups.length > 0 || active.id === "chat") && panel}
          <button aria-label="Close menu" className="flex-1 bg-char/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="relative z-40 h-14 px-4 md:px-6 flex items-center justify-between border-b border-line bg-paper-2/80 backdrop-blur shrink-0">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu" className="md:hidden cursor-pointer"><Menu size={20} /></button>
            <span className="font-label text-xs uppercase tracking-[0.18em] text-stone">Student · {active.label}</span>
          </div>

          <div ref={bellRef} className="relative">
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
              className={`relative w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                bellOpen ? "border-rust text-rust bg-rust/5" : "border-line bg-paper hover:border-rust hover:text-rust"
              }`}
            >
              <Bell size={16} />
              {unread > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rust text-white text-[10px] font-label flex items-center justify-center ring-2 ring-paper-2">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
            {bellOpen && (
              <div className="absolute right-0 top-full mt-2 w-[min(400px,92vw)] z-50 card popover-solid shadow-[0_24px_60px_rgba(28,26,23,0.18)] overflow-hidden">
                <div className="px-4 py-3 border-b border-line flex items-center justify-between">
                  <p className="font-semibold text-sm">Notifications</p>
                  {unread > 0 && (
                    <button type="button" onClick={readAll} className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer">
                      <CheckCheck size={13} /> Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-[60vh] overflow-y-auto divide-y divide-line">
                  {notes === null ? (
                    <div className="py-10 flex justify-center"><Loader size={28} /></div>
                  ) : notes.length === 0 ? (
                    <p className="p-6 text-sm text-stone text-center">You&apos;re all caught up.</p>
                  ) : (
                    notes.slice(0, 30).map((n) => {
                      const ic = ICON[n.type] || { I: Bell, cls: "bg-line text-stone" };
                      return (
                        <div key={n._id} onMouseEnter={() => markRead(n)}
                          onClick={(e) => { const href = noteHref(n); if (!href || (e.target as HTMLElement).closest("button")) return; markRead(n); setBellOpen(false); router.push(href); }}
                          role={noteHref(n) ? "link" : undefined}
                          className={`group flex gap-3 px-4 py-3 transition-colors ${noteHref(n) ? "cursor-pointer hover:bg-rust/[0.06]" : ""} ${!n.read ? "bg-rust/[0.04]" : ""}`}>
                          <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ic.cls}`}><ic.I size={15} /></span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium ${noteHref(n) ? "group-hover:text-rust group-hover:underline underline-offset-2" : ""}`}>{n.title}</p>
                            {n.body && <p className="text-xs text-stone mt-0.5 line-clamp-2">{n.body}</p>}
                            {n.type === "class_invite" && n.status === "pending" && (
                              <div className="flex gap-2 mt-2">
                                <button type="button" onClick={() => respond(n, true)} disabled={busyNote === n._id}
                                  className="font-label text-xs rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                                  <Check size={12} /> Join
                                </button>
                                <button type="button" onClick={() => respond(n, false)} disabled={busyNote === n._id}
                                  className="font-label text-xs rounded-lg border border-line bg-paper-2 px-2.5 py-1 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                                  <X size={12} /> Decline
                                </button>
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] text-stone font-label shrink-0">{ago(n.createdAt)}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>

      {bookPickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setBookPickerOpen(false)}
        >
          <div className="card modal-panel w-full max-w-md p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-label text-[10px] uppercase tracking-wider text-rust">New Chat</p>
                <h3 className="font-semibold text-sm">Select a Book</h3>
              </div>
              <button
                type="button"
                onClick={() => setBookPickerOpen(false)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {(docs || []).length === 0 ? (
              <p className="text-xs text-stone">No parsed books assigned yet.</p>
            ) : (
              <ul className="space-y-2 max-h-72 overflow-y-auto">
                {(docs || []).map((d) => (
                  <li key={d._id}>
                    <button
                      type="button"
                      onClick={() => { setBookPickerOpen(false); startBookChat(d._id, d.name); }}
                      className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 text-xs hover:border-rust cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <BookOpen size={14} className="text-[#2f6f6a] shrink-0" />
                        <span className="font-medium truncate">{d.name}</span>
                      </span>
                      <span className="font-label text-[11px] text-stone shrink-0">
                        {d.sections?.length || 0} section{(d.sections?.length || 0) === 1 ? "" : "s"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-2 border-t border-line flex justify-end">
              <button
                type="button"
                onClick={() => { setBookPickerOpen(false); setMobileOpen(false); router.push(`${S}/chat/chat-${Date.now()}`); }}
                className="font-label text-xs text-stone hover:text-rust cursor-pointer"
              >
                Or start a general chat without a book →
              </button>
            </div>
          </div>
        </div>
      )}

      {sectionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setSectionModal(null)}
        >
          <div className="card modal-panel w-full max-w-md p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-label text-[10px] uppercase tracking-wider text-rust">Start AI Chat</p>
                <h3 className="font-semibold text-sm truncate">{sectionModal.fileName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSectionModal(null)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {modalLoading ? (
              <div className="py-8 flex justify-center"><Loader size={28} /></div>
            ) : modalSections.length === 0 ? (
              <p className="text-xs text-stone">No accessible sections found for this book.</p>
            ) : (
              <ul className="space-y-2 max-h-72 overflow-y-auto">
                <li>
                  <button
                    type="button"
                    onClick={() => startBookChat(sectionModal.fileId, sectionModal.fileName)}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-rust/40 bg-rust/[0.06] px-3 py-2.5 text-xs hover:border-rust cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-char">Continue as normal</p>
                      <p className="text-[11px] text-stone">Chat across all accessible sections of this book</p>
                    </div>
                    <span className="font-label text-[11px] text-rust shrink-0">+ Chat</span>
                  </button>
                </li>
                {modalSections.map((s) => {
                  const ready = s.mode ? s.mode === "assign" || s.mode === "full" : true;
                  return (
                    <li key={s._id}>
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => startSectionChat(sectionModal.fileId, sectionModal.fileName, s)}
                        className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 text-xs hover:border-rust disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{s.title}</p>
                          <p className="text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd}</p>
                        </div>
                        <span className="font-label text-[11px] text-rust shrink-0">
                          {ready ? "+ Chat" : "Outline Only"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div className="card modal-panel w-full max-w-sm p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0">
                  <Trash2 size={16} />
                </span>
                <div>
                  <h3 className="font-semibold text-sm">Delete chat?</h3>
                  <p className="text-xs text-stone mt-0.5">
                    &ldquo;{deleteTarget.title}&rdquo; and all its messages will be permanently deleted.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="font-label text-xs rounded-lg border border-line bg-paper px-3.5 py-2 hover:border-char cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteChat}
                className="font-label text-xs rounded-lg bg-rust text-white px-3.5 py-2 hover:opacity-90 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
