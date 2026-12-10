"use client";

import { useEffect, useRef } from "react";

// Renders Google's sign-in button and hands the ID token to the parent.
export default function GoogleLoginButton({
  onCredential,
  theme,
  shape = "rectangular",
}: {
  onCredential: (googleToken: string) => void;
  theme?: "filled_black" | "outline";
  shape?: "rectangular" | "pill";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);

  useEffect(() => {
    cb.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) {
      console.error("Google Client ID missing");
      return;
    }

    const interval = setInterval(() => {
      if (!window.google || !ref.current) return;
      clearInterval(interval);

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) cb.current(response.credential);
        },
      });

      window.google.accounts.id.renderButton(ref.current, {
        theme: theme ?? (document.documentElement.dataset.theme === "dark" ? "filled_black" : "outline"),
        size: "large",
        shape,
        text: "continue_with",
        width: 320,
      });
    }, 100);

    return () => clearInterval(interval);
  }, [theme, shape]);

  return <div ref={ref} className="min-h-[44px] flex justify-center" />;
}
