"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Users, ArrowUp, MessagesSquare, MessageSquare } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import { Spinner, Modal, Input, Field, Button } from "@/components/ui";

type Channel = { _id: string; name: string; kind: "staff" | "batch" };
type Message = { _id: string; senderId: string; senderName: string; text: string; createdAt: string };

const time = (d: string) => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });

// Same layout as the teacher app's chat: header bar, message list, rounded composer.
// Channels are listed in the left context panel.
function ChatInner() {
  const { me } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const channels = useGet<{ channels: Channel[] }>("/api/admin/channels");
  const list = channels.data?.channels || [];
  const activeId = params.get("c") || list[0]?._id;
  const active = list.find((c) => c._id === activeId);

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const lastAt = useRef<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (params.get("new") === "1") setNewOpen(true); }, [params]);

  // Load + poll every 4s
  useEffect(() => {
    if (!activeId) return;
    setMessages([]); setLoadingMsgs(true);
    lastAt.current = null;
    let stop = false;
    const tick = async () => {
      try {
        const q = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : "";
        const { data } = await api.get<{ messages: Message[] }>(`/api/admin/channels/${activeId}/messages${q}`);
        if (stop) return;
        setLoadingMsgs(false);
        setErr(null);
        if (!data.messages.length) return;
        lastAt.current = data.messages[data.messages.length - 1].createdAt;
        setMessages((m) => [...m, ...data.messages.filter((x) => !m.some((y) => y._id === x._id))]);
      } catch {
        // background refresh: try again on the next tick instead of showing an error
        if (!stop) setLoadingMsgs(false);
      }
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [activeId]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || !activeId) return;
    setText("");
    if (box.current) box.current.style.height = "auto";
    try {
      const { data } = await api.post(`/api/admin/channels/${activeId}/messages`, { text: body });
      lastAt.current = data.message.createdAt;
      setMessages((m) => [...m, data.message]);
      refreshPanel();
    } catch (e) { setErr(`Couldn't send: ${errMsg(e)}`); setText(body); }
  };

  const createChannel = async () => {
    try {
      const { data } = await api.post("/api/admin/channels", { name: newName });
      setNewOpen(false); setNewName("");
      await channels.reload(); refreshPanel();
      router.push(`/chat?c=${data.channel._id}`);
    } catch (e) { setErr(errMsg(e)); }
  };

  if (channels.loading) return <Spinner />;

  return (
    // Break out of the page padding so chat fills the content area
    <div className="-mx-5 lg:-mx-8 -my-6 h-[calc(100dvh-3.5rem)] md:h-[100dvh] flex flex-col bg-paper-2">
      <header className="flex items-center gap-3 px-4 py-3 md:px-6 border-b border-line bg-paper-2 shrink-0">
        <span className="w-9 h-9 rounded-lg bg-brand/10 text-brand grid place-items-center">
          {active?.kind === "batch" ? <Users size={17} /> : <MessageSquare size={17} />}
        </span>
        <div className="min-w-0">
          <h1 className="text-char font-semibold text-base leading-tight truncate">{active?.name || "Chat"}</h1>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-brand/12 text-brand px-2.5 py-0.5 text-[11px] font-medium">
              {active?.kind === "batch" ? "Batch channel" : "Staff channel"}
            </span>
            <span className="text-stone text-[11px] font-mono">{me.institution.name}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-3 py-4 md:px-6 bg-paper">
        <div className="w-full max-w-4xl mx-auto space-y-4">
          {loadingMsgs && <Spinner />}
          {!loadingMsgs && !messages.length && (
            <div className="py-16 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand mx-auto"><MessagesSquare size={22} /></div>
              <p className="text-sm font-medium text-char">No messages in {active?.name || "this channel"} yet</p>
              <p className="text-xs text-stone">Start the conversation below.</p>
            </div>
          )}
          {messages.map((m, i) => {
            const mine = m.senderId === me.user._id;
            const newDay = i === 0 || new Date(messages[i - 1].createdAt).toDateString() !== new Date(m.createdAt).toDateString();
            const grouped = !newDay && i > 0 && messages[i - 1].senderId === m.senderId;
            return (
              <div key={m._id}>
                {newDay && (
                  <div className="flex items-center gap-3 my-4">
                    <span className="flex-1 h-px bg-line" /><span className="font-label text-[11px] uppercase tracking-[0.15em] text-stone">{day(m.createdAt)}</span><span className="flex-1 h-px bg-line" />
                  </div>
                )}
                <div className={`flex gap-2.5 ${mine ? "justify-end" : ""} ${grouped ? "-mt-2.5" : ""}`}>
                  {!mine && (
                    <span className={`w-8 h-8 shrink-0 rounded-full bg-brand/10 text-brand text-xs font-semibold grid place-items-center ${grouped ? "invisible" : ""}`}>
                      {(m.senderName || "?")[0]}
                    </span>
                  )}
                  <div className={`max-w-[75%] ${mine ? "items-end" : ""} flex flex-col`}>
                    {!mine && !grouped && <p className="text-xs font-medium text-char mb-1 ml-1">{m.senderName}</p>}
                    <div className={`px-4 py-2.5 text-sm leading-relaxed ${mine ? "chat-bubble-user bg-brand text-white" : "chat-bubble-ai bg-paper-2 border border-line text-char"}`}>
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    </div>
                    <p className={`text-[10px] text-stone mt-1 ${mine ? "text-right mr-1" : "ml-1"}`}>{time(m.createdAt)}</p>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={bottom} />
        </div>
      </main>

      <footer className="px-3 pb-4 pt-2 md:px-6 bg-paper shrink-0">
        {err && <p className="text-xs text-brand max-w-4xl mx-auto mb-2">{err}</p>}
        <div className="chat-composer max-w-4xl mx-auto flex items-end gap-2 border border-line bg-paper-2 px-3 py-2 focus-within:border-brand transition-colors shadow-sm">
          <textarea
            ref={box}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={`Message ${active?.name || ""}`}
            className="flex-1 bg-transparent resize-none outline-none text-sm py-1.5 max-h-40"
          />
          <button type="button" onClick={send} disabled={!text.trim()} aria-label="Send"
            className="w-9 h-9 shrink-0 rounded-lg bg-brand text-white grid place-items-center disabled:opacity-30 cursor-pointer">
            <ArrowUp size={17} />
          </button>
        </div>
        <p className="text-[11px] text-stone text-center mt-1.5">Enter to send · Shift + Enter for a new line</p>
      </footer>

      <Modal open={newOpen} title="New channel" onClose={() => { setNewOpen(false); if (params.get("new")) router.replace("/chat"); }}>
        <Field label="Channel name"><Input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Exam cell" /></Field>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
          <Button onClick={createChannel} disabled={!newName.trim()}>Create</Button>
        </div>
      </Modal>
    </div>
  );
}

export default function ChatPage() {
  return <Suspense fallback={<Spinner />}><ChatInner /></Suspense>;
}
