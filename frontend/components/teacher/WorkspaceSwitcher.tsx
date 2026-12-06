"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Check, User, KeyRound, Star, Layers } from "lucide-react";
import api from "@/lib/axios/api";
import { getWorkspace, switchWorkspace, WS_KEY } from "@/lib/workspace";

type WS = { id: string; name: string; kind: "personal" | "institution" | "all"; role: string; classes?: number; advises?: number; logoUrl?: string; primaryColor?: string };

const initials = (s: string) => s.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || s[0];

function Badge({ ws, size = 28 }: { ws: WS; size?: number }) {
  if (ws.kind === "all") {
    return <span style={{ width: size, height: size }} className="shrink-0 rounded-md bg-paper border border-line flex items-center justify-center text-stone"><Layers size={size * 0.5} /></span>;
  }
  if (ws.kind === "personal") {
    return <span style={{ width: size, height: size }} className="shrink-0 rounded-md bg-paper border border-line flex items-center justify-center text-stone"><User size={size * 0.5} /></span>;
  }
  if (ws.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={ws.logoUrl} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-md object-contain bg-paper border border-line" />;
  }
  return (
    <span style={{ width: size, height: size, background: ws.primaryColor ? `${ws.primaryColor}22` : undefined, color: ws.primaryColor || undefined }}
      className="shrink-0 rounded-md bg-rust/10 text-rust flex items-center justify-center font-label text-[11px] font-bold">{initials(ws.name)}</span>
  );
}

/** "Which hat am I wearing?" — Personal or one of the teacher's institutions. */
export default function WorkspaceSwitcher({ mode = "teacher" }: { mode?: "teacher" | "student" }) {
  const url = mode === "student" ? "/api/student/workspaces" : "/api/me/workspaces";
  const home = mode === "student" ? "/student" : "/teacher";
  const [list, setList] = useState<WS[] | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = getWorkspace();

  useEffect(() => {
    api.get(url).then((r) => {
      setList(r.data.workspaces);
      // removed from an institution (or stale id) → backend fell back to Personal; follow it
      if (r.data.current !== current) {
        try { localStorage.setItem(WS_KEY, r.data.current); } catch {}
        window.dispatchEvent(new Event("synexis:student-changed"));
        window.dispatchEvent(new Event("synexis:classrooms-changed"));
      }
    }).catch(() => setList([]));
  }, [current, url]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!list) return <div className="h-12 mx-3 mt-3 rounded-lg bg-line/50 animate-pulse" />;
  const active = list.find((w) => w.id === current) || list[0];
  if (!active) return null;

  return (
    <div ref={ref} className="relative px-3 pt-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={mode === "student" ? "Choose which classes to show" : "Switch workspace"}
        className={`w-full flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${open ? "border-rust" : "border-line hover:border-rust/50"} bg-paper`}>
        <Badge ws={active} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold truncate">{active.name}</span>
          <span className="block text-[11px] text-stone truncate">{mode === "student" ? active.role : active.kind === "personal" ? "Personal workspace" : `Teacher${active.advises ? " · advisor" : ""}`}</span>
        </span>
        <ChevronsUpDown size={14} className="text-stone shrink-0" />
      </button>

      {open && (
        <div className="absolute left-3 right-3 mt-1.5 z-40 rounded-lg border border-line bg-paper-2 shadow-xl p-1.5">
          <p className="px-2 pt-1 pb-1.5 font-label text-[10px] uppercase tracking-[0.18em] text-stone">{mode === "student" ? "Show classes from" : "Switch workspace"}</p>
          {list.map((w) => {
            const on = w.id === active.id;
            return (
              <button key={w.id} type="button" onClick={() => { setOpen(false); if (!on) switchWorkspace(w.id, home); }}
                className={`w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-left cursor-pointer ${on ? "bg-rust/10" : "hover:bg-paper"}`}>
                <Badge ws={w} size={24} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm truncate ${on ? "text-rust font-medium" : ""}`}>{w.name}</span>
                  <span className="block text-[11px] text-stone truncate">
                    {mode === "student" ? (w.kind === "all" ? w.role : `${w.classes || 0} class${w.classes === 1 ? "" : "es"}`) : w.kind === "personal" ? "Your own classes" : `Teacher · ${w.classes || 0} class${w.classes === 1 ? "" : "es"}`}
                    {w.advises ? <span className="inline-flex items-center gap-0.5 ml-1 text-[#2f6f6a]"><Star size={9} /> advisor</span> : null}
                  </span>
                </span>
                {on && <Check size={14} className="text-rust shrink-0" />}
              </button>
            );
          })}
          <div className="border-t border-line my-1.5" />
          <a href={mode === "student" ? "/student" : "/teacher/settings/institution"} className="flex items-center gap-2.5 rounded-md px-2 py-2 text-sm text-stone hover:bg-paper hover:text-char">
            <KeyRound size={14} /> {mode === "student" ? "Join with a code" : "Join an institution"}
          </a>
        </div>
      )}
    </div>
  );
}
