"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Mic,
  Send,
  Sparkles,
  Video,
  Workflow,
} from "lucide-react";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { AudienceToggle } from "./AudienceLanding";

type Round = {
  id: string;
  step: string;
  title: string;
  short: string;
  desc: string;
  Icon: typeof FileSearch;
  integrations: string[];
  previewTitle: string;
  previewLines: { label: string; value: string; status?: "live" | "done" }[];
};

const ROUNDS: Round[] = [
  {
    id: "screening",
    step: "01",
    title: "AI Resume & Rubric Screening",
    short: "Auto-shortlist",
    desc: "Every applicant is evaluated against your role rubric—skills, project depth, and constraints—so recruiters only review qualified candidates.",
    Icon: FileSearch,
    integrations: ["ATS Sync", "Rubric Engine", "Email Alerts"],
    previewTitle: "Round 01 · Screening Queue",
    previewLines: [
      { label: "Applicants parsed", value: "142 resumes", status: "done" },
      { label: "Rubric match ≥ 80%", value: "19 shortlisted", status: "live" },
      { label: "Auto-invite sent", value: "Round 02 Viva", status: "done" },
    ],
  },
  {
    id: "viva",
    step: "02",
    title: "Spoken AI Technical Viva",
    short: "Voice assessment",
    desc: "An adaptive voice examiner interviews candidates on system design, core fundamentals, and their own projects with real-time follow-up probes.",
    Icon: Mic,
    integrations: ["Voice AI", "Role Docs", "Transcript"],
    previewTitle: "Round 02 · Live AI Viva",
    previewLines: [
      { label: "Format", value: "15-min spoken viva", status: "live" },
      { label: "Follow-up depth", value: "Adaptive probing", status: "done" },
      { label: "Scoring", value: "Per-topic rubric", status: "done" },
    ],
  },
  {
    id: "calendar",
    step: "03",
    title: "Calendar & Google Meet Sync",
    short: "Zero back-and-forth",
    desc: "Once a candidate clears the AI viva, Synexis checks interviewer availability, books the slot on Google Calendar, and attaches a Meet link.",
    Icon: Calendar,
    integrations: ["Google Calendar", "Google Meet", "Reminders"],
    previewTitle: "Round 03 · Auto-Scheduled",
    previewLines: [
      { label: "Calendar sync", value: "Panel availability matched", status: "done" },
      { label: "Meeting link", value: "meet.google.com/syn-x9k", status: "live" },
      { label: "Reminders", value: "24h & 15m before", status: "done" },
    ],
  },
  {
    id: "panel",
    step: "04",
    title: "Panel Brief & Final Scorecard",
    short: "Hire decision",
    desc: "Interviewers walk into the final Meet with a concise brief—viva transcript, strengths, weak spots, and a structured hire recommendation.",
    Icon: ClipboardCheck,
    integrations: ["Scorecard", "Slack Digest", "Offer Workflow"],
    previewTitle: "Round 04 · Decision Brief",
    previewLines: [
      { label: "Viva score", value: "88 / 100", status: "done" },
      { label: "Flagged strengths", value: "Distributed systems, SQL", status: "done" },
      { label: "Recommendation", value: "Strong Hire", status: "live" },
    ],
  },
];

const INTEGRATIONS = [
  { name: "Google Calendar", desc: "Two-way panel availability & auto-booking.", Icon: Calendar },
  { name: "Google Meet", desc: "Instant meeting links & calendar invites.", Icon: Video },
  { name: "AI Viva Agent", desc: "24/7 spoken screening grounded in role docs.", Icon: Bot },
  { name: "ATS & Webhooks", desc: "Push scorecards & transcripts to your stack.", Icon: Workflow },
];

const ROUND_OPTIONS = [
  "AI Resume Screening",
  "Spoken AI Viva",
  "Calendar & Meet Sync",
  "Panel Scorecard",
];

const JOB_STAGES = [
  { name: "Post role & rubric", detail: "Upload JD, must-have skills, and evaluation criteria." },
  { name: "AI resume screening", detail: "Every applicant is ranked against your rubric automatically." },
  { name: "Spoken AI tech viva", detail: "Voice agent probes fundamentals and project depth 24/7." },
  { name: "Calendar & Meet sync", detail: "Checks panel availability and sends Google Meet invites." },
  { name: "Panel brief & scorecard", detail: "Interviewers receive transcripts, scores, and weak spots." },
  { name: "Offer & ATS sync", detail: "Final hire decision synced back to your hiring stack." },
];

