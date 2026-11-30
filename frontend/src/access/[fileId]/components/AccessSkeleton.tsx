"use client";

import React from "react";

export function AccessSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Tabs */}
      <div className="mb-6 flex gap-4 border-b border-line pb-3">
        <div className="h-5 w-32 rounded bg-paper" />
        <div className="h-5 w-40 rounded bg-paper" />
      </div>

      {/* Sections card */}
      <div className="mb-6 rounded-xl border border-line bg-paper-2 p-4">
        <div className="mb-4 h-5 w-48 rounded bg-paper" />
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between">
              <div className="h-4 w-1/3 rounded bg-paper" />
              <div className="h-6 w-24 rounded-full bg-paper" />
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-2">
          <div className="h-9 flex-1 min-w-[160px] rounded-md bg-paper" />
          <div className="h-9 w-20 rounded-md bg-paper" />
          <div className="h-9 w-20 rounded-md bg-paper" />
          <div className="h-9 w-20 rounded-md bg-paper" />
        </div>
      </div>

      {/* Per-user card */}
      <div className="rounded-xl border border-line bg-paper-2 p-4">
        <div className="mb-4 h-5 w-52 rounded bg-paper" />
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="rounded-lg border border-line bg-paper p-3">
              <div className="mb-3 flex items-center justify-between">
                <div className="h-4 w-40 rounded bg-paper" />
                <div className="h-7 w-16 rounded-md bg-paper" />
              </div>
              <div className="space-y-2">
                <div className="h-4 w-full rounded bg-paper" />
                <div className="h-4 w-5/6 rounded bg-paper" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
