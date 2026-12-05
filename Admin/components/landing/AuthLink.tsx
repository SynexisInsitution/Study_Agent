"use client";

import { useRouter } from "next/navigation";
import { TOKEN_KEY } from "@/lib/api";

// Signed-in admins go straight to the dashboard; everyone else to /login.
export default function AuthLink({ className, children, id }: { className?: string; children: React.ReactNode; id?: string }) {
  const router = useRouter();
  const go = () => router.push(localStorage.getItem(TOKEN_KEY) ? "/dashboard" : "/login");
  return <button id={id} onClick={go} className={className}>{children}</button>;
}
