"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import TeacherShell from "./TeacherShell";
import StudentShell from "@/components/student/StudentShell";
import { PageLoader } from "@/components/brand/Logo";
import NavigationFeedback from "@/components/ui/NavigationFeedback";

// Picks the workspace by role.
//   teacher / institution_admin → /teacher/** inside TeacherShell
//   everyone else (students)    → /student/** (student workspace is being rebuilt)
const TEACHER_SHARED = ["/teacher", "/access", "/viva/results"];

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
  if (isTeacher) {
    return teacherOk ? (
      <>
        <NavigationFeedback />
        <TeacherShell>{children}</TeacherShell>
      </>
    ) : <PageLoader />;
  }
  return studentOk ? (
    <>
      <NavigationFeedback />
      <StudentShell>{children}</StudentShell>
    </>
  ) : <PageLoader />;
}
