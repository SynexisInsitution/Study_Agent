"use client";

import React from "react";
import { Layers, School } from "lucide-react";
import ClassSectionMatrix from "@/components/teacher/ClassSectionMatrix";
import { TabButton } from "./TabButton";
import { PermissionsTab } from "./PermissionsTab";
import type { GrantByEmail, Section } from "../types";

export function OwnerView({
  fileId, tab, setTab, assignedTo, sections, grantByEmail, reload, setError,
}: {
  fileId: string;
  tab: "classes" | "users" | "permissions";
  setTab: (t: "classes" | "users" | "permissions") => void;
  assignedTo: string[];
  sections: Section[];
  grantByEmail: GrantByEmail;
  reload: () => Promise<void>;
  setError: (e: string | null) => void;
}) {
  return (
    <>
      <div className="mb-6 flex gap-2 border-b border-line">
        <TabButton active={tab === "classes" || tab === "users"} onClick={() => setTab("classes")} icon={<School size={16} />}>
          By classroom
        </TabButton>
        <TabButton active={tab === "permissions"} onClick={() => setTab("permissions")} icon={<Layers size={16} />}>
          Sections
        </TabButton>
      </div>

      {tab === "permissions" ? (
        <PermissionsTab
          fileId={fileId}
          assignedTo={assignedTo}
          sections={sections}
          grantByEmail={grantByEmail}
          reload={reload}
          setError={setError}
        />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-stone">
            Classrooms this doc is assigned to. Every student in them gets the doc.
          </p>
          <ClassSectionMatrix fileId={fileId} onChanged={() => { void reload(); }} />
        </div>
      )}
    </>
  );
}
