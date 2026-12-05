"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Hash, Users, Send, Plus } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useAdmin, useGet } from "@/lib/admin";
import { Card, PageHeader, Button, Input, Spinner, Empty } from "@/components/ui";

type Channel = { _id: string; name: string; kind: "staff" | "batch" };
type Message = { _id: string; senderId: string; senderName: string; text: string; createdAt: string };

function ChatInner() {
  const { me } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const channels = useGet<{ channels: Channel[] }>("/api/admin/channels");
  const list = channels.data?.channels || [];
  const activeId = params.get("c") || list[0]?._id;
  const active = list.find((c) => c._id === activeId);

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lastAt = useRef<string | null>(null);

  // Load + poll every 4s (swap for websockets later)
  useEffect(() => {
    if (!activeId) return;
    setMessages([]);
    lastAt.current = null;
    let stop = false;
    const tick = async () => {
      try {
        const q = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : "";
        const { data } = await api.get<{ messages: Message[] }>(`/api/admin/channels/${activeId}/messages${q}`);
        if (stop || !data.messages.length) return;
        lastAt.current = data.messages[data.messages.length - 1].createdAt;
        setMessages((m) => [...m, ...data.messages.filter((x) => !m.some((y) => y._id === x._id))]);
      } catch (e) { setErr(errMsg(e)); }
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [activeId]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !activeId) return;
    setText("");
    try {
      const { data } = await api.post(`/api/admin/channels/${activeId}/messages`, { text: body });
      lastAt.current = data.message.createdAt;
      setMessages((m) => [...m, data.message]);
    } catch (e) { setErr(errMsg(e)); setText(body); }
  };

  const newChannel = async () => {
    const name = prompt("Channel name");
    if (!name?.trim()) return;
    const { data } = await api.post("/api/admin/channels", { name });
    await channels.reload();
    router.push(`/chat?c=${data.channel._id}`);
  };

  if (channels.loading) return <Spinner />;

  return (
    <>
      <PageHeader title="Chat" sub="Staff channels and one channel per batch (open it from a batch page)." />
      <Card className="grid md:grid-cols-[220px_1fr] h-[70vh] overflow-hidden">
        <div className="border-r border-line p-2 overflow-auto">
          {list.map((c) => (
            <button key={c._id} onClick={() => router.push(`/chat?c=${c._id}`)}
              className={`w-full text-left rounded-lg px-3 py-2 text-sm flex items-center gap-2 ${c._id === activeId ? "bg-brand/10 text-brand" : "hover:bg-paper"}`}>
              {c.kind === "batch" ? <Users className="size-4" /> : <Hash className="size-4" />}
              <span className="truncate">{c.name}</span>
            </button>
          ))}
          <button onClick={newChannel} className="w-full text-left rounded-lg px-3 py-2 text-sm text-stone hover:bg-paper flex items-center gap-2">
            <Plus className="size-4" /> New channel
          </button>
        </div>

        <div className="flex flex-col min-h-0">
          <div className="px-5 py-3 border-b border-line font-medium text-sm">{active?.name || "—"}</div>
          <div className="flex-1 overflow-auto p-5 space-y-3">
            {!messages.length && <Empty>No messages yet.</Empty>}
            {messages.map((m) => {
              const mine = m.senderId === me.user._id;
              return (
                <div key={m._id} className={`flex ${mine ? "justify-end" : ""}`}>
                  <div className={`max-w-[70%] rounded-xl px-3.5 py-2 text-sm ${mine ? "bg-brand text-white" : "bg-paper border border-line"}`}>
                    {!mine && <p className="text-xs font-medium mb-0.5">{m.senderName}</p>}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className={`text-[10px] mt-1 ${mine ? "text-white/70" : "text-stone"}`}>
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
          {err && <p className="text-xs text-red-700 px-5">{err}</p>}
          <form onSubmit={send} className="p-3 border-t border-line flex gap-2">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${active?.name || ""}`} />
            <Button type="submit" disabled={!text.trim()}><Send className="size-4" /></Button>
          </form>
        </div>
      </Card>
    </>
  );
}

export default function ChatPage() {
  return <Suspense fallback={<Spinner />}><ChatInner /></Suspense>;
}
