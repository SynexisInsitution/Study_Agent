"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, Building2, BookOpen, Loader2 } from "lucide-react";
import { Loader, Logo } from "@/components/brand/Logo";
import GoogleLoginButton from "@/components/auth/GoogleLoginButton";
import ThemeToggle from "@/components/landing/ThemeToggle";
import api from "@/lib/axios/api";
import JoinWithCode from "@/components/JoinWithCode";

type Role = "student" | "teacher" | "institution";
type Step = "signin" | "role" | "join";

const ROLES: { id: Role; title: string; desc: string; Icon: typeof BookOpen }[] = [
  { id: "student", title: "Student", desc: "Study with an AI tutor and practise vivas.", Icon: BookOpen },
  { id: "teacher", title: "Teacher", desc: "Upload chapters, run vivas, track your class.", Icon: GraduationCap },
  { id: "institution", title: "Institution", desc: "Invite teachers and see every class at once.", Icon: Building2 },
];

const FLOW = ["Sign in with Google", "Choose your role", "Join your institution (optional)", "Start studying or teaching"];

type AuthData = { success: boolean; token: string; user: unknown; needsRole: boolean; isNewUser?: boolean; inviteError?: string | null };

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

  // Already signed in → app (or role step if it was never finished). Also read ?invite=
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

  const mono = "font-label";
  const canContinue = role && (role !== "institution" || institutionName.trim().length >= 2);

  return (
    <div className="h-[100dvh] overflow-hidden w-full bg-paper text-char font-sans antialiased flex flex-col">
      {/* Top bar */}
      <header className="border-b border-line">
        <div className="max-w-[1320px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between">
          <Link href="/" className="shrink-0" aria-label="Synexis home"><Logo /></Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto max-w-[1320px] w-full mx-auto px-6 lg:px-10 py-6 grid lg:grid-cols-[1fr_minmax(0,460px)] gap-12 items-center">
        {/* Left: pitch + flow */}
        <section className="hidden lg:block">
          <p className={`${mono} text-rust text-sm tracking-[0.25em] uppercase`}>
            {step === "signin" ? "01 · Sign in" : step === "role" ? "02 · Your role" : "03 · Your institution"}
          </p>
          <h1 className={`${mono} font-bold text-4xl xl:text-5xl leading-[1.1] tracking-tight mt-4 max-w-xl`}>
            {invite ? (
              <>Join <span className="text-rust">{invite.institutionName || "your institution"}</span> on Synexis.</>
            ) : (
              <>One sign-in. Your notes become a tutor.</>
            )}
          </h1>
          <ol className="mt-8 border-l border-line pl-6 space-y-4 max-w-sm">
            {FLOW.map((f, i) => {
              const idx = step === "signin" ? 0 : step === "role" ? 1 : 2;
              const active = i === idx;
              const done = i < idx;
              return (
                <li key={f} className="relative">
                  <span className={`absolute -left-[29px] top-1.5 w-2 h-2 ${active || done ? "bg-rust" : "bg-line"}`} aria-hidden />
                  <p className={`${mono} text-sm ${active ? "text-char font-semibold" : "text-stone"}`}>
                    {String(i + 1).padStart(2, "0")} · {f}
                    {done && <span className="text-rust"> ✓</span>}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Right: card */}
        <section className="border border-line bg-paper-2 p-6 sm:p-8">
          {step === "signin" ? (
            <>
              <h2 className={`${mono} font-bold text-2xl tracking-tight`}>Sign in</h2>
              <p className="mt-2 text-stone text-sm">
                {invite ? (
                  <>Use <span className="text-char font-medium">{invite.email}</span> to accept your teacher invite.</>
                ) : (
                  "Continue with your Google account. New here? We'll set you up in one step."
                )}
              </p>
              <div className="mt-8 relative">
                <GoogleLoginButton onCredential={onCredential} />
                {busy && (
                  <div className="absolute inset-0 bg-paper-2/80 flex items-center justify-center">
                    <Loader size={32} label="Signing in" />
                  </div>
                )}
              </div>
            </>
          ) : step === "join" ? (
            <>
              <h2 className={`${mono} font-bold text-2xl tracking-tight`}>Do you have a code?</h2>
              <p className="mt-2 text-stone text-sm">
                {role === "teacher"
                  ? "If you teach at an institution on Synexis, enter its code to ask to join it. Otherwise you'll work independently — you can join later."
                  : "Enter a code from your institution or your teacher to ask to join. No code? Skip — you can join later from your home page."}
              </p>
              <div className="mt-5"><JoinWithCode role={role === "teacher" ? "teacher" : "student"} compact /></div>
              <button type="button" onClick={() => router.push(nextHref)}
                className={`${mono} mt-5 w-full inline-flex items-center justify-center gap-2 border border-line px-6 py-3 hover:border-rust hover:text-rust transition-colors cursor-pointer`}>
                Continue to Synexis →
              </button>
            </>
          ) : (
            <>
              <h2 className={`${mono} font-bold text-2xl tracking-tight`}>How will you use Synexis?</h2>
              <p className="mt-2 text-stone text-sm">Pick one. This sets up your workspace.</p>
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
                      className={`w-full text-left flex gap-4 items-center px-4 py-3 border transition-colors cursor-pointer ${
                        on ? "border-rust bg-paper" : "border-line hover:border-rust/60"
                      }`}
                    >
                      <span className={`w-9 h-9 shrink-0 flex items-center justify-center border ${on ? "border-rust text-rust" : "border-line text-stone"}`}>
                        <Icon size={18} />
                      </span>
                      <span>
                        <span className={`${mono} block font-semibold`}>{title}</span>
                        <span className="block text-sm text-stone mt-0.5">{desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {role === "institution" && (
                <label className="block mt-4">
                  <span className={`${mono} text-xs uppercase tracking-[0.2em] text-stone`}>Institution name</span>
                  <input
                    autoFocus
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    maxLength={160}
                    placeholder="e.g. Delhi Public School, Kolkata"
                    className="mt-2 w-full bg-paper border border-line px-4 py-2.5 outline-none focus:border-rust"
                  />
                </label>
              )}
              <button
                type="button"
                onClick={submitRole}
                disabled={!canContinue || busy}
                className={`${mono} mt-5 w-full inline-flex items-center justify-center gap-2 bg-rust text-paper-2 px-6 py-3.5 hover:bg-rust-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
              >
                {busy && <Loader2 className="animate-spin" size={16} />} Continue →
              </button>
            </>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm border border-rust/40 text-rust px-4 py-3">
              {error}
            </p>
          )}

          <p className="mt-6 pt-4 border-t border-line text-xs text-stone">
            By continuing you agree to our Terms and Privacy Policy.
          </p>
        </section>
      </main>
    </div>
  );
}
