import type { Metadata } from "next";
import { LandingFooter, LandingNav } from "@/components/landing/AudienceLanding";
import CompanyRecruiterShowcase from "@/components/landing/CompanyRecruiterShowcase";

export const metadata: Metadata = {
  title: "Synexis for Companies — End-to-End AI Recruiter & Multi-Round Pipeline",
  description:
    "Automate resume screening, spoken AI technical vivas, Google Calendar & Meet scheduling, and final panel scorecards in one flow.",
};

export default function CompaniesPage() {
  return (
    <div className="rb-theme min-h-screen bg-[#060608] text-zinc-100 font-sans antialiased flex flex-col relative overflow-x-hidden selection:bg-white/20 selection:text-white transition-colors duration-300">
      <LandingNav />
      <CompanyRecruiterShowcase />
      <LandingFooter />
    </div>
  );
}
