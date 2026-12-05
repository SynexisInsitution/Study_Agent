"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Sparkles, ArrowUp, Loader2, ChevronDown, Check, Copy, Trash2, Plus, Square } from "lucide-react";
import api, { TOKEN_KEY } from "@/lib/api";
import { useAdmin } from "@/lib/admin";
import { refreshPanel } from "@/components/AdminShell";
import Markdown from "@/components/Markdown";

type Msg = { role: "user" | "assistant"; content: string; steps?: string[]; thinking?: boolean; error?: boolean };

const SUGGESTIONS = [
  "Which class has the lowest viva average, and why?",
  "List students who haven't attempted any viva",
  "Compare all classes in a table",
  "Which teachers have raised the most vivas?",
  "What are the most common weak topics across classes?",
  "How many students are still invited or not in a batch?",
];

function AskInner() {
  const { me } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const chatParam = params.get("c");
  const [chatId, setChatId] = useState<string | null>(chatParam);
  const [title, setTitle] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const justCreated = useRef<string | null>(null);

  // Load a saved conversation (skip the one we just created while streaming)
  useEffect(() => {
    if (chatParam === justCreated.current && chatParam) return;
    setChatId(chatParam);
    if (!chatParam) { setMsgs([]); setTitle(""); return; }
    setLoading(true);
    api.get(`/api/admin/ai/chats/${chatParam}`)
      .then((r) => { setMsgs(r.data.chat.messages.map((m: Msg) => ({ role: m.role, content: m.content }))); setTitle(r.data.chat.title); })
      .catch(() => { setMsgs([]); router.replace("/chat/ai"); })
      .finally(() => setLoading(false));
  }, [chatParam, router]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  // Title can be renamed from the side panel
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent<{ id: string; name: string }>).detail; if (d.id === chatId) setTitle(d.name); };
    window.addEventListener("admin:item-renamed", h);
    return () => window.removeEventListener("admin:item-renamed", h);
  }, [chatId]);

  const patchLast = (fn: (m: Msg) => Msg) => setMsgs((list) => list.map((m, i) => (i === list.length - 1 ? fn(m) : m)));

  const ask = useCallback(async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    if (box.current) box.current.style.height = "auto";
    setMsgs((l) => [...l, { role: "user", content: q }, { role: "assistant", content: "", steps: [], thinking: true }]);
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/admin/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` },
        body: JSON.stringify({ chatId, message: q }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({})))?.message || "Request failed");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const p of parts) {
          const line = p.trim();
          if (!line.startsWith("data:")) continue;
          const ev = JSON.parse(line.slice(5));
          if (ev.type === "chat") {
            if (!chatId) { justCreated.current = ev.chatId; setChatId(ev.chatId); setTitle(ev.title); router.replace(`/chat/ai?c=${ev.chatId}`); }
          } else if (ev.type === "status") patchLast((m) => ({ ...m, steps: [...(m.steps || []), ev.text] }));
          else if (ev.type === "text") patchLast((m) => ({ ...m, thinking: false, content: m.content + ev.text }));
          else if (ev.type === "error") patchLast((m) => ({ ...m, thinking: false, error: true, content: ev.message }));
        }
      }
      patchLast((m) => ({ ...m, thinking: false }));
      refreshPanel();
    } catch (e) {
      const aborted = (e as Error).name === "AbortError";
      patchLast((m) => ({ ...m, thinking: false, error: !aborted, content: m.content || (aborted ? "_Stopped._" : (e as Error).message || "Something went wrong") }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }, [busy, chatId, router]);

  const newChat = () => { justCreated.current = null; router.push("/chat/ai"); };
  const remove = async () => {
    if (!chatId || !confirm("Delete this conversation?")) return;
    await api.delete(`/api/admin/ai/chats/${chatId}`);
    refreshPanel(); newChat();
  };
  const copy = async (i: number, t: string) => { await navigator.clipboard.writeText(t).catch(() => {}); setCopied(i); setTimeout(() => setCopied(null), 1200); };

  return (
    <div className="-mx-5 lg:-mx-8 -my-6 h-[calc(100dvh-3.5rem)] md:h-[100dvh] flex flex-col bg-paper-2">
      <header className="flex items-center justify-between gap-3 px-4 py-3 md:px-6 border-b border-line bg-paper-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-brand/10 text-brand grid place-items-center"><Sparkles size={17} /></span>
          <div className="min-w-0">
            <h1 className="text-char font-semibold text-base leading-tight truncate">{title || "Ask Synexis"}</h1>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/12 text-brand px-2.5 py-0.5 text-[11px] font-medium">Institution analytics</span>
              <span className="text-stone text-[11px] font-mono truncate">{me.institution.name}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {chatId && <button onClick={remove} title="Delete conversation" className="p-2 rounded-lg border border-line text-stone hover:text-brand hover:border-brand/50 cursor-pointer"><Trash2 size={14} /></button>}
          <button onClick={newChat} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-char bg-paper border border-line hover:border-brand/50 hover:text-brand cursor-pointer">
            <Plus size={13} /> New question
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-3 py-5 md:px-6 bg-paper">
        <div className="w-full max-w-3xl mx-auto space-y-8">
          {loading && <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-stone" /></div>}

          {!loading && !msgs.length && (
            <div className="py-12 text-center">
              <div className="w-14 h-14 rounded-2xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand mx-auto"><Sparkles size={24} /></div>
              <h2 className="font-label font-bold text-xl mt-4">Ask anything about {me.institution.name}</h2>
              <p className="text-sm text-stone mt-1 max-w-md mx-auto">Classes, groups, teachers, students and viva results{me.role.key === "faculty_advisor" ? " for the classes you advise" : ""}.</p>
              <div className="grid sm:grid-cols-2 gap-2.5 mt-8 text-left">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => ask(s)} className="card px-4 py-3 text-sm hover:!border-brand/60 hover:text-brand transition cursor-pointer">{s}</button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m, i) => m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="chat-bubble-user bg-paper-2 border border-line text-char px-4 py-2.5 text-[15px] max-w-[80%] whitespace-pre-wrap shadow-sm">{m.content}</div>
            </div>
          ) : (
            <div key={i} className="flex gap-3">
              <span className="w-8 h-8 shrink-0 rounded-full bg-brand/10 text-brand grid place-items-center mt-0.5"><Sparkles size={14} /></span>
              <div className="flex-1 min-w-0">
                {!!m.steps?.length && <Thinking steps={m.steps} active={!!m.thinking} />}
                {m.thinking && !m.steps?.length && <p className="text-sm text-stone flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Thinking…</p>}
                {m.content && (
                  <div className={m.error ? "rounded-lg border border-brand/40 text-brand bg-brand/[0.04] px-4 py-3 text-sm" : "text-[15px] leading-[1.7] text-char [&_table]:my-1"}>
                    <Markdown content={m.content} isStreaming={busy && i === msgs.length - 1} />
                    {busy && i === msgs.length - 1 && <span className="inline-block w-1.5 h-4 bg-brand/70 align-middle animate-pulse ml-0.5" />}
                  </div>
                )}
                {m.content && !m.error && !(busy && i === msgs.length - 1) && (
                  <button onClick={() => copy(i, m.content)} className="mt-1.5 flex items-center gap-1 text-[11px] text-stone hover:text-brand cursor-pointer">
                    {copied === i ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy</>}
                  </button>
                )}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
      </main>

      <footer className="px-3 pb-4 pt-2 md:px-6 bg-paper shrink-0">
        <div className="chat-composer max-w-3xl mx-auto flex items-end gap-2 border border-line bg-paper-2 px-3 py-2 focus-within:border-brand transition-colors shadow-sm">
          <textarea
            ref={box}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }}
            placeholder="Ask about classes, teachers, students or results…"
            className="flex-1 bg-transparent resize-none outline-none text-sm py-1.5 max-h-40"
          />
          {busy ? (
            <button type="button" onClick={() => abort.current?.abort()} aria-label="Stop" className="w-9 h-9 shrink-0 rounded-lg bg-char text-paper-2 grid place-items-center cursor-pointer"><Square size={13} /></button>
          ) : (
            <button type="button" onClick={() => ask(text)} disabled={!text.trim()} aria-label="Ask" className="w-9 h-9 shrink-0 rounded-lg bg-brand text-white grid place-items-center disabled:opacity-30 cursor-pointer"><ArrowUp size={17} /></button>
          )}
        </div>
        <p className="text-[11px] text-stone text-center mt-1.5">Answers use your institution&apos;s data and can be wrong — check important numbers.</p>
      </footer>
    </div>
  );
}

function Thinking({ steps, active }: { steps: string[]; active: boolean }) {
  const [open, setOpen] = useState(true);
  useEffect(() => { if (!active) setOpen(false); }, [active]);
  return (
    <div className="mb-2">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-xs text-stone hover:text-char cursor-pointer">
        {active ? <Loader2 size={12} className="animate-spin text-brand" /> : <Check size={12} className="text-brand" />}
        <span className="font-label">{active ? "Thinking" : `Thought through ${steps.length} step${steps.length === 1 ? "" : "s"}`}</span>
        <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="mt-2 ml-1.5 pl-3 border-l border-line space-y-1">
          {steps.map((s, i) => (
            <li key={i} className="text-xs text-stone flex items-center gap-1.5">
              {active && i === steps.length - 1 ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} className="opacity-60" />}{s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AskSynexisPage() {
  return <Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="animate-spin text-stone" /></div>}><AskInner /></Suspense>;
}
