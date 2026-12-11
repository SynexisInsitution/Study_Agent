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
    <div className="rb-theme isolate min-h-screen font-sans antialiased">
      <LandingNav />
      <CompanyRecruiterShowcase />
      <LandingFooter />
    </div>
  );
}
