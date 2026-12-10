"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  FileText,
  GraduationCap,
  Loader2,
  Mic,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Loader, LogoMark } from "@/components/brand/Logo";
import GoogleLoginButton from "@/components/auth/GoogleLoginButton";
import JoinWithCode from "@/components/JoinWithCode";
import ThemeToggle from "@/components/landing/ThemeToggle";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";
import Squares from "@/components/reactbits/Squares";
import api from "@/lib/axios/api";

type Role = "student" | "teacher" | "institution";
type Step = "signin" | "role" | "join";

const ROLES: { id: Role; title: string; desc: string; Icon: typeof BookOpen }[] = [
  { id: "student", title: "Student", desc: "Study with an AI tutor and practise vivas.", Icon: BookOpen },
  { id: "teacher", title: "Teacher", desc: "Upload chapters, run vivas, track your class.", Icon: GraduationCap },
  { id: "institution", title: "Institution", desc: "Invite teachers and see every class at once.", Icon: Building2 },
];

const FLOW = [
  { label: "Sign in with Google", tag: "Instant auth" },
  { label: "Choose your role", tag: "Tailored workspace" },
  { label: "Join your institution", tag: "Optional code" },
  { label: "Start studying or teaching", tag: "Ready in seconds" },
];

const FLOATING_ITEMS = [
  { label: "AI Tutor", Icon: Sparkles, className: "top-6 left-7", delay: "0s" },
  { label: "Live Vivas", Icon: Mic, className: "top-5 right-8", delay: "1.1s" },
  { label: "Chapter Notes", Icon: FileText, className: "bottom-9 left-9", delay: "2.2s" },
  { label: "Fast Grading", Icon: Zap, className: "bottom-8 right-8", delay: "0.7s" },
];

const WAVE_DOTS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  offset: Math.round(Math.sin(i * 0.48) * 6),
}));

type AuthData = {
  success: boolean;
  token: string;
  user: unknown;
  needsRole: boolean;
  isNewUser?: boolean;
  inviteError?: string | null;
};

function saveSession(data: AuthData) {
  localStorage.setItem("authToken", data.token);
  localStorage.setItem("user", JSON.stringify(data.user));
  if (data.isNewUser !== undefined) localStorage.setItem("isNewUser", String(data.isNewUser));
}

const homeFor = (user: unknown) => {
  const role = (user as { role?: string } | null)?.role;
  return role === "teacher" || role === "institution_admin" ? "/teacher" : "/student";
};

