"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Building2, Check, CheckCheck, X } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { CLASSROOMS_CHANGED } from "./classrooms";
import { resetTeacherPolicy } from "@/lib/teacherPolicy";

type Note = {
  _id: string;
  type: string;
  title: string;
  body: string;
  status: string | null;
  read: boolean;
  createdAt: string;
};

const ago = (d: string) => {
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};

export default function TeacherBell() {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.get("/api/notifications")
      .then((r) => { setNotes(r.data.items || []); setUnread(r.data.unread || 0); })
      .catch(() => setNotes([]));
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => { if (!document.hidden) load(); };
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    window.addEventListener(CLASSROOMS_CHANGED, load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener(CLASSROOMS_CHANGED, load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const markRead = (n: Note) => {
    if (!n.read && !n._id.startsWith("invite:")) {
      api.post(`/api/notifications/${n._id}/read`).then(load).catch(() => {});
    }
  };

  const readAll = async () => {
    await api.post("/api/notifications/read-all").catch(() => {});
    load();
  };

  const respond = async (n: Note, accept: boolean) => {
    setBusyId(n._id);
    try {
      await api.post(`/api/notifications/${n._id}/respond`, { accept });
      if (accept && n.type === "institution_invite") {
        resetTeacherPolicy();
        window.dispatchEvent(new Event(CLASSROOMS_CHANGED));
        window.location.reload();
        return;
      }
      load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className={`relative w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
          open ? "border-rust text-rust bg-rust/5" : "border-line bg-paper hover:border-rust hover:text-rust"
        }`}
      >
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rust text-white text-[10px] font-label flex items-center justify-center ring-2 ring-paper-2">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-[min(400px,92vw)] z-50 card popover-solid shadow-[0_24px_60px_rgba(28,26,23,0.18)] overflow-hidden animate-[popIn_.16s_ease-out]">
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
              notes.slice(0, 30).map((n) => (
                <div
                  key={n._id}
                  onMouseEnter={() => markRead(n)}
                  className={`flex gap-3 px-4 py-3 transition-colors ${!n.read ? "bg-rust/[0.04]" : ""}`}
                >
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    n.type === "institution_invite" ? "bg-rust/10 text-rust" : "bg-line text-stone"
                  }`}>
                    {n.type === "institution_invite" ? <Building2 size={15} /> : <Bell size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="text-xs text-stone mt-0.5 line-clamp-2">{n.body}</p>}
                    {n.type === "institution_invite" && n.status === "pending" && (
                      <div className="flex gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => respond(n, true)}
                          disabled={busyId === n._id}
                          className="font-label text-xs rounded-lg bg-rust text-white px-2.5 py-1 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check size={12} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => respond(n, false)}
                          disabled={busyId === n._id}
                          className="font-label text-xs rounded-lg border border-line bg-paper-2 px-2.5 py-1 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <X size={12} /> Decline
                        </button>
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-stone font-label shrink-0">{ago(n.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
