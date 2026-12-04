"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Bot, ChevronUp, Share2, Pencil, Check, X as XIcon,
  BarChart3, Send, Copy, RotateCcw, ArrowLeft,
} from "lucide-react";
import { Loader } from "@/components/brand/Logo";
import { useChat } from "@/src/chat/[id]/hooks";
import Markdown from "@/components/chat/Markdown";

export default function TeacherChatSessionPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const initialQuery = searchParams?.get("q") || "";
  const autoSentRef = useRef(false);

  const {
    messages,
    input,
    setInput,
    isLoading,
    isStreaming,
    streamingText,
    hasMore,
    isLoadingHistory,
    handleLoadMore,
    chatTitle,
    isRenamingTitle,
    setIsRenamingTitle,
    renameValue,
    setRenameValue,
    titleInputRef,
    startTitleRename,
    submitTitleRename,
    copiedIndex,
    editingIndex,
    setEditingIndex,
    editValue,
    setEditValue,
    startEdit,
    submitEdit,
    handleCopy,
    handleSend,
    handleShare,
    messagesEndRef,
    messagesTopRef,
  } = useChat(id, {
    fileId: null,
    folderId: null,
    fileName: null,
    sectionId: null,
    sectionTitle: null,
    pageStart: null,
    pageEnd: null,
  });

  useEffect(() => {
    if (initialQuery && !isLoadingHistory && messages.length === 0 && !autoSentRef.current) {
      autoSentRef.current = true;
      handleSend(initialQuery);
    }
  }, [initialQuery, isLoadingHistory, messages.length, handleSend]);

  const busy = isLoading || isStreaming;

  return (
    <div className="h-full bg-paper-2 flex flex-col w-full">
      <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {/* Header */}
        <header className="flex justify-between items-center gap-3 px-4 py-3 md:px-6 border-b border-line bg-paper-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0 group/title">
            <Link
              href="/teacher/chat"
              className="p-1.5 rounded-lg border border-line bg-paper text-stone hover:text-char hover:border-rust/50 transition-colors"
              title="All analytics chats"
            >
              <ArrowLeft size={15} />
            </Link>
            {isRenamingTitle ? (
              <div className="flex items-center gap-2">
                <input
                  ref={titleInputRef}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitTitleRename();
                    if (e.key === "Escape") setIsRenamingTitle(false);
                  }}
                  className="bg-paper border border-rust rounded-lg px-3 py-1 text-char text-sm outline-none w-48 md:w-72"
                  maxLength={80}
                />
                <button type="button" onClick={submitTitleRename} className="text-[#2f6f6a] hover:opacity-80 cursor-pointer"><Check size={16} /></button>
                <button type="button" onClick={() => setIsRenamingTitle(false)} className="text-stone hover:text-char cursor-pointer"><XIcon size={16} /></button>
              </div>
            ) : (
              <>
                <div className="min-w-0">
                  <h1 className="text-char font-semibold text-base leading-tight truncate">
                    {chatTitle || <span className="text-stone font-normal italic text-sm">New Analytics Chat</span>}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    <span className="text-stone text-[11px] font-mono">#{id?.slice(0, 8) || "new"}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium">
                      <BarChart3 size={11} className="shrink-0" />
                      <span>Class &amp; Student Analytics</span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={startTitleRename}
                  className="opacity-0 group-hover/title:opacity-100 p-1.5 rounded-lg hover:bg-paper text-stone hover:text-rust transition-all cursor-pointer"
                  title="Rename chat"
                >
                  <Pencil size={13} />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-char bg-paper border border-line hover:border-rust/50 hover:text-rust transition-colors cursor-pointer"
          >
            <Share2 size={13} /> Share
          </button>
        </header>

        {/* Messages */}
        <main className="flex-1 overflow-y-auto px-3 py-4 md:px-6 bg-paper">
          <div className="w-full space-y-5">
            <div ref={messagesTopRef} />

            {hasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={isLoadingHistory}
                  className="flex items-center gap-1.5 text-xs text-stone hover:text-rust border border-line bg-paper-2 rounded-full px-3.5 py-1.5 cursor-pointer"
                >
                  <ChevronUp size={13} /> Load older messages
                </button>
              </div>
            )}

            {isLoadingHistory && messages.length === 0 && (
              <div className="py-12 flex justify-center">
                <Loader size={32} label="Loading conversation" />
              </div>
            )}

            {!isLoadingHistory && messages.length === 0 && !isStreaming && (
              <div className="py-16 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-rust/10 border border-rust/20 flex items-center justify-center text-rust mx-auto">
                  <Bot size={22} />
                </div>
                <p className="text-sm font-medium text-char">Ask anything about your students or classrooms</p>
                <p className="text-xs text-stone max-w-md mx-auto">
                  Try &ldquo;Compare performance across all my classrooms&rdquo;, &ldquo;How is [student name] performing?&rdquo;, or &ldquo;Which viva topics are students missing most?&rdquo;
                </p>
              </div>
            )}

            {messages.map((msg, i) => {
              const isUser = msg.role === "user";
              const isEditing = editingIndex === i;
              return (
                <div key={i} className={`flex w-full gap-3 ${isUser ? "justify-end" : "justify-start"} group`}>
                  {!isUser && (
                    <div className="shrink-0 w-8 h-8 rounded-full bg-rust/10 border border-rust/20 flex items-center justify-center text-rust mt-1">
                      <Bot size={16} />
                    </div>
                  )}

                  <div className={`flex flex-col relative max-w-[92%] md:max-w-[88%] ${isUser ? "items-end" : "items-start"}`}>
                    {isUser && !isLoading && !isEditing && (
                      <button
                        type="button"
                        onClick={() => startEdit(i, msg.content)}
                        className="md:opacity-0 md:group-hover:opacity-100 absolute -left-8 top-2 p-1.5 text-stone hover:text-rust transition-opacity cursor-pointer"
                        title="Edit message"
                      >
                        <Pencil size={13} />
                      </button>
                    )}

                    {isUser && isEditing ? (
                      <div className="flex items-center gap-2 w-full">
                        <input
                          autoFocus
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitEdit(); }
                            if (e.key === "Escape") setEditingIndex(null);
                          }}
                          className="flex-1 bg-paper border border-rust rounded-xl px-3.5 py-2 text-char outline-none text-sm"
                        />
                        <button
                          type="button"
                          onClick={submitEdit}
                          disabled={!editValue.trim()}
                          className="px-3 py-2 rounded-xl bg-rust text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                        >
                          <Send size={15} />
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{ borderRadius: isUser ? "18px 4px 18px 18px" : "4px 18px 18px 18px" }}
                        className={`px-4 py-3 text-sm leading-relaxed ${
                          isUser
                            ? "bg-rust text-white shadow-sm"
                            : "bg-paper-2 text-char border border-line shadow-sm [&_p]:!text-char [&_li]:!text-char [&_strong]:!text-char [&_em]:!text-stone [&_h1]:!text-char [&_h2]:!text-char [&_h3]:!text-char [&_h4]:!text-char [&_th]:!text-char [&_td]:!text-char [&_thead]:!bg-paper [&_thead]:!border-line [&_tbody]:!divide-line [&_div:has(>table)]:!border-line [&_[data-table-wrap]]:!border-line [&_[data-table-bar]]:!bg-paper [&_[data-table-bar]]:!border-line [&_[data-table-bar]]:!text-stone [&_[data-table-copy]]:!bg-paper-2 [&_[data-table-copy]]:!border-line [&_[data-table-copy]]:!text-char [&_ol>li>span:first-child]:!bg-rust/12 [&_ol>li>span:first-child]:!text-rust [&_ul>li>span:first-child]:!bg-rust [&_blockquote]:!border-rust [&_blockquote]:!bg-rust/5 [&_code:not(pre_code)]:!bg-paper [&_code:not(pre_code)]:!text-rust [&_a]:!text-rust"
                        }`}
                      >
                        {isUser ? msg.content : <Markdown content={msg.content} />}
                      </div>
                    )}

                    {!isUser && !isEditing && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.content, i)}
                        className="md:opacity-0 md:group-hover:opacity-100 mt-1 flex items-center gap-1 text-[11px] text-stone hover:text-rust transition-opacity px-1 cursor-pointer"
                        title="Copy message"
                      >
                        {copiedIndex === i ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                      </button>
                    )}

                    {isUser && !isLoading && !isEditing && (
                      <button
                        type="button"
                        onClick={() => handleSend(msg.content)}
                        className="md:opacity-0 md:group-hover:opacity-100 mt-1 flex items-center gap-1 text-[11px] text-stone hover:text-rust transition-opacity px-1 cursor-pointer"
                        title="Resend"
                      >
                        <RotateCcw size={11} /> Resend
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {isStreaming && (
              <div className="flex w-full gap-3 justify-start">
                <div className="shrink-0 w-8 h-8 rounded-full bg-rust/10 border border-rust/20 flex items-center justify-center text-rust mt-1">
                  <Bot size={16} />
                </div>
                <div
                  style={{ borderRadius: "4px 18px 18px 18px" }}
                  className="max-w-[92%] md:max-w-[88%] px-4 py-3 bg-paper-2 text-char border border-line text-sm leading-relaxed shadow-sm [&_p]:!text-char [&_li]:!text-char [&_strong]:!text-char [&_em]:!text-stone [&_h1]:!text-char [&_h2]:!text-char [&_h3]:!text-char [&_h4]:!text-char [&_th]:!text-char [&_td]:!text-char [&_thead]:!bg-paper [&_thead]:!border-line [&_tbody]:!divide-line [&_div:has(>table)]:!border-line [&_[data-table-wrap]]:!border-line [&_[data-table-bar]]:!bg-paper [&_[data-table-bar]]:!border-line [&_[data-table-bar]]:!text-stone [&_[data-table-copy]]:!bg-paper-2 [&_[data-table-copy]]:!border-line [&_[data-table-copy]]:!text-char [&_ol>li>span:first-child]:!bg-rust/12 [&_ol>li>span:first-child]:!text-rust [&_ul>li>span:first-child]:!bg-rust [&_blockquote]:!border-rust [&_blockquote]:!bg-rust/5 [&_code:not(pre_code)]:!bg-paper [&_code:not(pre_code)]:!text-rust [&_a]:!text-rust"
                >
                  {streamingText ? <Markdown content={streamingText} /> : (
                    <span className="inline-flex items-center gap-2 text-stone text-xs">
                      <Loader size={18} /> Analyzing class data…
                    </span>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} className="h-1" />
          </div>
        </main>

        {/* Input */}
        <footer className="px-3 py-3 md:px-5 bg-paper-2 border-t border-line shadow-[0_-4px_16px_rgba(28,26,23,0.04)] shrink-0">
          <div className="w-full flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy || isLoadingHistory}
              placeholder={isLoadingHistory ? "Loading chat..." : busy ? "Please wait..." : "Ask about a student, compare classes, or check viva weak topics..."}
              style={{ borderRadius: "14px" }}
              className="flex-1 bg-paper border border-line focus:border-rust px-4 py-2.5 text-char placeholder:text-stone outline-none transition-colors disabled:opacity-50 text-sm"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(input); }
              }}
            />
            <button
              type="button"
              onClick={() => handleSend(input)}
              disabled={!input.trim() || busy || isLoadingHistory}
              style={{ borderRadius: "14px" }}
              className="px-4 md:px-5 bg-rust text-white hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <Send size={18} />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
