import type { Metadata } from "next";
import AuthLink from "@/components/landing/AuthLink";
import { AudienceToggle, LandingFooter, LandingNav } from "@/components/landing/AudienceLanding";

export const metadata: Metadata = {
  title: "Synexis for Companies — Early access",
  description: "Scoped AI tutoring and voice assessment for employee training. Join early access.",
};

export default function CompaniesPage() {
  return (
    <div className="min-h-screen bg-paper text-char font-sans antialiased flex flex-col">
      <LandingNav />
      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 lg:px-10 py-24 lg:py-36">
        <p className="font-label text-rust text-sm tracking-[0.25em] uppercase">For companies · Early access</p>
        <h1 className="font-label font-bold text-[2.6rem] sm:text-6xl leading-[1.08] tracking-tight mt-6 max-w-4xl">
          Train your team on your own docs. Then check they got it.
        </h1>
        <div className="mt-10"><AudienceToggle active="companies" /></div>
        <p className="mt-8 text-lg lg:text-xl text-stone leading-relaxed max-w-2xl">
          Onboarding manuals, SOPs and product docs become an AI tutor scoped to your material, with spoken
          assessments to confirm understanding. We&apos;re opening this to a small group of teams first.
        </p>
        <AuthLink className="font-label mt-10 inline-flex bg-rust text-paper-2 px-7 py-4 hover:bg-rust-dark transition-colors cursor-pointer">
          Join early access →
        </AuthLink>
      </main>
      <LandingFooter />
    </div>
  );
}
