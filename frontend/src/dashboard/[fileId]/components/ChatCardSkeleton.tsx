"use client";

import React from "react";

export function ChatCardSkeleton() {
  return (
    <div className="p-4 rounded-xl bg-paper-2 border border-line animate-pulse">
      <div className="mb-3">
        <div className="h-4 w-2/3 rounded bg-paper" />
        <div className="mt-2 h-3 w-1/3 rounded bg-paper" />
      </div>
      <div className="flex gap-2">
        <div className="h-9 flex-1 rounded-lg bg-paper" />
        <div className="h-9 w-11 rounded-lg bg-paper" />
        <div className="h-9 w-11 rounded-lg bg-paper" />
      </div>
    </div>
  );
}
