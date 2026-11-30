"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SECTIONS, sectionFor } from "@/components/teacher/TeacherShell";

// Placeholder for every teacher route until its page is built.
// Shows where you are and what this page will contain.
export default function TeacherSectionPage() {
  const pathname = usePathname() || "/teacher";
  const section = sectionFor(pathname);
  const link = SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.links)).find((l) => l.href === pathname);
  const crumbs = pathname.replace(/^\/teacher\/?/, "").split("/").filter(Boolean);
  const title = link?.label || (crumbs.length > 1 ? crumbs[crumbs.length - 1].replace(/-/g, " ") : section.label);

  return (
    <div className="w-full px-5 lg:px-7 py-5">
      <nav aria-label="Breadcrumb" className="font-label text-xs uppercase tracking-[0.18em] text-stone flex gap-2">
        <Link href="/teacher" className="hover:text-rust">Teacher</Link>
        {crumbs.map((c, i) => (
          <span key={i} className="flex gap-2"><span>/</span><span className={i === crumbs.length - 1 ? "text-rust" : ""}>{c.replace(/-/g, " ")}</span></span>
        ))}
      </nav>
      <h1 className="font-label font-bold text-3xl tracking-tight mt-4 capitalize">{title}</h1>
      <div className="mt-8 border border-dashed border-line bg-paper-2 p-10 text-center">
        <p className="font-label text-sm text-stone">This page is part of the teacher workspace and will be built next.</p>
        <p className="text-sm text-stone mt-2">Section: <span className="text-char">{section.label}</span> · Route: <code className="text-char">{pathname}</code></p>
      </div>
    </div>
  );
}
