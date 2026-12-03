"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, Plus, BookOpen, FileText, ChevronDown, ArrowRight } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";

type DocSection = {
  _id: string;
  title: string;
  pageStart: number;
  pageEnd: number;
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

  useEffect(() => {
    api.get("/api/student/docs").then((r) => setDocs(r.data.docs || [])).catch(() => setDocs([]));
    api.get("/api/chats").then((r) => setChats(r.data.chats || [])).catch(() => setChats([]));
  }, []);

  const startGeneralChat = () => {
    router.push(`/student/chat/chat-${Date.now()}`);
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
          onClick={startGeneralChat}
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
                  <button
                    type="button"
                    onClick={() => setOpenDoc(expanded ? null : d._id)}
                    className="w-full flex items-center gap-3 text-left cursor-pointer"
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
                              <button
                                type="button"
                                onClick={() => startSectionChat(d, s)}
                                className="font-label text-[11px] rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 hover:opacity-90 cursor-pointer shrink-0"
                              >
                                <Plus size={12} /> Chat
                              </button>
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
                <ArrowRight size={14} className="text-stone shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
