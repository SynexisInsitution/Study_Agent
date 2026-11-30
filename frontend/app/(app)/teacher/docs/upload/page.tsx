"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { openUploadDoc } from "@/components/teacher/UploadDocModal";

/** Upload is a modal now; direct visits land on the docs list with it open. */
export default function UploadDocRedirect() {
  const router = useRouter();
  const q = useSearchParams();
  useEffect(() => {
    router.replace("/teacher/docs");
    setTimeout(() => openUploadDoc(q.get("class") || undefined), 300);
  }, [router, q]);
  return null;
}
