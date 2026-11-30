"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, School, Mic, Sparkles, Bell, Check, X, FileText, UserMinus, Mail, CalendarClock, CheckCheck, Users } from "lucide-react";
import api from "@/lib/axios/api";
import { Logo, Loader } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";
import StudentHomework from "@/components/student/StudentHomework";

type Note = {
  _id: string; type: "class_invite" | "class_removed" | "doc_assigned" | "viva_assigned" | string;
  title: string; body: string; actorName: string; status: "pending" | "accepted" | "declined" | null; read: boolean; createdAt: string;
  data: { groupId?: string; groupName?: string; fileId?: string; sections?: string[]; assignmentId?: string };
};
type Classroom = {
  _id: string; name: string; description: string; teacher: string; teacherPicture: string | null; students: number;
  docs: { _id: string; fileName: string; sections: number }[]; vivas: { _id: string; title: string; dueAt: string | null }[];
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
const COLORS = ["#c4622d", "#2f6f6a", "#6b5ca5", "#d9a441", "#1c1a17"];

export default function StudentHome() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [classes, setClasses] = useState<Classroom[] | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const bellRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.get("/api/notifications").then((r) => { setNotes(r.data.items); setUnread(r.data.unread); }).catch(() => setNotes([]));
    api.get("/api/student/classrooms").then((r) => setClasses(r.data.classrooms)).catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    try { setTimeout(() => setName((JSON.parse(localStorage.getItem("user") || "{}").name || "").split(" ")[0]), 0); } catch {}
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!bellOpen) return;
    const close = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [bellOpen]);

  const respond = async (n: Note, accept: boolean) => {
    setBusy(n._id);
    try {
      await api.post(`/api/notifications/${n._id}/respond`, { accept });
      setToast(accept ? `You joined ${n.data.groupName}` : `Invitation to ${n.data.groupName} declined`);
      setTimeout(() => setToast(""), 3500);
      load();
    } catch (e) {
      setToast((e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Something went wrong");
    } finally { setBusy(null); }
  };
  const readAll = async () => { await api.post("/api/notifications/read-all"); load(); };
  const markRead = (n: Note) => { if (!n.read) api.post(`/api/notifications/${n._id}/read`).then(load); };

  const logout = () => { ["authToken", "user", "isNewUser"].forEach((k) => localStorage.removeItem(k)); router.push("/login"); };

  const invites = (notes || []).filter((n) => n.type === "class_invite" && n.status === "pending");
  const vivas = (classes || []).flatMap((c) => c.vivas.map((v) => ({ ...v, classroom: c.name })));

  const NoteRow = ({ n, compact = false }: { n: Note; compact?: boolean }) => {
    const ic = ICON[n.type] || { I: Bell, cls: "bg-line text-stone" };
    return (
      <div onMouseEnter={() => markRead(n)} className={`flex gap-3 ${compact ? "px-4 py-3" : "p-4"} ${!n.read ? "bg-rust/[0.04]" : ""}`}>
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${ic.cls}`}><ic.I size={16} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm"><span className="font-medium">{n.title}</span></p>
          {n.body && <p className="text-xs text-stone mt-0.5 line-clamp-2">{n.body}</p>}
          {n.type === "class_invite" && n.status === "pending" ? (
            <div className="flex gap-2 mt-2">
              <button onClick={() => respond(n, true)} disabled={busy === n._id} className="font-label text-xs rounded-lg bg-rust text-white px-3 py-1.5 inline-flex items-center gap-1 hover:bg-rust-dark cursor-pointer disabled:opacity-50"><Check size={13} /> Join class</button>
              <button onClick={() => respond(n, false)} disabled={busy === n._id} className="font-label text-xs rounded-lg border border-line bg-paper-2 px-3 py-1.5 inline-flex items-center gap-1 hover:border-rust hover:text-rust cursor-pointer disabled:opacity-50"><X size={13} /> Decline</button>
            </div>
          ) : n.type === "class_invite" ? (
            <p className={`text-[11px] font-label mt-1 ${n.status === "accepted" ? "text-[#2f6f6a]" : "text-stone"}`}>{n.status === "accepted" ? "✓ Joined" : "Declined"}</p>
          ) : null}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-[11px] text-stone font-label">{ago(n.createdAt)}</span>
          {!n.read && <span className="w-2 h-2 rounded-full bg-rust" aria-label="unread" />}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 h-16 px-6 lg:px-10 flex items-center justify-between border-b border-line bg-paper-2/95 backdrop-blur">
        <Logo size={26} />
        <div className="flex items-center gap-2">
          <div ref={bellRef} className="relative">
            <button onClick={() => setBellOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
              className={`relative w-11 h-11 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${bellOpen ? "border-rust text-rust bg-rust/5" : "border-line bg-paper-2 hover:border-rust hover:text-rust"}`}>
              <Bell size={18} className={unread ? "animate-[wiggle_1.2s_ease-in-out_2]" : ""} />
              {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rust text-white text-[11px] font-label flex items-center justify-center ring-2 ring-paper-2">{unread > 99 ? "99+" : unread}</span>}
            </button>
            {bellOpen && (
              <div className="absolute right-0 top-full mt-2 w-[min(420px,92vw)] card shadow-[0_24px_60px_rgba(28,26,23,0.18)] overflow-hidden animate-[popIn_.15s_ease-out]">
                <div className="px-4 py-3 border-b border-line flex items-center justify-between">
                  <p className="font-semibold">Notifications</p>
                  {unread > 0 && <button onClick={readAll} className="text-xs text-rust hover:underline inline-flex items-center gap-1 cursor-pointer"><CheckCheck size={13} /> Mark all read</button>}
                </div>
                <div className="max-h-[60vh] overflow-y-auto divide-y divide-line">
                  {notes === null ? <div className="py-10 flex justify-center"><Loader size={32} /></div>
                    : notes.length ? notes.slice(0, 30).map((n) => <NoteRow key={n._id} n={n} compact />)
                    : <p className="p-6 text-sm text-stone text-center">You&apos;re all caught up.</p>}
                </div>
              </div>
            )}
          </div>
          <ThemeToggle />
          <button onClick={logout} className="font-label text-sm rounded-lg border border-line bg-paper-2 px-3 py-2.5 inline-flex items-center gap-2 hover:border-rust hover:text-rust cursor-pointer">
            <LogOut size={15} /> Log out
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 lg:px-10 py-8 space-y-8">
        <div>
          <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Student</p>
          <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Hi{name ? ` ${name}` : ""}.</h1>
          <p className="text-stone mt-1">{invites.length ? `You have ${invites.length} classroom invitation${invites.length > 1 ? "s" : ""} waiting.` : unread ? `${unread} new update${unread > 1 ? "s" : ""} since you last looked.` : "Here's what's happening in your classes."}</p>
        </div>

        {/* Invitations */}
        {invites.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Mail size={16} className="text-rust" /> Invitations</h2>
            <div className="grid md:grid-cols-2 gap-3">
              {invites.map((n) => (
                <div key={n._id} className="card p-5 border-rust/30 ring-1 ring-rust/15 flex gap-4 items-start">
                  <span className="w-12 h-12 rounded-xl bg-rust text-white flex items-center justify-center shrink-0"><School size={22} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{n.data.groupName}</p>
                    <p className="text-sm text-stone">{n.actorName} invited you to join · {ago(n.createdAt)} ago</p>
                    {n.body && <p className="text-xs text-stone mt-1 line-clamp-2">{n.body}</p>}
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => respond(n, true)} disabled={busy === n._id} className="font-label text-sm rounded-lg bg-rust text-white px-4 py-2 inline-flex items-center gap-1.5 hover:bg-rust-dark cursor-pointer disabled:opacity-50">
                        {busy === n._id ? <Loader size={14} /> : <Check size={15} />} Join class
                      </button>
                      <button onClick={() => respond(n, false)} disabled={busy === n._id} className="font-label text-sm rounded-lg border border-line bg-paper-2 px-4 py-2 inline-flex items-center gap-1.5 hover:border-rust hover:text-rust cursor-pointer disabled:opacity-50"><X size={15} /> Decline</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
          {/* Classrooms */}
          <section className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><School size={16} className="text-rust" /> My classrooms</h2>
            {classes === null ? <div className="py-10 flex justify-center"><Loader size={36} /></div>
              : classes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-paper-2 p-8 text-center text-sm text-stone">
                  No classrooms yet. When a teacher adds you, the invitation shows up here and under the bell.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {classes.map((c, i) => (
                    <article key={c._id} className="card overflow-hidden">
                      <div className="h-20 px-5 py-4 text-white relative" style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}cc)` }}>
                        <p className="font-semibold text-lg truncate">{c.name}</p>
                        <p className="text-xs opacity-90 truncate">{c.teacher}</p>
                      </div>
                      <div className="p-4 space-y-3">
                        {c.description && <p className="text-xs text-stone line-clamp-2">{c.description}</p>}
                        <div className="flex gap-3 text-xs text-stone">
                          <span className="inline-flex items-center gap-1"><Users size={12} />{c.students}</span>
                          <span className="inline-flex items-center gap-1"><FileText size={12} />{c.docs.length} docs</span>
                          <span className="inline-flex items-center gap-1"><Mic size={12} />{c.vivas.length} vivas</span>
                        </div>
                        {c.docs.length > 0 && (
                          <ul className="space-y-1">
                            {c.docs.slice(0, 3).map((d) => (
                              <li key={d._id} className="text-xs flex items-center gap-2 truncate"><FileText size={12} className="text-rust shrink-0" /><span className="truncate">{d.fileName}</span><span className="text-stone shrink-0">· {d.sections} sections</span></li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}

            {/* To-do */}
            <h2 className="font-semibold flex items-center gap-2 pt-4"><CalendarClock size={16} className="text-rust" /> To do</h2>
            <StudentHomework />
            {vivas.length ? (
              <div className="card divide-y divide-line">
                {vivas.map((v) => (
                  <div key={v._id} className="p-4 flex items-center gap-3 text-sm">
                    <span className="w-9 h-9 rounded-xl bg-[#6b5ca5]/10 text-[#6b5ca5] flex items-center justify-center"><Mic size={16} /></span>
                    <div className="min-w-0 flex-1"><p className="font-medium truncate">{v.title}</p><p className="text-xs text-stone">{v.classroom}{v.dueAt ? ` · due ${new Date(v.dueAt).toLocaleDateString()}` : ""}</p></div>
                    <span className="text-[10px] font-label uppercase tracking-[0.15em] text-rust">Viva screen coming soon</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-stone">No vivas right now.</p>}
          </section>

          {/* Activity */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2"><Bell size={16} className="text-rust" /> Updates</h2>
              {unread > 0 && <button onClick={readAll} className="text-xs text-rust hover:underline cursor-pointer">Mark all read</button>}
            </div>
            <div className="card divide-y divide-line overflow-hidden">
              {notes === null ? <div className="py-10 flex justify-center"><Loader size={32} /></div>
                : notes.length ? notes.slice(0, 15).map((n) => <NoteRow key={n._id} n={n} />)
                : <p className="p-6 text-sm text-stone">No updates yet.</p>}
            </div>
            <div className="card p-4 flex gap-3 items-start">
              <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><Sparkles size={16} /></span>
              <p className="text-xs text-stone">The AI tutor and viva screen for students are being rebuilt and will appear here soon.</p>
            </div>
          </section>
        </div>
      </main>

      {toast && <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-char text-paper px-4 py-3 text-sm shadow-lg animate-[popIn_.15s_ease-out]">{toast}</div>}
    </div>
  );
}
