"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Staff channels were removed; Chat is now "Ask Synexis".
export default function ChatRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/chat/ai"); }, [router]);
  return null;
}
