"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import api, { TOKEN_KEY, errMsg } from "@/lib/api";

// Google sign-in → existing /api/auth → then /api/admin/me decides if this account may use the panel.
export default function LoginPage() {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return setError("NEXT_PUBLIC_GOOGLE_CLIENT_ID is missing in Admin/.env.local");

    const onCredential = async (googleToken: string) => {
      setBusy(true);
      setError(null);
      try {
        const { data } = await api.post("/api/auth", { token: googleToken });
        localStorage.setItem(TOKEN_KEY, data.token);
        await api.get("/api/admin/me"); // 403 if not an admin anywhere
        router.replace("/");
      } catch (e) {
        localStorage.removeItem(TOKEN_KEY);
        setError(errMsg(e));
      } finally {
        setBusy(false);
      }
    };

    const t = setInterval(() => {
      if (!window.google || !ref.current) return;
      clearInterval(t);
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => r.credential && onCredential(r.credential) });
      window.google.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", text: "continue_with", width: 300 });
    }, 100);
    return () => clearInterval(t);
  }, [router]);

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="w-full max-w-sm bg-paper-2 border border-line rounded-2xl p-8 text-center">
        <div className="size-12 rounded-xl bg-brand text-white grid place-items-center font-bold text-lg mx-auto">S</div>
        <h1 className="text-xl font-semibold mt-4">Admin panel</h1>
        <p className="text-sm text-stone mt-1 mb-6">Sign in with the Google account your institution added as an admin.</p>
        <div ref={ref} className="min-h-[44px] flex justify-center" />
        {busy && <p className="text-sm text-stone mt-4">Checking access…</p>}
        {error && <p className="text-sm text-red-700 mt-4">{error}</p>}
      </div>
    </main>
  );
}
