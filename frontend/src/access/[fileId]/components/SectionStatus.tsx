"use client";

import React from "react";
import { Loader2, CheckCircle2, AlertTriangle, RefreshCw, Play } from "lucide-react";
import type { Section } from "../types";

export function SectionStatus({ section, onReparse }: { section: Section; onReparse: () => void }) {
  const status = section.parseStatus || "unparsed";

  if (status === "parsing") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#d9a441]/15 px-2.5 py-1 text-xs text-[#8a6417]">
        <Loader2 className="animate-spin" size={12} />
        Parsing{typeof section.parseProgress === "number" ? ` ${section.parseProgress}%` : "…"}
      </span>
    );
  }
  if (status === "parsed") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#2f6f6a]/10 px-2.5 py-1 text-xs text-[#2f6f6a]">
          <CheckCircle2 size={12} /> Parsed{section.topicsCreated ? ` · ${section.topicsCreated} topics` : ""}
        </span>
        <button
          onClick={onReparse}
          title="Re-parse this section (e.g. after changing the parser model)"
          className="rounded-full p-1 text-stone hover:bg-paper hover:text-[#2f6f6a]"
        >
          <RefreshCw size={12} />
        </button>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <button
        onClick={onReparse}
        title={section.parseError || "Parse failed — click to retry"}
        className="inline-flex items-center gap-1 rounded-full bg-rust/10 px-2.5 py-1 text-xs text-rust hover:bg-rust/15"
      >
        <AlertTriangle size={12} /> Failed · retry
      </button>
    );
  }
  return (
    <button
      onClick={onReparse}
      title="Not parsed yet — extract topics from these pages"
      className="inline-flex items-center gap-1 rounded-full bg-rust px-3 py-1 text-xs text-paper-2 hover:bg-rust-dark cursor-pointer"
    >
      <Play size={11} /> Parse
    </button>
  );
}
