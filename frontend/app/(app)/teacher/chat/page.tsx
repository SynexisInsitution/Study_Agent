"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, Plus, ArrowRight, BarChart3, Users, Award, AlertTriangle, CalendarDays, ClipboardList, UserCheck, Clock, TrendingUp } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";

type ChatRow = {
  chatId: string;
  title: string;
  updatedAt: string;
};

const STARTERS = [
  {
    title: "Compare Classrooms",
    prompt: "Compare average viva and assignment performance across all my classrooms.",
    Icon: BarChart3,
  },
  {
    title: "Students Needing Help",
    prompt: "Which students need help the most right now based on viva and assignment scores?",
    Icon: AlertTriangle,
  },
  {
    title: "Top Performers",
    prompt: "Who are my top-performing students across vivas and written assignments?",
    Icon: Award,
  },
  {
    title: "Weak Viva Topics",
    prompt: "Which topics and concepts are students missing most in their voice vivas?",
    Icon: Users,
  },
  {
    title: "Upcoming Events & Deadlines",
    prompt: "What are all the upcoming calendar events, assignment deadlines, and viva due dates?",
    Icon: CalendarDays,
  },
  {
    title: "Pending Vivas & Assignments",
    prompt: "Which students have not yet completed their assigned vivas or submitted their written assignments?",
    Icon: ClipboardList,
  },
  {
    title: "Student-by-Student Report",
    prompt: "Give me a summary table of every student's overall average, viva marks, and assignment grades across all classes.",
    Icon: UserCheck,
  },
  {
    title: "Viva vs. Written Scores",
    prompt: "Compare student performance between voice vivas and written assignments across my classes.",
    Icon: TrendingUp,
  },
  {
    title: "Awaiting Grading",
    prompt: "Which written assignments have been submitted and are still awaiting grading?",
    Icon: Clock,
  },
];

export default function TeacherChatHomePage() {
  const router = useRouter();
  const [chats, setChats] = useState<ChatRow[] | null>(null);

  useEffect(() => {
    api.get("/api/chats").then((r) => setChats(r.data.chats || [])).catch(() => setChats([]));
  }, []);

  const startChat = (initialPrompt?: string) => {
    const id = `chat-${Date.now()}`;
    if (initialPrompt) {
      router.push(`/teacher/chat/${id}?q=${encodeURIComponent(initialPrompt)}`);
    } else {
      router.push(`/teacher/chat/${id}`);
    }
  };

  if (!chats) {
    return <div className="py-20 flex justify-center"><Loader size={36} label="Loading analytics chat" /></div>;
  }

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Teacher AI Assistant</p>
          <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Class &amp; Student Analytics Chat</h1>
          <p className="text-stone text-sm mt-1">
            Ask about any student&apos;s performance, compare classrooms, inspect viva weak topics, or review assignment marks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => startChat()}
          className="font-label text-xs rounded-lg bg-rust text-white px-4 py-2.5 inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
        >
          <Plus size={14} /> New Chat
        </button>
      </div>

      {/* Quick Analytics Prompts */}
      <section className="space-y-3">
        <h2 className="font-semibold text-base">Quick Insights</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {STARTERS.map((s) => (
            <button
              key={s.title}
              type="button"
              onClick={() => startChat(s.prompt)}
              className="card p-4 text-left hover:border-rust/60 transition-colors flex items-start gap-3 cursor-pointer group"
            >
              <span className="w-9 h-9 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0">
                <s.Icon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm text-char group-hover:text-rust transition-colors">{s.title}</p>
                <p className="text-xs text-stone mt-0.5 line-clamp-2">{s.prompt}</p>
              </div>
              <ArrowRight size={14} className="text-stone group-hover:text-rust shrink-0 mt-1" />
            </button>
          ))}
        </div>
      </section>

      {/* Recent Conversations */}
      <section className="space-y-3">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <MessageSquare size={16} className="text-rust" /> Recent Chats
        </h2>
        {chats.length === 0 ? (
          <div className="card p-6 text-sm text-stone">
            No conversations yet. Click <strong>New Chat</strong> or pick a quick insight above to get started.
          </div>
        ) : (
          <div className="card divide-y divide-line">
            {chats.map((c) => (
              <Link
                key={c.chatId}
                href={`/teacher/chat/${c.chatId}`}
                className="group flex items-center justify-between gap-3 p-4 hover:bg-paper transition-colors"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-rust/10 text-rust group-hover:bg-rust group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                    <MessageSquare size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-char group-hover:text-rust transition-colors truncate">{c.title || "Untitled chat"}</p>
                    <p className="text-xs text-stone">
                      {c.updatedAt ? new Date(c.updatedAt).toLocaleString() : ""}
                    </p>
                  </div>
                </div>
                <ArrowRight size={14} className="text-stone group-hover:text-rust group-hover:translate-x-0.5 transition-all shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
