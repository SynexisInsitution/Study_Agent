"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, Plus, BookOpen, FileText, ChevronDown, ArrowRight, X, ChevronLeft, Trash2 } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { STUDENT_CHANGED } from "@/components/student/StudentShell";

type DocSection = {
  _id: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  parseStatus?: string;
  mode: string;
  topics?: string[];
};

type DocRow = {
  _id: string;
  fileName: string;
  pages: number | null;
  teacher: string;
  sections: DocSection[];
};

type ChatRow = {
  chatId: string;
  title: string;
  updatedAt: string;
  fileId?: string;
  fileName?: string;
  sectionTitle?: string;
};

export default function StudentChatHomePage() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [pickedBook, setPickedBook] = useState<DocRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ chatId: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDeleteChat = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/api/chat/${deleteTarget.chatId}`);
      if (data?.success) {
        setChats((prev) => (prev || []).filter((c) => c.chatId !== deleteTarget.chatId));
        window.dispatchEvent(new Event(STUDENT_CHANGED));
        setDeleteTarget(null);
      }
    } catch {
      // ignore
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    api.get("/api/student/docs").then((r) => {
      const parsedDocs = ((r.data.docs || []) as DocRow[])
        .map((d) => ({
          ...d,
          sections: (d.sections || []).filter((s) => (!s.parseStatus || s.parseStatus === "parsed") && (s.topics || []).length > 0),
        }))
        .filter((d) => d.sections.length > 0);
      setDocs(parsedDocs);
    }).catch(() => setDocs([]));
    api.get("/api/chats").then((r) => setChats(r.data.chats || [])).catch(() => setChats([]));
  }, []);

  const startGeneralChat = () => {
    router.push(`/student/chat/chat-${Date.now()}`);
  };

  const startBookChat = (d: DocRow) => {
    const q = new URLSearchParams({
      fileId: d._id,
      fileName: d.fileName,
    });
    router.push(`/student/chat/chat-${Date.now()}?${q.toString()}`);
  };

  const startSectionChat = (d: DocRow, s: DocSection) => {
    const q = new URLSearchParams({
      fileId: d._id,
      fileName: d.fileName,
      sectionId: s._id,
      sectionTitle: s.title,
      pageStart: String(s.pageStart),
      pageEnd: String(s.pageEnd),
    });
    router.push(`/student/chat/chat-${Date.now()}?${q.toString()}`);
  };

  if (!docs || !chats) {
    return <div className="py-20 flex justify-center"><Loader size={36} label="Loading AI chat" /></div>;
  }

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Chat</p>
          <h1 className="font-label font-bold text-3xl tracking-tight mt-1">AI Study Chat</h1>
          <p className="text-stone text-sm mt-1">Start a new chat or pick an assigned book &amp; topic to study with AI.</p>
        </div>
        <button
          type="button"
          onClick={() => { setPickedBook(null); setNewChatOpen(true); }}
          className="font-label text-xs rounded-lg bg-rust text-white px-4 py-2.5 inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
        >
          <Plus size={14} /> New Chat
        </button>
      </div>

      {/* Assigned Docs with + Chat per section */}
      <section className="space-y-3">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <BookOpen size={16} className="text-[#2f6f6a]" /> Assigned Books &amp; Topics
        </h2>
        {docs.length === 0 ? (
          <div className="card p-6 text-sm text-stone">No documents assigned to you yet. You can still start a general AI chat above.</div>
        ) : (
          <div className="card divide-y divide-line">
            {docs.map((d) => {
              const expanded = openDoc === d._id;
              return (
                <div key={d._id} className="p-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenDoc(expanded ? null : d._id)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#2f6f6a]/10 text-[#2f6f6a] flex items-center justify-center shrink-0">
                        <BookOpen size={16} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm truncate flex items-center gap-1.5">
                          {d.fileName}
                          <ChevronDown size={14} className={`text-stone transition-transform ${expanded ? "rotate-180" : ""}`} />
                        </p>
                        <p className="text-xs text-stone">
                          By {d.teacher} · {d.sections.length} section{d.sections.length === 1 ? "" : "s"}
                        </p>
                      </div>
                    </button>
                    {d.sections.some((s) => s.mode === "full" || s.mode === "assign") && (
                      <button
                        type="button"
                        onClick={() => startBookChat(d)}
                        className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90 cursor-pointer shrink-0"
                      >
                        <Plus size={12} /> Chat
                      </button>
                    )}
                  </div>

                  {expanded && (
                    <ul className="mt-3 pl-12 space-y-1.5">
                      {d.sections.map((s) => {
                        const canChat = s.mode === "full" || s.mode === "assign";
                        return (
                          <li key={s._id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-medium truncate flex items-center gap-1.5">
                                <FileText size={12} className="text-rust shrink-0" />
                                {s.title}
                                <span className="text-[11px] text-stone font-normal">pp. {s.pageStart}–{s.pageEnd}</span>
                              </p>
                            </div>
                            {canChat ? (
                              <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-rust/10 text-rust shrink-0">AI Chat</span>
                            ) : (
                              <span className="font-label text-[10px] px-2 py-0.5 rounded-full bg-line text-stone shrink-0">Outline Only</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Chats */}
      <section className="space-y-3">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <MessageSquare size={16} className="text-rust" /> Recent Chats ({chats.length})
        </h2>
        {chats.length === 0 ? (
          <div className="card p-6 text-sm text-stone">No chats yet. Click <b>+ New Chat</b> or open a book above to begin.</div>
        ) : (
          <div className="card divide-y divide-line">
            {chats.map((c) => (
              <Link
                key={c.chatId}
                href={`/student/chat/${c.chatId}`}
                className="p-4 flex items-center justify-between gap-3 hover:bg-paper/60 transition-colors"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0">
                    <MessageSquare size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{c.title || "New Chat"}</p>
                    <p className="text-xs text-stone truncate">
                      {c.fileName ? `${c.fileName}${c.sectionTitle ? ` · ${c.sectionTitle}` : ""}` : "General chat"}
                      {" · "}
                      {new Date(c.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    title="Delete chat"
                    aria-label={`Delete ${c.title || "chat"}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDeleteTarget({ chatId: c.chatId, title: c.title || "New Chat" });
                    }}
                    className="p-1.5 rounded-lg text-stone hover:text-rust hover:bg-paper transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                  <ArrowRight size={14} className="text-stone shrink-0" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {newChatOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setNewChatOpen(false)}
        >
          <div className="card modal-panel w-full max-w-md p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {pickedBook && (
                  <button
                    type="button"
                    onClick={() => setPickedBook(null)}
                    className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer"
                    title="Back to books"
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                <div className="min-w-0">
                  <p className="font-label text-[10px] uppercase tracking-wider text-rust">
                    {pickedBook ? "Select a Section" : "New Chat"}
                  </p>
                  <h3 className="font-semibold text-sm truncate">
                    {pickedBook ? pickedBook.fileName : "Select a Book"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded-lg p-1 text-stone hover:text-char hover:bg-paper cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {!pickedBook ? (
              docs.length === 0 ? (
                <p className="text-xs text-stone">No parsed books assigned yet.</p>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto">
                  {docs.map((d) => (
                    <li key={d._id}>
                      <button
                        type="button"
                        onClick={() => { setNewChatOpen(false); startBookChat(d); }}
                        className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 text-xs hover:border-rust cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <BookOpen size={14} className="text-[#2f6f6a] shrink-0" />
                          <span className="font-medium truncate">{d.fileName}</span>
                        </span>
                        <span className="font-label text-[11px] text-stone shrink-0">{d.sections.length} section{d.sections.length === 1 ? "" : "s"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <ul className="space-y-2 max-h-72 overflow-y-auto">
                <li>
                  <button
                    type="button"
                    onClick={() => { setNewChatOpen(false); startBookChat(pickedBook); }}
                    className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-rust/40 bg-rust/[0.06] px-3 py-2.5 text-xs hover:border-rust cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-char">Continue as normal</p>
                      <p className="text-[11px] text-stone">Chat across all accessible sections of this book</p>
                    </div>
                    <span className="font-label text-[11px] text-rust shrink-0">+ Chat</span>
                  </button>
                </li>
                {pickedBook.sections.map((s) => {
                  const canChat = s.mode === "full" || s.mode === "assign";
                  return (
                    <li key={s._id}>
                      <button
                        type="button"
                        disabled={!canChat}
                        onClick={() => { setNewChatOpen(false); startSectionChat(pickedBook, s); }}
                        className="w-full text-left flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 text-xs hover:border-rust disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{s.title}</p>
                          <p className="text-[11px] text-stone">pp. {s.pageStart}–{s.pageEnd}</p>
                        </div>
                        <span className="font-label text-[11px] text-rust shrink-0">
                          {canChat ? "+ Chat" : "Outline Only"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="pt-2 border-t border-line flex justify-end">
              <button
                type="button"
                onClick={() => { setNewChatOpen(false); startGeneralChat(); }}
                className="font-label text-xs text-stone hover:text-rust cursor-pointer"
              >
                Or start a general chat without a book →
              </button>
            </div>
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