const errMsg = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("signin");
  const [invite, setInvite] = useState<{ token: string; institutionName: string; email: string } | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [institutionName, setInstitutionName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nextHref, setNextHref] = useState("/student");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("invite");
    if (token) {
      api
        .get(`/api/auth/invite/${token}`)
        .then((r) => setInvite({ token, institutionName: r.data.institutionName, email: r.data.email }))
        .catch(() => setError("This invite link is invalid or has expired."));
      return;
    }
    const auth = localStorage.getItem("authToken");
    const user = localStorage.getItem("user");
    if (auth && user) {
      try {
        const u = JSON.parse(user);
        if (u?.role) router.replace(homeFor(u));
        else setTimeout(() => setStep("role"), 0);
      } catch {}
    }
  }, [router]);

  const onCredential = useCallback(
    async (googleToken: string) => {
      setBusy(true);
      setError("");
      try {
        const { data } = await api.post<AuthData>("/api/auth", { token: googleToken, inviteToken: invite?.token });
        if (!data.success) throw new Error();
        saveSession(data);
        if (data.inviteError) setError(data.inviteError);
        if (data.needsRole) setStep("role");
        else router.push(homeFor(data.user));
      } catch (e) {
        setError(errMsg(e, "Sign-in failed. Please try again."));
      } finally {
        setBusy(false);
      }
    },
    [invite, router]
  );

  const submitRole = async () => {
    if (!role) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<AuthData>("/api/auth/role", {
        role,
        institutionName: role === "institution" ? institutionName : undefined,
      });
      saveSession(data);
      if (role === "institution") return router.push(homeFor(data.user));
      setNextHref(homeFor(data.user));
      setBusy(false);
      setStep("join");
    } catch (e) {
      setError(errMsg(e, "Couldn't save your role. Please try again."));
      setBusy(false);
    }
  };

  const stepIndex = step === "signin" ? 0 : step === "role" ? 1 : 2;
  const canContinue = role && (role !== "institution" || institutionName.trim().length >= 2);

  return (
    <div className="rb-theme min-h-[100dvh] w-full bg-[#060608] text-zinc-100 font-sans antialiased flex flex-col relative overflow-x-hidden selection:bg-white/20 selection:text-white transition-colors duration-300">
      {/* React Bits animated Squares background */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 opacity-65">
        <Squares direction="diagonal" speed={0.2} squareSize={48} />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#060608]/80 backdrop-blur-md">
        <div className="max-w-[1260px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5 group" aria-label="Synexis home">
            <LogoMark size={25} className="text-white transition-transform duration-300 group-hover:scale-105" />
            <span className="font-semibold tracking-tight text-[15px] text-white">Synexis</span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-mono text-zinc-400">
              AI
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20 px-3.5 py-1.5 text-xs sm:text-sm text-zinc-300 hover:text-white transition-all"
            >
              <ArrowLeft size={13} /> Back to home
            </Link>
          </div>
        </div>
      </header>

      {/* Main Bento Grid */}
      <main className="relative z-10 flex-1 max-w-[1260px] w-full mx-auto px-6 lg:px-10 py-8 lg:py-12 grid lg:grid-cols-[1.1fr_minmax(0,450px)] gap-6 lg:gap-8 items-center">
        {/* Left: Bento Showcase + Flow Rail */}
        <section className="hidden lg:flex flex-col gap-5 animate-fade-up">
          {/* Top Visual Bento Card */}
          <SpotlightCard>
            <div className="h-56 relative border-b border-white/[0.06] bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.045),transparent_70%)] overflow-hidden flex items-center justify-center">
              {/* Floating subtle pills */}
              {FLOATING_ITEMS.map(({ label, Icon, className, delay }) => (
                <div
                  key={label}
                  style={{ animationDelay: delay }}
                  className={`absolute ${className} animate-float-slow inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#121218]/90 backdrop-blur-sm px-3 py-1.5 text-xs text-zinc-300 shadow-[0_8px_24px_rgba(0,0,0,0.45)]`}
                >
                  <Icon size={13} className="text-zinc-400" />
                  <span>{label}</span>
                </div>
              ))}

              {/* Center hero badge */}
              <div className="relative z-10 flex flex-col items-center gap-3">
                <div className="w-14 h-14 rounded-2xl border border-white/15 bg-[#14141B] flex items-center justify-center shadow-[0_0_40px_rgba(255,255,255,0.1)]">
                  <LogoMark size={28} className="text-white" />
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1 text-xs">
                  <Sparkles size={12} className="text-zinc-400" />
                  <ShinyText text="Built for deep study & live vivas" speed={3.5} className="font-medium" />
                </div>
              </div>

              {/* Curved sine dot-wave */}
              <div aria-hidden className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-3 px-8 opacity-60">
                {WAVE_DOTS.map((d) => (
                  <span
                    key={d.id}
                    style={{
                      transform: `translateY(${d.offset}px)`,
                      animationDelay: `${d.id * 0.1}s`,
                    }}
                    className="w-1 h-1 rounded-full bg-zinc-400 animate-dot-wave"
                  />
                ))}
              </div>
            </div>

            <div className="p-6">
              {invite ? (
                <h1 className="text-2xl xl:text-[28px] font-semibold tracking-tight text-white leading-snug">
                  Join <span className="text-zinc-300 underline decoration-white/25 underline-offset-4">{invite.institutionName || "your institution"}</span> on Synexis.
                </h1>
              ) : (
                <BlurText
                  text="One sign-in. Your notes become a tutor."
                  delay={55}
                  animateBy="words"
                  direction="bottom"
                  className="text-2xl xl:text-[28px] font-semibold tracking-tight text-white leading-snug"
                />
              )}
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-lg">
                Upload chapters, converse with your study material, and run structured AI vivas with instant feedback.
              </p>
            </div>
          </SpotlightCard>

          {/* Bottom Flow Rail Bento Card */}
          <SpotlightCard className="p-6">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-mono uppercase tracking-[0.18em] text-zinc-500">Onboarding Flow</span>
              <span className="text-xs font-mono text-zinc-400">
                Step 0{stepIndex + 1} / 0{FLOW.length}
              </span>
            </div>

            <ol className="relative space-y-3.5 pl-6 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-white/[0.08]">
              {FLOW.map((item, i) => {
                const active = i === stepIndex;
                const done = i < stepIndex;
                return (
                  <li key={item.label} className="relative flex items-center justify-between gap-4">
                    <span
                      aria-hidden
                      className={`absolute -left-6 w-3.5 h-3.5 rounded-full border flex items-center justify-center transition-all duration-300 ${
                        done
                          ? "bg-white border-white text-black"
                          : active
                            ? "bg-white/20 border-white shadow-[0_0_12px_rgba(255,255,255,0.45)]"
                            : "bg-[#0B0B0F] border-white/15"
                      }`}
                    >
                      {done && <Check size={9} strokeWidth={3} />}
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse-soft" />}
                    </span>

                    <span className={`text-sm transition-colors ${active ? "text-white font-medium" : done ? "text-zinc-300" : "text-zinc-500"}`}>
                      {item.label}
                    </span>

                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-mono transition-colors ${
                        active
                          ? "border-white/20 bg-white/[0.06] text-zinc-200"
                          : "border-white/[0.06] bg-white/[0.02] text-zinc-500"
                      }`}
                    >
                      {item.tag}
                    </span>
                  </li>
                );
              })}
            </ol>
          </SpotlightCard>
        </section>

        {/* Right: Auth Bento Card */}
        <SpotlightCard className="p-7 sm:p-9 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)] animate-fade-up">
          {/* Top hairline highlight */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
          />

          {/* Step pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {step === "signin" ? "01 · Sign In" : step === "role" ? "02 · Workspace Role" : "03 · Institution"}
          </div>

          {step === "signin" ? (
            <div key="signin" className="mt-6 animate-fade-up">
              <h2 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white">Welcome back</h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                {invite ? (
                  <>
                    Use <span className="text-zinc-100 font-medium">{invite.email}</span> to accept your teacher invite.
                  </>
                ) : (
                  "Continue with your Google account. New here? Your workspace is set up in one step."
                )}
              </p>

              {/* Seamless Google button stage */}
              <div className="mt-7 relative flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.04),transparent_75%)] py-6 px-4">
                <GoogleLoginButton onCredential={onCredential} theme="filled_black" shape="pill" />
                {busy && (
                  <div className="absolute inset-0 rounded-2xl bg-[#0B0B0F]/85 backdrop-blur-sm flex items-center justify-center">
                    <Loader size={30} label="Signing in" className="text-white" />
                  </div>
                )}
              </div>

              <div className="mt-6 grid grid-cols-3 gap-2.5 text-center">
                {[
                  { icon: ShieldCheck, text: "Encrypted" },
                  { icon: Zap, text: "1-Click Setup" },
                  { icon: Sparkles, text: "AI Ready" },
                ].map(({ icon: Icon, text }) => (
                  <div
                    key={text}
                    className="rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 px-2 flex flex-col items-center gap-1"
                  >
                    <Icon size={14} className="text-zinc-400" />
                    <span className="text-[11px] text-zinc-400 font-medium">{text}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : step === "join" ? (
            <div key="join" className="mt-6 animate-fade-up">
              <h2 className="text-2xl font-semibold tracking-tight text-white">Do you have a code?</h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                {role === "teacher"
                  ? "If you teach at an institution on Synexis, enter its code to ask to join. Otherwise you can work independently."
                  : "Enter a code from your institution or teacher to join. No code? Skip and join later from your dashboard."}
              </p>

              <div className="mt-5">
                <JoinWithCode role={role === "teacher" ? "teacher" : "student"} compact variant="obsidian" />
              </div>

              <button
                type="button"
                onClick={() => router.push(nextHref)}
                className="mt-5 w-full rounded-xl inline-flex items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/25 text-white px-5 py-3 text-sm font-medium transition-all active:scale-[0.985] cursor-pointer"
              >
                Continue to Synexis <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <div key="role" className="mt-6 animate-fade-up">
              <h2 className="text-2xl font-semibold tracking-tight text-white">How will you use Synexis?</h2>
              <p className="mt-2 text-sm text-zinc-400">Pick one to configure your workspace.</p>

              <div role="radiogroup" className="mt-5 space-y-2.5">
                {ROLES.map(({ id, title, desc, Icon }) => {
                  const on = role === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setRole(id)}
                      className={`w-full text-left flex gap-3.5 items-center px-4 py-3.5 rounded-xl border transition-all duration-200 cursor-pointer active:scale-[0.99] ${
                        on
                          ? "border-white/30 bg-white/[0.06] shadow-[0_0_24px_rgba(255,255,255,0.05)]"
                          : "border-white/[0.08] bg-white/[0.015] hover:border-white/20 hover:bg-white/[0.03] hover:-translate-y-0.5"
                      }`}
                    >
                      <span
                        className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center border transition-colors ${
                          on
                            ? "border-white/30 bg-white text-black"
                            : "border-white/10 bg-white/[0.03] text-zinc-400"
                        }`}
                      >
                        <Icon size={17} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-white">{title}</span>
                        <span className="block text-xs text-zinc-400 mt-0.5">{desc}</span>
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${
                          on ? "border-white bg-white" : "border-white/20"
                        }`}
                      >
                        {on && <span className="w-1.5 h-1.5 rounded-full bg-black" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {role === "institution" && (
                <label className="block mt-4 animate-fade-up">
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-400">
                    Institution name
                  </span>
                  <input
                    autoFocus
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    maxLength={160}
                    placeholder="e.g. Delhi Public School, Kolkata"
                    className="mt-2 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30 focus:ring-2 focus:ring-white/10 transition-all"
                  />
                </label>
              )}

              <button
                type="button"
                onClick={submitRole}
                disabled={!canContinue || busy}
                className="mt-5 w-full rounded-xl inline-flex items-center justify-center gap-2 bg-white text-black hover:bg-zinc-200 px-5 py-3 text-sm font-semibold shadow-[0_0_24px_rgba(255,255,255,0.14)] transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.985] cursor-pointer"
              >
                {busy && <Loader2 className="animate-spin" size={16} />} Continue <ArrowRight size={15} />
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 px-4 py-3 animate-fade-up">
              {error}
            </p>
          )}

          <p className="mt-6 pt-4 border-t border-white/[0.06] text-xs text-zinc-500 text-center">
            By continuing you agree to our Terms and Privacy Policy.
          </p>
        </SpotlightCard>
      </main>
    </div>
  );
}
