import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  GraduationCap,
  Layers,
  Mic,
  Sparkles,
  User,
} from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import AuthLink from "@/components/landing/AuthLink";
import ThemeToggle from "@/components/landing/ThemeToggle";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";
import Squares from "@/components/reactbits/Squares";
import Magnet from "@/components/reactbits/Magnet";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import { AUDIENCES, getContent, type Audience, type Feature, type Flow } from "./content";

const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold shadow-[0_0_24px_rgba(255,255,255,0.18)] hover:bg-zinc-200 transition-all active:scale-[0.985] cursor-pointer";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] text-zinc-200 px-6 py-3 text-sm font-medium hover:bg-white/[0.07] hover:border-white/25 transition-all active:scale-[0.985]";

// ─── Nav ───────────────────────────────────────────────────────────────────
export function LandingNav() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#060608]/80 backdrop-blur-md">
      <nav className="max-w-[1260px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between">
        <div className="flex items-center gap-9">
          <Link href="/" className="inline-flex items-center gap-2.5 group" aria-label="Synexis home">
            <LogoMark size={25} className="text-white transition-transform duration-300 group-hover:scale-105" />
            <span className="font-semibold tracking-tight text-[15px] text-white">Synexis</span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-mono text-zinc-400">
              AI
            </span>
          </Link>

          <ul className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <li><Link href="/" className="hover:text-white transition-colors">For Teachers</Link></li>
            <li><Link href="/institutions" className="hover:text-white transition-colors">Institutions</Link></li>
            <li><Link href="/companies" className="hover:text-white transition-colors">Companies</Link></li>
          </ul>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <AuthLink className="text-sm text-zinc-300 hover:text-white transition-colors px-3 py-1.5 cursor-pointer">
            Sign in
          </AuthLink>
          <AuthLink className="rounded-full bg-white text-black px-4 py-2 text-xs sm:text-sm font-semibold shadow-[0_0_20px_rgba(255,255,255,0.16)] hover:bg-zinc-200 transition-all active:scale-[0.985] cursor-pointer">
            Get Started
          </AuthLink>
        </div>
      </nav>
    </header>
  );
}

