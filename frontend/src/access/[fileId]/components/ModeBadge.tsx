"use client";

import React from "react";
import { MessageSquare, Eye, BookOpenText } from "lucide-react";
import type { GrantMode } from "../types";

export function ModeBadge({ mode }: { mode: GrantMode }) {
  if (mode === "full") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#2f6f6a]/10 px-2.5 py-1 text-xs text-[#2f6f6a]">
        <BookOpenText size={12} /> Chat + read
      </span>
    );
  }
  return mode === "assign" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-rust/10 px-2.5 py-1 text-xs text-rust">
      <MessageSquare size={12} /> Assign
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-xs text-char">
      <Eye size={12} /> See
    </span>
  );
}
