"use client";

import { useRouter } from "next/navigation";
import { LogOut, School, Mic, Sparkles } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";

// Placeholder student workspace. The teacher side is being completed first;
// classrooms, AI tutor and the viva screen for students come next.
export default function StudentHome() {
  const router = useRouter();
  let name = "";
  try { name = (JSON.parse(localStorage.getItem("user") || "{}").name || "").split(" ")[0]; } catch {}

  const logout = () => {
    ["authToken", "user", "isNewUser"].forEach((k) => localStorage.removeItem(k));
    router.push("/login");
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="h-16 px-6 lg:px-10 flex items-center justify-between border-b border-line bg-paper-2">
        <Logo size={26} />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button onClick={logout} className="font-label text-sm rounded-lg border border-line bg-paper-2 px-3 py-2 inline-flex items-center gap-2 hover:border-rust hover:text-rust cursor-pointer">
            <LogOut size={15} /> Log out
          </button>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="max-w-xl text-center">
          <span className="inline-flex text-char"><LogoMark size={56} /></span>
          <h1 className="font-label font-bold text-3xl tracking-tight mt-6">Hi{name ? ` ${name}` : ""}, your student space is on its way.</h1>
          <p className="text-stone mt-3">We&apos;re rebuilding the student experience. Soon you&apos;ll find your classrooms, the AI tutor for your notes and your viva assignments right here.</p>
          <div className="grid sm:grid-cols-3 gap-3 mt-10 text-left">
            {[[School, "My classrooms", "Docs and sections your teachers share"], [Sparkles, "AI tutor", "Ask questions on your study material"], [Mic, "Vivas", "Take voice vivas and see your results"]].map(([I, t, d]) => {
              const Icon = I as typeof School;
              return (
                <div key={t as string} className="card p-4">
                  <span className="w-9 h-9 rounded-lg bg-rust/10 text-rust flex items-center justify-center"><Icon size={17} /></span>
                  <p className="font-semibold mt-3 text-sm">{t as string}</p>
                  <p className="text-xs text-stone mt-1">{d as string}</p>
                  <p className="text-[10px] font-label uppercase tracking-[0.18em] text-rust mt-3">Coming soon</p>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}
