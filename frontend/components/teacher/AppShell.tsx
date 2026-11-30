"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import TeacherShell from "./TeacherShell";
import { PageLoader } from "@/components/brand/Logo";

// Picks the workspace by role.
//   teacher / institution_admin → /teacher/** inside TeacherShell
//   everyone else (students)    → /student/** (student workspace is being rebuilt)
const TEACHER_SHARED = ["/teacher", "/access", "/dashboard", "/viva/results"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const [role, setRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let r: string | null = null;
    try { r = JSON.parse(localStorage.getItem("user") || "{}")?.role ?? null; } catch {}
    setTimeout(() => setRole(r), 0);
  }, []);

  const isTeacher = role === "teacher" || role === "institution_admin";
  const teacherOk = TEACHER_SHARED.some((p) => pathname.startsWith(p));
  const studentOk = pathname.startsWith("/student");

  useEffect(() => {
    if (role === undefined) return;
    if (isTeacher && !teacherOk) router.replace("/teacher");
    if (!isTeacher && !studentOk) router.replace("/student");
  }, [role, isTeacher, teacherOk, studentOk, router]);

  if (role === undefined) return <PageLoader />;
  if (isTeacher) return teacherOk ? <TeacherShell>{children}</TeacherShell> : <PageLoader />;
  return studentOk ? <div className="app-surface h-[100dvh] w-full overflow-y-auto bg-paper text-char font-sans antialiased">{children}</div> : <PageLoader />;
}
