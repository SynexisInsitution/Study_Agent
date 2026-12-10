"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Check, Loader2, ShieldCheck, Users } from "lucide-react";
import { Loader, Logo } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";
import { APP } from "@/components/landing/content";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import api, { TOKEN_KEY, errMsg } from "@/lib/api";

type Step = "signin" | "institution";
const FLOW = [
  "Sign in with Google",
  "Set up your institution",
  "Manage batches, teachers & roles",
];

type AuthData = {
  success: boolean;
  token: string;
  user: { role?: string | null };
  needsRole: boolean;
};

// Admin sign-in & institution onboarding. After Google sign-in:
//  • has admin access            → /dashboard
//  • brand-new account (no role) → name the institution (becomes its owner)
//  • student/teacher, no access  → explain + link to the main app
export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("signin");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api
      .get("/api/admin/me")
      .then(() => router.replace("/dashboard"))
      .catch(() => localStorage.removeItem(TOKEN_KEY));
  }, [router]);

  const onCredential = useCallback(
    async (googleToken: string) => {
      setBusy(true);
      setError("");
      try {
        const { data } = await api.post<AuthData>("/api/auth", {
          token: googleToken,
        });
        localStorage.setItem(TOKEN_KEY, data.token);
        if (data.needsRole) return setStep("institution");
        try {
          await api.get("/api/admin/me");
          router.replace("/dashboard");
        } catch {
          localStorage.removeItem(TOKEN_KEY);
          setError(
            `This account is set up as a ${data.user.role}. Ask your institution's owner to add your email under Roles & access.`,
          );
        }
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  const createInstitution = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<AuthData>("/api/auth/role", {
        role: "institution",
        institutionName: name.trim(),
      });
      localStorage.setItem(TOKEN_KEY, data.token);
      router.replace("/dashboard");
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  const activeIdx = step === "signin" ? 0 : 1;

  return (
    <div className="rb-theme min-h-[100dvh] w-full font-sans antialiased flex flex-col relative overflow-x-hidden">
      {/* Subtle monochrome + indigo ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full opacity-25 blur-[120px]"
          style={{
            background:
              "radial-gradient(circle, rgba(99,102,241,0.35), transparent 70%)",
          }}
        />
      </div>

      <header className="rb-header sticky top-0 z-20 border-b border-white/[0.08] bg-[#060608]/80 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white rb-text-muted transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">Back to home</span>
            </Link>
            <span className="h-4 w-px bg-white/[0.1] rb-divider hidden sm:inline-block" />
            <Link href="/" className="shrink-0 cursor-pointer" aria-label="Synexis home">
              <Logo />
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="rb-pill hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 rb-pulse-soft" />
              Admin Console
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-14 grid lg:grid-cols-[1.1fr_minmax(0,460px)] gap-10 lg:gap-14 items-center">
        {/* Left editorial + React Bits preview column */}
        <section className="hidden lg:flex flex-col gap-8 rb-fade-up">
          <div>
            <span className="rb-pill inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-300">
              {step === "signin" ? "01 · Admin Sign In" : "02 · Institution Setup"}
            </span>
            <h1 className="rb-text-main mt-5 text-4xl xl:text-5xl font-semibold tracking-tight leading-[1.08] text-white max-w-xl">
              One console for{" "}
              <span className="text-indigo-400">every class</span> you run.
            </h1>
            <p className="rb-text-muted mt-4 text-base text-zinc-400 max-w-lg leading-relaxed">
              Manage teachers, student rosters, role permissions, white-label
              branding, and live AI usage from one clean workspace.
            </p>
          </div>

          {/* Step rail */}
          <ol className="space-y-3.5 max-w-md">
            {FLOW.map((label, i) => {
              const done = i < activeIdx;
              const current = i === activeIdx;
              return (
                <li key={label} className="flex items-center gap-3.5">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold border transition-colors ${
                      done
                        ? "bg-indigo-500 border-indigo-500 text-white"
                        : current
                          ? "border-indigo-400 bg-indigo-500/15 text-indigo-400"
                          : "border-white/[0.12] bg-white/[0.03] text-zinc-500 rb-surface-soft"
                    }`}
                  >
                    {done ? <Check size={13} /> : i + 1}
                  </span>
                  <span
                    className={`text-sm ${
                      current
                        ? "rb-text-main font-medium text-white"
                        : "rb-text-muted text-zinc-400"
                    }`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          {/* Mini React Bits bento preview */}
          <div className="grid grid-cols-3 gap-3 max-w-lg">
            {[
              { icon: Building2, label: "White-label", value: "Custom brand" },
              { icon: Users, label: "Batches", value: "All rosters" },
              { icon: ShieldCheck, label: "RBAC", value: "Role access" },
            ].map((item, idx) => (
              <SpotlightCard
                key={item.label}
                variant="dark"
                className="rb-surface p-3.5 rb-float-slow"
              >
                <div
                  style={{ animationDelay: `${idx * 0.4}s` }}
                  className="flex flex-col gap-1.5"
                >
                  <item.icon size={15} className="text-indigo-400" />
                  <p className="rb-text-subtle text-[11px] text-zinc-400">
                    {item.label}
                  </p>
                  <p className="rb-text-main text-xs font-semibold text-white">
                    {item.value}
                  </p>
                </div>
              </SpotlightCard>
            ))}
          </div>

          {/* Subtle sine dot-wave */}
          <div className="flex items-center gap-2 pt-1" aria-hidden>
            {Array.from({ length: 14 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-indigo-400/60"
                style={{
                  animation: "dotWave 2.4s ease-in-out infinite",
                  animationDelay: `${i * 0.12}s`,
                }}
              />
            ))}
          </div>
        </section>

        {/* Right auth card */}
        <SpotlightCard
          variant="dark"
          className="rb-surface p-7 sm:p-9 shadow-2xl rb-fade-up"
        >
          {step === "signin" ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="rb-pill inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                  Institution Portal
                </span>
                <span className="rb-text-subtle text-xs text-zinc-500">
                  Step 1 of 2
                </span>
              </div>

              <h2 className="rb-text-main mt-5 font-semibold text-2xl tracking-tight text-white">
                Admin sign in
              </h2>
              <p className="rb-text-muted mt-2 text-zinc-400 text-sm leading-relaxed">
                Use the Google account your institution added as an admin. New
                institution? We&apos;ll set you up in one step.
              </p>

              <div className="mt-7 relative rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 rb-surface-soft">
                <GoogleButton onCredential={onCredential} />
                {busy && (
                  <div className="absolute inset-0 rounded-xl bg-[#0b0b0f]/85 backdrop-blur-xs flex items-center justify-center">
                    <Loader size={30} label="Signing in" />
                  </div>
                )}
              </div>

              <p className="rb-text-muted mt-6 text-sm text-zinc-400">
                Student or teacher?{" "}
                <a
                  href={`${APP}/login`}
                  className="text-indigo-400 hover:text-indigo-300 hover:underline underline-offset-4 cursor-pointer"
                >
                  Sign in to the main app →
                </a>
              </p>
            </>
          ) : (
            <>
              <span className="rb-pill inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                Step 2 of 2 · New workspace
              </span>

              <h2 className="rb-text-main mt-5 font-semibold text-2xl tracking-tight text-white">
                Name your institution
              </h2>
              <p className="rb-text-muted mt-2 text-zinc-400 text-sm leading-relaxed">
                You&apos;ll be its owner. You can invite teachers and add admins
                next.
              </p>

              <label className="block mt-6">
                <span className="rb-text-subtle text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Institution name
                </span>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={160}
                  placeholder="e.g. Delhi Public School, Kolkata"
                  className="rb-surface-soft rb-text-main mt-2 w-full rounded-xl bg-white/[0.04] border border-white/[0.12] px-4 py-3 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-500 transition-colors"
                />
              </label>

              <button
                type="button"
                onClick={createInstitution}
                disabled={name.trim().length < 2 || busy}
                className="rb-btn-primary mt-5 w-full rounded-xl inline-flex items-center justify-center gap-2 bg-white text-zinc-950 font-medium text-sm px-6 py-3.5 hover:bg-zinc-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy && <Loader2 className="animate-spin" size={16} />}
                Continue →
              </button>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl text-sm border border-rose-500/40 bg-rose-500/10 text-rose-400 px-4 py-3"
            >
              {error}
            </p>
          )}

          <p className="rb-text-subtle rb-divider mt-6 pt-4 border-t border-white/[0.08] text-xs text-zinc-500">
            By continuing you agree to our Terms and Privacy Policy.
          </p>
        </SpotlightCard>
      </main>
    </div>
  );
}

function GoogleButton({ onCredential }: { onCredential: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  useEffect(() => {
    cb.current = onCredential;
  }, [onCredential]);
  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return console.error("NEXT_PUBLIC_GOOGLE_CLIENT_ID missing");
    const render = () => {
      if (!window.google || !ref.current) return false;
      ref.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (r) => r.credential && cb.current(r.credential),
      });
      window.google.accounts.id.renderButton(ref.current, {
        theme:
          document.documentElement.dataset.theme === "light"
            ? "outline"
            : "filled_black",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 320,
      });
      return true;
    };

    const t = setInterval(() => {
      if (render()) clearInterval(t);
    }, 100);

    const observer = new MutationObserver(() => {
      render();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      clearInterval(t);
      observer.disconnect();
    };
  }, []);
  return <div ref={ref} className="min-h-[44px] flex justify-center" />;
}
