"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Star, Users, BookOpen, Clock, User } from "lucide-react";
import api from "@/lib/axios/api";

type Teach = { classroomId: string; subjectId: string | null; subject: string | null; subjectCode: string; teacherId?: string | null; teacherName?: string | null; credits: number | null; hoursPerWeek: number | null; startDate: string | null; endDate: string | null };
type B = { _id: string; departmentId?: string | null; departmentName?: string | null; teaching: Teach[]; name: string; code: string; year: string; isAdvisor: boolean; advisorId?: string | null; advisor: string | null; groups: { _id: string }[]; studentCount: number; teachers: string[] };
type Card = { key: string; href: string; role: "subject" | "advisor"; b: B; t?: Teach };

const fmt = (v: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "?");

/**
 * Institution classes for this teacher. Each subject they teach is its own classroom card;
 * being faculty advisor is a separate card that opens the whole-class view (all subjects).
 */
export default function AssignedBatches({ q = "", onCount }: { q?: string; onCount?: (n: number) => void }) {
  const router = useRouter();
  const [data, setData] = useState<{ batches: B[]; institution: { name: string } | null } | null>(null);
  useEffect(() => {
    api.get("/api/teacher/batches")
      .then((r) => setData(r.data))
      .catch(() => setData({ batches: [], institution: null }));
  }, []);

  const cards: Card[] = (data?.batches || []).flatMap((b) => [
    ...(b.isAdvisor ? [{ key: `${b._id}-fa`, href: `/teacher/batches/${b._id}`, role: "advisor" as const, b }] : []),
    ...(b.teaching || []).map((t) => ({ key: t.classroomId, href: `/teacher/classrooms/${t.classroomId}`, role: "subject" as const, b, t })),
  ]);
  useEffect(() => { if (data) onCount?.(data.institution ? cards.length : 0); }, [data, onCount, cards.length]);
  if (!data?.institution || !cards.length) return null;
  const s = q.toLowerCase();
  const list = cards.filter((c) => !s || `${c.b.name} ${c.t?.subject || ""}`.toLowerCase().includes(s));
  if (!list.length) return null;
  const inst = data.institution.name;

  const faList = list.filter((c) => c.role === "advisor");
  const courseList = list.filter((c) => c.role === "subject");

  const renderCard = ({ key, href, role, b, t }: Card) => (
    <Link key={key} href={href} className={`group card min-w-0 p-6 hover:border-rust transition-colors ${role === "advisor" ? "border-[#2f6f6a]/40" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {role === "advisor" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#2f6f6a]/12 text-[#2f6f6a] px-2.5 py-0.5 text-[11px] font-medium"><Star size={11} /> Faculty advisor</span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium"><BookOpen size={11} /> Course assigned</span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full bg-line/60 text-stone px-2.5 py-0.5 text-[11px] max-w-full"><Building2 size={11} className="shrink-0" /><span className="truncate">{inst}</span></span>
        {b.departmentName && (
          <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium max-w-full">
            <span className="truncate">{b.departmentName}</span>
          </span>
        )}
      </div>
      <p className="font-semibold text-lg truncate mt-3 group-hover:text-rust">{role === "subject" && t?.subject ? t.subject : b.name}</p>
      <p className="text-xs text-stone truncate">
        {role === "subject" && t?.subject ? [b.name, t.subjectCode].filter(Boolean).join(" · ") : [b.code, b.year].filter(Boolean).join(" · ") || "Class"}
      </p>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 font-label text-xs text-stone">
        <span className="inline-flex items-center gap-1.5"><Users size={13} /><b className="text-char">{b.studentCount}</b> {b.studentCount === 1 ? "student" : "students"}</span>
        {role === "subject" && t?.credits != null && <span><b className="text-char">{t.credits}</b> credits</span>}
        {role === "subject" && t?.hoursPerWeek != null && <span className="inline-flex items-center gap-1"><Clock size={12} /><b className="text-char">{t.hoursPerWeek}</b> h/wk</span>}
      </div>
      {role === "subject" && t?.teacherName && (
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-stone truncate">
          <User size={12} className="shrink-0 text-rust" />
          <span>Teacher:</span>
          {t.teacherId ? (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/teacher/teachers/${t.teacherId}`); }}
              className="font-medium text-char hover:text-rust hover:underline truncate cursor-pointer"
            >
              {t.teacherName}
            </button>
          ) : (
            <span className="font-medium text-char truncate">{t.teacherName}</span>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-stone truncate">
        {role === "advisor" ? "Whole class · results across every subject"
          : t?.startDate || t?.endDate ? `${fmt(t.startDate)} – ${fmt(t.endDate)}` : b.advisor ? `Advisor: ${b.advisor}` : "No advisor yet"}
      </p>
    </Link>
  );

  return (
    <div className="space-y-6">
      {faList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Star size={15} className="text-[#2f6f6a]" />
            <h2 className="font-label font-semibold">Faculty advisor · {inst}</h2>
            <span className="text-xs text-stone">({faList.length})</span>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{faList.map(renderCard)}</div>
        </section>
      )}
      {courseList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen size={15} className="text-rust" />
            <h2 className="font-label font-semibold">Courses assigned · {inst}</h2>
            <span className="text-xs text-stone">({courseList.length})</span>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{courseList.map(renderCard)}</div>
        </section>
      )}
    </div>
  );
}
