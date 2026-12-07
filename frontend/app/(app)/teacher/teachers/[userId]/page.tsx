"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Mail, Building2, BookOpen, Star, Clock, ArrowLeft, ShieldCheck } from "lucide-react";
import api from "@/lib/axios/api";
import { useTeacherPolicy } from "@/lib/teacherPolicy";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, Empty } from "@/components/teacher/classrooms";

type SubjectRow = {
  _id: string;
  subject: string;
  subjectCode: string;
  credits: number | null;
  hoursPerWeek: number | null;
  startDate: string | null;
  endDate: string | null;
  batchId: string;
  batchName: string;
  batchCode: string;
};

type AdvisingRow = {
  _id: string;
  name: string;
  code: string;
  year: string;
};

type ProfileData = {
  institution: { _id: string; name: string };
  teacher: {
    userId: string;
    name: string;
    email: string;
    profilePicture: string | null;
    joinedAt: string | null;
    roleName: string;
  };
  subjects: SubjectRow[];
  advising: AdvisingRow[];
};

const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

export default function TeacherProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const policy = useTeacherPolicy();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/api/teacher/teachers/${encodeURIComponent(userId)}/profile`)
      .then((r) => setData(r.data))
      .catch((e) => setError(e?.response?.data?.message || "Teacher profile not found"));
  }, [userId]);

  if (error) {
    return (
      <div className="p-6 max-w-4xl">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-sm text-stone hover:text-char mb-4 cursor-pointer"
        >
          <ArrowLeft size={15} /> Back
        </button>
        <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">
          {error}
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="h-full flex items-center justify-center py-20">
        <Loader size={44} label="Loading teacher profile" />
      </div>
    );
  }

  const { teacher: t, institution, subjects, advising } = data;
  const displayName = t.name || t.email || "Teacher";

  return (
    <div className="w-full px-5 lg:px-8 py-6 space-y-6 max-w-5xl">
      <PageHeader
        crumbs={[
          { label: "Teacher", href: "/teacher" },
          { label: "Classrooms", href: "/teacher/classrooms" },
          { label: displayName },
        ]}
        title={displayName}
        sub={`${t.roleName} · ${institution.name}`}
      />

      {/* Profile Header Card */}
      <div className="card p-6 flex flex-wrap items-start gap-4">
        {t.profilePicture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.profilePicture} alt={displayName} referrerPolicy="no-referrer" className="size-16 rounded-full object-cover border border-line" />
        ) : (
          <span className="size-16 rounded-full bg-rust/12 text-rust text-xl font-semibold grid place-items-center shrink-0">
            {displayName[0].toUpperCase()}
          </span>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-char">{displayName}</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-rust/12 text-rust px-2.5 py-0.5 text-[11px] font-medium">
              <ShieldCheck size={12} /> {t.roleName}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-2 text-sm text-stone">
            {t.email && (
              <span className="inline-flex items-center gap-1.5">
                <Mail size={14} /> {t.email}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Building2 size={14} /> {institution.name}
            </span>
            {t.joinedAt && <span>Joined {fmtDate(t.joinedAt)}</span>}
          </div>
        </div>
      </div>

      {/* Subjects Taught */}
      <section className="space-y-3">
        <h3 className="font-label font-semibold flex items-center gap-2">
          <BookOpen size={16} className="text-rust" /> Subjects taught ({subjects.length})
        </h3>
        {subjects.length === 0 ? (
          <Empty title="No subjects assigned">This teacher has not been assigned any subjects yet.</Empty>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {subjects.map((s) => {
              const href = policy.isHod ? `/teacher/department/classes/${s.batchId}` : `/teacher/batches/${s.batchId}`;
              return (
                <Link key={s._id} href={href} className="card p-5 space-y-2 hover:border-rust transition-colors block group">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-base text-char truncate group-hover:text-rust">{s.subject}</p>
                      <p className="text-xs text-stone truncate">
                        {[s.batchName, s.subjectCode].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {s.credits != null && (
                      <span className="rounded-full bg-paper border border-line px-2.5 py-0.5 text-[11px] font-label text-stone shrink-0">
                        {s.credits} credits
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-stone pt-1">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {s.hoursPerWeek != null && (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} /> {s.hoursPerWeek} h/wk
                        </span>
                      )}
                      {(s.startDate || s.endDate) && (
                        <span>
                          {fmtDate(s.startDate)} – {fmtDate(s.endDate)}
                        </span>
                      )}
                    </div>
                    {policy.isHod && <span className="text-rust font-medium">View class →</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Faculty Advisor Classes */}
      {advising.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-label font-semibold flex items-center gap-2">
            <Star size={16} className="text-[#2f6f6a]" /> Faculty advisor ({advising.length})
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            {advising.map((b) => (
              <Link key={b._id} href={policy.isHod ? `/teacher/department/classes/${b._id}` : `/teacher/batches/${b._id}`} className="card p-5 hover:border-rust transition-colors">
                <p className="font-semibold text-base text-char">{b.name}</p>
                <p className="text-xs text-stone mt-1">{[b.code, b.year].filter(Boolean).join(" · ") || "Class"}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
