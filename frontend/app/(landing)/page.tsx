import type { Metadata } from "next";
import AudienceLanding from "@/components/landing/AudienceLanding";
import { getContent } from "@/components/landing/content";

const c = getContent("teachers");
export const metadata: Metadata = {
  title: c.title,
  description: c.description,
  openGraph: { title: c.title, description: c.description, type: "website", url: "https://study-agent-iota.vercel.app" },
  twitter: { card: "summary_large_image", title: c.title, description: c.description },
};

export default function LandingPage() {
  return <AudienceLanding audience="teachers" />;
}