// ─── Footer ────────────────────────────────────────────────────────────────
export function LandingFooter() {
  const cols = [
    { title: "Product", links: [["For teachers", "/"], ["For institutions", "/institutions"], ["For companies", "/companies"]] },
    { title: "Platform", links: [["Live viva", "#how-it-works"], ["Section access", "#how-it-works"], ["Scored reports", "#how-it-works"]] },
    { title: "Account", links: [["Sign in", "/login"], ["Start free", "/login"]] },
  ];
  return (
    <footer className="border-t border-white/[0.06] bg-[#060608]">
      <div className="max-w-[1260px] mx-auto px-6 lg:px-10 py-14 grid md:grid-cols-[1.4fr_repeat(3,1fr)] gap-10">
        <div>
          <div className="inline-flex items-center gap-2.5">
            <LogoMark size={22} className="text-white" />
            <span className="font-semibold tracking-tight text-white">Synexis</span>
          </div>
          <p className="mt-3 text-sm text-zinc-400 max-w-xs leading-relaxed">
            AI tutoring and spoken viva, grounded in your own curriculum.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">{c.title}</p>
            <ul className="mt-4 space-y-2.5 text-sm text-zinc-400">
              {c.links.map(([label, href]) => (
                <li key={label}>
                  <Link href={href} className="hover:text-white transition-colors">{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.06] max-w-[1260px] mx-auto px-6 lg:px-10 py-6 text-xs text-zinc-500 flex flex-col sm:flex-row justify-between gap-2">
        <span>© {new Date().getFullYear()} Synexis</span>
        <span>Built by Krishna Faujdar</span>
      </div>
    </footer>
  );
}

// ─── Audience Switcher ─────────────────────────────────────────────────────
export function AudienceToggle({ active }: { active: Audience }) {
  return (
    <div
      role="tablist"
      aria-label="Choose your audience"
      className="inline-flex flex-wrap items-center gap-1 rounded-full border border-white/[0.08] bg-[#0B0B0F]/90 backdrop-blur-sm p-1"
    >
      {AUDIENCES.map((a) => {
        const isActive = a.id === active;
        return (
          <Link
            key={a.id}
            href={a.href}
            role="tab"
            aria-selected={isActive}
            className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-all ${
              isActive
                ? "bg-white text-black shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {a.label}
          </Link>
        );
      })}
    </div>
  );
}

// ─── Full End-to-End Architecture Flow Block ───────────────────────────────
function EndToEndFlowBlock({ flow }: { flow: Flow }) {
  return (
    <SpotlightCard className="p-6 sm:p-8">
      <div className="grid xl:grid-cols-[1fr_250px] gap-8 items-start">
        {/* Main architectural diagram */}
        <div className="flex flex-col items-center">
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-zinc-400 mb-5">
            {flow.title}
          </span>

          {/* Start node */}
          <div className="rounded-xl border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,255,255,0.06)] inline-flex items-center gap-2">
            <Layers size={14} className="text-zinc-300" />
            {flow.start}
          </div>

          <div className="w-px h-5 bg-white/[0.12]" />

          {/* 3-branch extraction */}
          <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
            {flow.branches.map((b) => (
              <div
                key={b}
                className="rounded-xl border border-white/[0.08] bg-white/[0.02] text-xs text-zinc-300 text-center py-2.5 px-2 font-medium"
              >
                {b}
              </div>
            ))}
          </div>

          <div className="w-px h-5 bg-white/[0.12]" />

          {/* Students study block */}
          <div className="w-full max-w-md rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="font-semibold text-white">{flow.enrolled.label}</span>
              <span className="font-mono font-semibold text-white">{flow.enrolled.pct}</span>
            </div>
            <div className="mt-3 flex items-center justify-between px-1">
              {Array.from({ length: 10 }, (_, i) => (
                <User
                  key={i}
                  size={15}
                  className={i % 2 === 0 ? "text-white" : "text-zinc-600"}
                />
              ))}
            </div>
          </div>

          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 my-3">
            ▸ {flow.between[0]}
          </p>

          {/* Live Viva Loop */}
          <div className="w-full max-w-md rounded-xl border border-dashed border-white/25 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between text-xs font-mono uppercase tracking-[0.14em]">
              <span className="text-zinc-300 inline-flex items-center gap-1.5">
                <Mic size={12} /> {flow.loop.label}
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {flow.loop.rounds.map((r) => (
                <div
                  key={r}
                  className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] text-xs text-zinc-200 text-center py-2 font-medium"
                >
                  {r}
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 my-3">
            ▸ {flow.between[1]}
          </p>

          {/* Outcome block */}
          <div className="w-full max-w-md rounded-xl border border-white/20 bg-white/[0.04] px-4 py-3 flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-white">{flow.outcome.label}</span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-zinc-300">
                <User size={14} />
                <User size={14} />
              </span>
              <span className="font-mono text-sm font-semibold text-white">{flow.outcome.pct}</span>
            </div>
          </div>
        </div>

        {/* Right Stages Rail */}
        <div className="hidden xl:block border-l border-white/[0.08] pl-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500 mb-5">Stages</p>
          <ol className="space-y-4">
            {flow.stages.map((s, i) => (
              <li key={s.name} className="group relative">
                <span
                  aria-hidden
                  className={`absolute -left-[29px] top-1.5 w-2 h-2 rounded-full transition-colors ${
                    i === 0 ? "bg-white" : "bg-white/25 group-hover:bg-white"
                  }`}
                />
                <p className="text-xs font-medium text-zinc-300 group-hover:text-white transition-colors">
                  {s.name}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{s.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </SpotlightCard>
  );
}

// ─── Full-Fledged Product Preview Frames ───────────────────────────────────
function ProductFrame({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#08080B] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06] bg-white/[0.02]">
        <span className="text-xs font-semibold text-zinc-200">{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function FeaturePreview({ kind }: { kind: Feature["mock"] }) {
  if (kind === "viva") {
    return (
      <ProductFrame
        title="Viva · Laws of Motion"
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-mono text-zinc-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            08:42
          </span>
        }
      >
        <div className="grid sm:grid-cols-[1.15fr_1fr] text-xs">
          <div className="p-4 border-b sm:border-b-0 sm:border-r border-white/[0.06]">
            <p className="font-semibold text-white mb-2">Question 3 of 6</p>
            <p className="text-zinc-400 leading-relaxed">
              A <span className="text-white font-medium">2 kg</span> block rests on a frictionless surface. Explain what happens when a{" "}
              <span className="text-white font-medium">10 N</span> force acts on it, and <span className="text-white font-medium">why</span>.
            </p>
            <p className="mt-4 text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">Source</p>
            <p className="mt-1.5 text-[11px] text-zinc-300 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
              Ch. 5 · Newton&apos;s second law, §5.4
            </p>
            <div className="mt-4 flex items-end gap-1 h-5" aria-hidden>
              {[35, 65, 25, 85, 50, 90, 40, 70, 30, 55].map((h, i) => (
                <span key={i} className="w-1.5 rounded-full bg-white/50" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div>
              <p className="font-semibold text-white mb-1.5">Status</p>
              <div className="flex justify-between text-zinc-400">
                <span>Student</span>
                <span className="text-emerald-400 font-mono">speaking</span>
              </div>
              <div className="flex justify-between text-zinc-400 mt-1">
                <span>Examiner</span>
                <span className="text-zinc-300 font-mono">listening</span>
              </div>
            </div>
            <div className="pt-2 border-t border-white/[0.06]">
              <p className="font-semibold text-white mb-1.5">Conversation</p>
              <p className="text-zinc-400 leading-relaxed">
                <span className="font-mono text-zinc-200 mr-1.5">examiner:</span>
                Good. Why doesn&apos;t mass change here?
              </p>
              <p className="text-zinc-400 mt-1.5 leading-relaxed">
                <span className="font-mono text-emerald-400 mr-1.5">student:</span>
                Because acceleration is F over m…
              </p>
            </div>
          </div>
        </div>
      </ProductFrame>
    );
  }

  if (kind === "matrix") {
    const rows = [
      { ch: "Ch 1 · Units", open: [true, true, true] },
      { ch: "Ch 2 · Motion", open: [true, true, false] },
      { ch: "Ch 3 · Laws", open: [true, false, false] },
      { ch: "Ch 4 · Work", open: [false, false, false] },
    ];
    return (
      <ProductFrame
        title="Section access"
        right={<span className="text-[11px] font-mono text-zinc-400">Physics · Term 1</span>}
      >
        <div className="text-xs">
          <div className="grid grid-cols-4 text-[11px] text-zinc-500 px-4 py-2.5 border-b border-white/[0.06]">
            <span>Section</span>
            <span className="text-center">10-A</span>
            <span className="text-center">10-B</span>
            <span className="text-center">10-C</span>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {rows.map((r) => (
              <div key={r.ch} className="grid grid-cols-4 items-center px-4 py-3">
                <span className="text-zinc-200 truncate pr-2">{r.ch}</span>
                {r.open.map((on, j) => (
                  <div key={j} className="flex justify-center">
                    <span
                      className={`w-8 h-4 rounded-md border transition-colors ${
                        on
                          ? "bg-white border-white shadow-[0_0_12px_rgba(255,255,255,0.2)]"
                          : "bg-white/[0.03] border-white/[0.1]"
                      }`}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </ProductFrame>
    );
  }

  if (kind === "reports") {
    const cards = [
      { name: "Aarav S.", score: 86, weak: ["Friction"], status: "On track" },
      { name: "Meera K.", score: 54, weak: ["Newton's 3rd law", "FBDs"], status: "Needs help" },
    ];
    return (
      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        {cards.map((c) => (
          <div key={c.name} className="rounded-xl border border-white/[0.08] bg-[#08080B] p-4">
            <div className="flex justify-between items-start">
              <p className="font-semibold text-white">{c.name}</p>
              <span className="font-mono text-base font-bold text-white">{c.score}%</span>
            </div>
            <div className="mt-2.5 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div className="h-full rounded-full bg-white" style={{ width: `${c.score}%` }} />
            </div>
            <p className="mt-3.5 text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">Weak topics</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {c.weak.map((w) => (
                <span
                  key={w}
                  className="text-[11px] rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 text-zinc-300"
                >
                  {w}
                </span>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <span className="text-[11px] rounded-lg border border-white/[0.08] px-2.5 py-1 text-zinc-400">
                Transcript
              </span>
              <span
                className={`text-[11px] rounded-lg px-2.5 py-1 font-medium ${
                  c.score < 60
                    ? "bg-white text-black"
                    : "border border-white/[0.08] text-zinc-300"
                }`}
              >
                {c.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const rows = [
    ["Laws of Motion viva", "10-A", "28/32", "74%"],
    ["Units & Measurement", "10-B", "30/30", "81%"],
    ["Work & Energy", "10-C", "12/31", "—"],
  ];
  return (
    <ProductFrame
      title="Assignments"
      right={<span className="rounded-full bg-white text-black px-2.5 py-0.5 text-[11px] font-semibold">+ New</span>}
    >
      <div className="text-xs">
        <div className="grid grid-cols-5 text-[11px] text-zinc-500 px-4 py-2.5 border-b border-white/[0.06]">
          <span className="col-span-2">Assignment</span>
          <span>Group</span>
          <span>Done</span>
          <span className="text-right">Avg</span>
        </div>
        <div className="divide-y divide-white/[0.05]">
          {rows.map(([title, group, done, avg]) => (
            <div key={title} className="grid grid-cols-5 items-center px-4 py-3">
              <span className="col-span-2 text-zinc-200 truncate pr-2">{title}</span>
              <span className="text-zinc-400">{group}</span>
              <span className="text-zinc-400 font-mono">{done}</span>
              <span className="text-right text-white font-mono font-medium">{avg}</span>
            </div>
          ))}
        </div>
      </div>
    </ProductFrame>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────
export default function AudienceLanding({ audience }: { audience: "teachers" | "institutions" }) {
  const c = getContent(audience);

  return (
    <div className="rb-theme min-h-screen bg-[#060608] text-zinc-100 font-sans antialiased relative overflow-x-hidden selection:bg-white/20 selection:text-white transition-colors duration-300">
      <LandingNav />

      <main className="relative z-10">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-white/[0.05]">
          <div aria-hidden className="absolute inset-0 z-0 opacity-75">
            <Squares direction="diagonal" speed={0.22} squareSize={48} />
          </div>

          <div className="relative z-10 max-w-[1260px] mx-auto px-6 lg:px-10 pt-16 lg:pt-24 pb-16 text-center">
            <div className="flex flex-col items-center gap-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#0B0B0F]/90 px-3.5 py-1 text-xs">
                <Sparkles size={12} className="text-zinc-300" />
                <ShinyText text="Curriculum-grounded AI tutor & live viva" speed={3.5} className="font-medium" />
              </div>

              <AudienceToggle active={audience} />
            </div>

            <div className="mt-7 flex justify-center">
              <BlurText
                text={c.headline}
                delay={55}
                animateBy="words"
                direction="bottom"
                className="justify-center text-4xl sm:text-5xl lg:text-[3.75rem] font-semibold tracking-tight text-white leading-[1.08] max-w-3xl"
              />
            </div>

            <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl mx-auto">
              {c.sub}
            </p>

            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5">
              <Magnet padding={55} magnetStrength={4}>
                <AuthLink id="cta-primary" className={btnPrimary}>
                  {c.primaryCta} <ArrowRight size={15} />
                </AuthLink>
              </Magnet>
              <a href="#how-it-works" className={btnGhost}>
                See how it works
              </a>
            </div>
          </div>
        </section>

        {/* Full-Fledged End-to-End Flow Architecture Block */}
        <section className="max-w-[1260px] mx-auto px-6 lg:px-10 py-16">
          <AnimatedContent>
            <EndToEndFlowBlock flow={c.flow} />
          </AnimatedContent>
        </section>

        {/* Full-Fledged Product Feature Blocks */}
        <section id="how-it-works" className="border-t border-white/[0.06] scroll-mt-20">
          <div className="max-w-[1260px] mx-auto px-6 lg:px-10 py-20">
            <AnimatedContent>
              <div className="max-w-xl">
                <span className="text-xs font-mono uppercase tracking-[0.18em] text-zinc-500">How it works</span>
                <h2 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                  One engine. Four moves.
                </h2>
              </div>
            </AnimatedContent>

            <div className="mt-12 grid md:grid-cols-2 gap-5">
              {c.features.map((f, i) => (
                <AnimatedContent key={f.tag} delay={i * 0.06}>
                  <SpotlightCard className="p-6 h-full">
                    <div className="h-full flex flex-col justify-between gap-6">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-mono text-zinc-300">
                            0{i + 1} · {f.tag}
                          </span>
                          <AuthLink className="text-xs text-zinc-400 hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer">
                            {f.cta} <ArrowRight size={12} />
                          </AuthLink>
                        </div>
                        <h3 className="mt-4 text-xl font-semibold tracking-tight text-white">{f.title}</h3>
                        <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
                      </div>

                      <FeaturePreview kind={f.mock} />
                    </div>
                  </SpotlightCard>
                </AnimatedContent>
              ))}
            </div>
          </div>
        </section>

        {/* Audience Split */}
        <section className="max-w-[1260px] mx-auto px-6 lg:px-10 pb-20">
          <AnimatedContent>
            <div className="grid md:grid-cols-2 gap-5">
              {[
                {
                  href: "/",
                  Icon: BookOpen,
                  label: "For teachers",
                  title: "Your chapter, followed up for every student.",
                  pts: ["Voice viva from your own notes", "Release sections as you teach them", "Per-topic scores and transcripts"],
                  active: audience === "teachers",
                },
                {
                  href: "/institutions",
                  Icon: GraduationCap,
                  label: "For institutions",
                  title: "One curriculum. Every class in view.",
                  pts: ["Shared syllabus library", "Teacher- and role-level access", "Analytics across departments"],
                  active: audience === "institutions",
                },
              ].map(({ href, Icon, label, title, pts, active }) => (
                <Link key={href} href={href} className="block group">
                  <SpotlightCard className={`p-7 h-full ${active ? "border-white/25 bg-white/[0.03]" : ""}`}>
                    <div className="h-full flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-zinc-400">
                            <Icon size={14} /> {label}
                          </span>
                          {active && (
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-zinc-200">
                              Current
                            </span>
                          )}
                        </div>
                        <h3 className="mt-4 text-xl font-semibold text-white">{title}</h3>
                        <ul className="mt-4 space-y-2 text-sm text-zinc-400">
                          {pts.map((x) => (
                            <li key={x} className="flex items-center gap-2.5">
                              <Check size={14} className="text-zinc-300 shrink-0" />
                              {x}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-white group-hover:translate-x-0.5 transition-transform">
                        {active ? "You're here" : "Explore"} <ArrowRight size={14} />
                      </span>
                    </div>
                  </SpotlightCard>
                </Link>
              ))}
            </div>
          </AnimatedContent>
        </section>

        {/* Closing CTA */}
        <section className="max-w-[1260px] mx-auto px-6 lg:px-10 pb-24">
          <AnimatedContent>
            <SpotlightCard className="p-8 sm:p-12">
              <div className="grid lg:grid-cols-[1.2fr_1fr] gap-8 items-center">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                    {c.closing.title}
                  </h2>
                  <p className="mt-3 text-sm sm:text-base text-zinc-400">{c.closing.sub}</p>
                </div>
                <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-end gap-4">
                  <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
                    {c.closing.checklist.map((x) => (
                      <li key={x} className="inline-flex items-center gap-1.5">
                        <Check size={13} className="text-zinc-300" /> {x}
                      </li>
                    ))}
                  </ul>
                  <Magnet padding={45} magnetStrength={4}>
                    <AuthLink id="cta-bottom" className={btnPrimary}>
                      {c.primaryCta} <ArrowRight size={15} />
                    </AuthLink>
                  </Magnet>
                </div>
              </div>
            </SpotlightCard>
          </AnimatedContent>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
