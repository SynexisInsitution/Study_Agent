import type { Metadata } from "next";
import AudienceLanding from "@/components/landing/AudienceLanding";
import { getContent } from "@/components/landing/content";

const c = getContent("institutions");
export const metadata: Metadata = {
  title: c.title,
  description: c.description,
  openGraph: { title: c.title, description: c.description, type: "website" },
};

export default function InstitutionsPage() {
  return <AudienceLanding audience="institutions" />;
}
