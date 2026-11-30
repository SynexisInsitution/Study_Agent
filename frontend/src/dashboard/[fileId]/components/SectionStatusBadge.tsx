"use client";

import React from "react";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import type { Section } from "../types";

export function SectionStatusBadge({ section }: { section: Section }) {
  const status = section.parseStatus;
  if (status === "parsing") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#d9a441]/15 px-2 py-0.5 text-xs text-[#8a6417]">
        <Loader2 className="animate-spin" size={11} />
        {typeof section.parseProgress === "number" ? `${section.parseProgress}%` : "Parsing"}
      </span>
    );
  }
  if (status === "parsed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#2f6f6a]/10 px-2 py-0.5 text-xs text-[#2f6f6a]">
        <CheckCircle2 size={11} /> {section.topicsCreated ? `${section.topicsCreated}` : "Parsed"}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rust/10 px-2 py-0.5 text-xs text-rust">
        <AlertTriangle size={11} /> Failed
      </span>
    );
  }
  return null;
}
