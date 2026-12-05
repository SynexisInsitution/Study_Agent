"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Loader, Logo } from "@/components/brand/Logo";
import ThemeToggle from "@/components/landing/ThemeToggle";
import { APP } from "@/components/landing/content";
import api, { TOKEN_KEY, errMsg } from "@/lib/api";

type Step = "signin" | "institution";
const FLOW = ["Sign in with Google", "Set up your institution", "Manage batches, teachers & roles"];

type AuthData = { success: boolean; token: string; user: { role?: string | null }; needsRole: boolean };

// Same layout as the main app's login. After Google sign-in:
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
    api.get("/api/admin/me").then(() => router.replace("/dashboard")).catch(() => localStorage.removeItem(TOKEN_KEY));
  }, [router]);

  const onCredential = useCallback(async (googleToken: string) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<AuthData>("/api/auth", { token: googleToken });
      localStorage.setItem(TOKEN_KEY, data.token);
      if (data.needsRole) return setStep("institution");
      try {
        await api.get("/api/admin/me");
        router.replace("/dashboard");
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        setError(`This account is set up as a ${data.user.role}. Ask your institution's owner to add your email under Roles & access.`);
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }, [router]);

  const createInstitution = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<AuthData>("/api/auth/role", { role: "institution", institutionName: name.trim() });
      localStorage.setItem(TOKEN_KEY, data.token);
      router.replace("/dashboard");
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  const mono = "font-label";
  const activeIdx = step === "signin" ? 0 : 1;

  return (
    <div className="h-[100dvh] overflow-hidden w-full bg-paper text-char font-sans antialiased flex flex-col">
      <header className="border-b border-line">
        <div className="max-w-[1320px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between">
          <Link href="/" className="shrink-0" aria-label="Synexis home"><Logo /></Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto max-w-[1320px] w-full mx-auto px-6 lg:px-10 py-6 grid lg:grid-cols-[1fr_minmax(0,460px)] gap-12 items-center">
        <section className="hidden lg:block">
          <p className={`${mono} text-rust text-sm tracking-[0.25em] uppercase`}>
            {step === "signin" ? "01 · Sign in" : "02 · Your institution"}
          </p>
          <h1 className={`${mono} font-bold text-4xl xl:text-5xl leading-[1.1] tracking-tight mt-4 max-w-xl`}>
            One console for <span className="text-rust">every class</span> you run.
          </h1>
          <ol className="mt-8 border-l border-line pl-6 space-y-4 max-w-sm">
            {FLOW.map((f, i) => (
              <li key={f} className="relative">
                <span className={`absolute -left-[29px] top-1.5 w-2 h-2 ${i <= activeIdx ? "bg-rust" : "bg-line"}`} aria-hidden />
                <p className={`${mono} text-sm ${i === activeIdx ? "text-char font-semibold" : "text-stone"}`}>
                  {String(i + 1).padStart(2, "0")} · {f}
                  {i < activeIdx && <span className="text-rust"> ✓</span>}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border border-line bg-paper-2 p-6 sm:p-8">
          {step === "signin" ? (
            <>
              <h2 className={`${mono} font-bold text-2xl tracking-tight`}>Admin sign in</h2>
              <p className="mt-2 text-stone text-sm">
                Use the Google account your institution added as an admin. New institution? We&apos;ll set you up in one step.
              </p>
              <div className="mt-8 relative">
                <GoogleButton onCredential={onCredential} />
                {busy && (
                  <div className="absolute inset-0 bg-paper-2/80 flex items-center justify-center">
                    <Loader size={32} label="Signing in" />
                  </div>
                )}
              </div>
              <p className="mt-6 text-sm text-stone">
                Student or teacher? <a href={`${APP}/login`} className="text-rust hover:underline underline-offset-4">Sign in to the main app →</a>
              </p>
            </>
          ) : (
            <>
              <h2 className={`${mono} font-bold text-2xl tracking-tight`}>Name your institution</h2>
              <p className="mt-2 text-stone text-sm">You&apos;ll be its owner. You can invite teachers and add admins next.</p>
              <label className="block mt-5">
                <span className={`${mono} text-xs uppercase tracking-[0.2em] text-stone`}>Institution name</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={160}
                  placeholder="e.g. Delhi Public School, Kolkata"
                  className="mt-2 w-full bg-paper border border-line px-4 py-2.5 outline-none focus:border-rust"
                />
              </label>
              <button
                type="button"
                onClick={createInstitution}
                disabled={name.trim().length < 2 || busy}
                className={`${mono} mt-5 w-full inline-flex items-center justify-center gap-2 bg-rust text-paper-2 px-6 py-3.5 hover:bg-rust-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
              >
                {busy && <Loader2 className="animate-spin" size={16} />} Continue →
              </button>
            </>
          )}

          {error && <p role="alert" className="mt-4 text-sm border border-rust/40 text-rust px-4 py-3">{error}</p>}

          <p className="mt-6 pt-4 border-t border-line text-xs text-stone">By continuing you agree to our Terms and Privacy Policy.</p>
        </section>
      </main>
    </div>
  );
}

function GoogleButton({ onCredential }: { onCredential: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  useEffect(() => { cb.current = onCredential; }, [onCredential]);
  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return console.error("NEXT_PUBLIC_GOOGLE_CLIENT_ID missing");
    const t = setInterval(() => {
      if (!window.google || !ref.current) return;
      clearInterval(t);
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => r.credential && cb.current(r.credential) });
      window.google.accounts.id.renderButton(ref.current, {
        theme: document.documentElement.dataset.theme === "dark" ? "filled_black" : "outline",
        size: "large", shape: "rectangular", text: "continue_with", width: 320,
      });
    }, 100);
    return () => clearInterval(t);
  }, []);
  return <div ref={ref} className="min-h-[44px] flex justify-center" />;
}