function CompanyFlowDiagram() {
  return (
    <SpotlightCard variant="dark" className="rb-surface p-6 lg:p-7">
      <div className="relative grid grid-cols-[1fr_auto] gap-6 items-start">
        <div>
          <p className="text-center text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase mb-5">
            Hiring pipeline
          </p>
          <div className="flex flex-col items-center">
            <div className="rb-surface-soft rounded-xl border border-white/[0.1] bg-white/[0.04] px-5 py-2.5 text-sm font-semibold rb-text-main">
              Role &amp; Rubric Published
            </div>
            <div className="w-px h-5 bg-white/[0.14] rb-divider" />
            <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
              {["Resume match", "Role skills", "Availability"].map((b) => (
                <div
                  key={b}
                  className="rb-surface-soft rounded-xl border border-white/[0.08] bg-white/[0.03] text-xs text-center py-2.5 px-2 text-zinc-300 rb-text-main"
                >
                  {b}
                </div>
              ))}
            </div>
            <div className="w-px h-5 bg-white/[0.14] rb-divider" />
            <div className="rb-surface-soft rounded-xl border border-white/[0.1] bg-white/[0.03] w-full max-w-md p-4">
              <div className="flex justify-between text-xs font-medium">
                <span className="rb-text-main text-white">Shortlisted applicants</span>
                <span className="text-indigo-400 font-semibold">19 / 142</span>
              </div>
              <div className="mt-3 flex justify-around">
                {Array.from({ length: 10 }, (_, i) => (
                  <span
                    key={i}
                    className={`w-2.5 h-2.5 rounded-full ${i % 2 === 0 ? "bg-indigo-400" : "bg-white/15"}`}
                  />
                ))}
              </div>
            </div>
            <p className="text-[11px] font-medium tracking-wider uppercase text-indigo-400 my-2.5">
              ▸ 24/7 AI screening
            </p>
            <div className="w-full max-w-md rounded-xl p-4 border border-dashed border-indigo-400/50 bg-indigo-500/[0.06]">
              <div className="flex justify-between text-xs font-medium uppercase tracking-wider">
                <span className="text-indigo-400">Spoken AI Technical Viva</span>
                <span className="text-indigo-400 font-semibold">LIVE</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {["System design", "Projects", "Follow-ups"].map((r) => (
                  <div
                    key={r}
                    className="rb-surface-soft rounded-lg border border-white/[0.08] bg-white/[0.04] text-xs text-center py-2 rb-text-main"
                  >
                    {r}
                  </div>
                ))}
              </div>
            </div>
            <p className="text-[11px] font-medium tracking-wider uppercase text-indigo-400 my-2.5">
              ▸ Auto-scheduled on Calendar
            </p>
            <div className="w-full max-w-md rounded-xl p-4 border border-indigo-400/50 bg-indigo-500/[0.08] flex items-center justify-between">
              <span className="text-sm font-medium rb-text-main">Final panel brief &amp; Meet link</span>
              <span className="text-indigo-400 font-semibold text-sm">Ready</span>
            </div>
          </div>
        </div>
        <div className="hidden xl:block border-l border-white/[0.08] rb-divider pl-5 w-52">
          <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-zinc-500 rb-text-subtle mb-5">
            Stages
          </p>
          <ol className="space-y-4">
            {JOB_STAGES.map((s) => (
              <li key={s.name} className="group relative">
                <span className="absolute -left-[25px] top-1.5 w-2 h-2 rounded-full bg-indigo-400" aria-hidden />
                <p className="text-xs font-medium text-zinc-300 rb-text-main group-hover:text-indigo-400 transition-colors cursor-default">
                  {s.name}
                </p>
                <p className="text-[11px] text-zinc-500 rb-text-subtle max-h-0 overflow-hidden group-hover:max-h-20 transition-all duration-300">
                  {s.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </SpotlightCard>
  );
}

export default function CompanyRecruiterShowcase() {
  const [activeRound, setActiveRound] = useState(0);
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [hiringVolume, setHiringVolume] = useState("5–15 hires / quarter");
  const [calendarProvider, setCalendarProvider] = useState("Google Workspace (Calendar + Meet)");
  const [selectedRounds, setSelectedRounds] = useState<string[]>(ROUND_OPTIONS);
  const [notes, setNotes] = useState("");
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const current = ROUNDS[activeRound];

  const toggleRound = (r: string) => {
    setSelectedRounds((prev) =>
      prev.includes(r) ? (prev.length > 1 ? prev.filter((x) => x !== r) : prev) : [...prev, r]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !email.trim()) return;
    const code = `SYN-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    setSubmittedRef(code);
  };

  return (
    <main>
      {/* Hero */}
      <section className="max-w-[1280px] mx-auto px-6 lg:px-10 pt-14 lg:pt-24 pb-20 grid lg:grid-cols-[1fr_1.05fr] gap-12 lg:gap-16 items-center">
        <div className="rb-fade-up">
          <span className="rb-pill inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-300">
            <Sparkles size={13} className="text-indigo-400" />
            Synexis for Companies
          </span>
          <h1 className="rb-text-main mt-6 font-semibold text-4xl sm:text-5xl lg:text-6xl leading-[1.06] tracking-tight text-white">
            Hire faster with an AI-managed multi-round pipeline.
          </h1>
          <div className="mt-8">
            <AudienceToggle active="companies" />
          </div>
          <p className="rb-text-muted mt-6 text-lg text-zinc-400 leading-relaxed max-w-xl">
            From resume screening and spoken AI technical vivas to automatic Google Calendar &amp; Meet scheduling—every recruiting round runs in one connected flow.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#raise-request"
              className="rb-btn-primary rounded-full inline-flex items-center gap-2 bg-white text-zinc-950 font-medium px-6 py-3.5 text-sm hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              Raise a hiring request <ArrowRight size={15} />
            </a>
            <a
              href="#rounds"
              className="rb-btn-ghost rounded-full inline-flex items-center gap-2 border border-white/[0.14] bg-white/[0.04] text-white font-medium px-6 py-3.5 text-sm hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              Explore 4-round flow
            </a>
          </div>
        </div>
        <CompanyFlowDiagram />
      </section>

      {/* Interactive 4-round showcase */}
      <section id="rounds" className="rb-divider border-t border-white/[0.08] scroll-mt-20">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-20">
          <p className="text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase">Multi-round automation</p>
          <h2 className="rb-text-main font-semibold text-3xl lg:text-4xl mt-3 tracking-tight text-white">
            One pipeline. Four automated rounds.
          </h2>

          <div className="mt-10 grid lg:grid-cols-[0.95fr_1.05fr] gap-8 items-start">
            <div className="space-y-3">
              {ROUNDS.map((r, idx) => {
                const active = idx === activeRound;
                const Icon = r.Icon;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRound(idx)}
                    className={`w-full text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                      active
                        ? "rb-surface border-indigo-400/50 bg-indigo-500/[0.08]"
                        : "rb-surface border-white/[0.08] bg-[#0b0b0f] hover:border-white/[0.16]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-semibold text-indigo-400">{r.step}</span>
                        <Icon size={16} className="text-indigo-400" />
                        <span className="rb-text-main font-semibold text-white">{r.title}</span>
                      </div>
                      <span className="rb-pill rounded-full border border-white/[0.1] px-2.5 py-0.5 text-[11px] text-zinc-400">
                        {r.short}
                      </span>
                    </div>
                    <p className="rb-text-muted mt-2 text-sm text-zinc-400 leading-relaxed">{r.desc}</p>
                  </button>
                );
              })}
            </div>

            <SpotlightCard variant="dark" className="rb-surface overflow-hidden">
              <div className="rb-divider flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
                <span className="rb-text-main font-semibold text-sm text-white">{current.previewTitle}</span>
                <span className="text-xs rounded-full border border-indigo-400/40 bg-indigo-500/10 text-indigo-400 px-3 py-1">
                  Automated
                </span>
              </div>
              <div className="p-6 space-y-4">
                {current.previewLines.map((line) => (
                  <div
                    key={line.label}
                    className="rb-surface-soft flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm"
                  >
                    <span className="rb-text-muted text-zinc-400">{line.label}</span>
                    <span className={line.status === "live" ? "text-indigo-400 font-semibold" : "rb-text-main font-medium text-white"}>
                      {line.value}
                    </span>
                  </div>
                ))}
                <div className="pt-2 flex flex-wrap gap-2">
                  {current.integrations.map((tag) => (
                    <span key={tag} className="rb-pill text-xs rounded-full border border-white/[0.1] px-3 py-1 bg-white/[0.04]">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* Integrations */}
      <section className="rb-divider border-t border-white/[0.08]">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {INTEGRATIONS.map(({ name, desc, Icon }) => (
            <SpotlightCard key={name} variant="dark" className="rb-surface p-6">
              <Icon size={20} className="text-indigo-400" />
              <p className="rb-text-main mt-4 font-semibold text-white">{name}</p>
              <p className="rb-text-muted mt-1.5 text-sm text-zinc-400">{desc}</p>
            </SpotlightCard>
          ))}
        </div>
      </section>

      {/* Hiring request CTA */}
      <section id="raise-request" className="max-w-[1280px] mx-auto px-6 lg:px-10 pb-20 pt-8 scroll-mt-20">
        <SpotlightCard variant="dark" className="rb-surface p-8 lg:p-12 grid lg:grid-cols-[0.9fr_1.1fr] gap-10 items-start">
          <div>
            <p className="text-indigo-400 text-xs font-semibold tracking-[0.2em] uppercase">Get started</p>
            <h2 className="rb-text-main font-semibold text-3xl mt-3 leading-tight tracking-tight text-white">
              Launch your automated hiring pipeline.
            </h2>
            <p className="rb-text-muted mt-4 text-base text-zinc-400 leading-relaxed">
              Tell us which rounds you want automated and which calendar stack your team uses. We&apos;ll provision your recruiter workspace.
            </p>
          </div>

          <div>
            {submittedRef ? (
              <div className="rb-surface-soft rounded-2xl border border-indigo-400/40 bg-indigo-500/[0.06] p-8 text-center">
                <CheckCircle2 size={32} className="text-indigo-400 mx-auto" />
                <p className="mt-4 text-xs font-mono uppercase tracking-[0.18em] text-indigo-400">
                  Request Raised · {submittedRef}
                </p>
                <h3 className="rb-text-main mt-2 text-xl font-semibold text-white">
                  We&apos;ve received your pipeline request
                </h3>
                <p className="rb-text-muted mt-2 text-sm text-zinc-400">
                  We&apos;ll reach out to <span className="rb-text-main font-medium text-white">{email}</span> with your{" "}
                  <span className="rb-text-main font-medium text-white">{company}</span> setup ({selectedRounds.length} rounds · {calendarProvider}).
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedRef(null)}
                  className="rb-btn-ghost mt-6 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  Submit another request
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="rb-text-muted text-xs text-zinc-400">Company name</span>
                    <input
                      required
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Acme Labs"
                      className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400 transition-all"
                    />
                  </label>
                  <label className="block">
                    <span className="rb-text-muted text-xs text-zinc-400">Work email</span>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="hiring@acmelabs.com"
                      className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400 transition-all"
                    />
                  </label>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="rb-text-muted text-xs text-zinc-400">Primary role / department</span>
                    <input
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="e.g. Backend Engineer, Sales"
                      className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400 transition-all"
                    />
                  </label>
                  <label className="block">
                    <span className="rb-text-muted text-xs text-zinc-400">Hiring volume</span>
                    <select
                      value={hiringVolume}
                      onChange={(e) => setHiringVolume(e.target.value)}
                      className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-[#0D0D12] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-400"
                    >
                      <option>1–4 hires / quarter</option>
                      <option>5–15 hires / quarter</option>
                      <option>15–50 hires / quarter</option>
                      <option>50+ hires / quarter</option>
                    </select>
                  </label>
                </div>

                <div>
                  <span className="rb-text-muted text-xs text-zinc-400 block mb-2">Rounds to automate</span>
                  <div className="flex flex-wrap gap-2">
                    {ROUND_OPTIONS.map((opt) => {
                      const on = selectedRounds.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleRound(opt)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-all cursor-pointer ${
                            on
                              ? "rb-btn-primary bg-white text-black border-white"
                              : "rb-surface-soft rb-text-muted bg-white/[0.03] text-zinc-400 border-white/[0.1]"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="rb-text-muted text-xs text-zinc-400">Calendar &amp; Meet integration</span>
                  <select
                    value={calendarProvider}
                    onChange={(e) => setCalendarProvider(e.target.value)}
                    className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-[#0D0D12] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-400"
                  >
                    <option>Google Workspace (Calendar + Meet)</option>
                    <option>Microsoft 365 (Outlook + Teams)</option>
                    <option>Calendly / Custom ATS Webhook</option>
                  </select>
                </label>

                <label className="block">
                  <span className="rb-text-muted text-xs text-zinc-400">Additional notes (optional)</span>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Share any ATS tools, custom rubrics, or timeline..."
                    className="rb-surface-soft rb-text-main mt-1.5 w-full rounded-xl bg-white/[0.03] border border-white/[0.1] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400 transition-all resize-none"
                  />
                </label>

                <button
                  type="submit"
                  className="rb-btn-primary w-full rounded-full bg-white text-black hover:bg-zinc-200 px-6 py-3 text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send size={14} /> Raise hiring request
                </button>
              </form>
            )}
          </div>
        </SpotlightCard>
      </section>
    </main>
  );
}
