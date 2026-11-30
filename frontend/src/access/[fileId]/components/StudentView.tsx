"use client";

import React from "react";
import { ModeBadge } from "./ModeBadge";
import type { MySection } from "../types";

export function StudentView({ sections }: { sections: MySection[] }) {
  return (
    <div className="rounded-xl border border-line bg-paper-2 p-4">
      <h2 className="mb-3 font-medium">Your access</h2>
      {sections.length === 0 ? (
        <p className="text-sm text-stone">You haven’t been given access to any sections of this document yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {sections.map((s) => (
            <li key={s._id} className="flex items-center justify-between py-2.5">
              <span className="text-sm">
                <span className="font-medium">{s.title}</span>{" "}
                <span className="text-stone">pages {s.pageStart}–{s.pageEnd}</span>
              </span>
              <ModeBadge mode={s.mode} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-stone">
        <b>Assign</b> = you can chat about that section. <b>See</b> = view only.
      </p>
    </div>
  );
}
