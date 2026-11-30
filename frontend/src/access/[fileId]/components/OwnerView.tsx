"use client";

import React from "react";
import { Users, Layers, School } from "lucide-react";
import ClassSectionMatrix from "@/components/teacher/ClassSectionMatrix";
import { TabButton } from "./TabButton";
import { AssignedUsersTab } from "./AssignedUsersTab";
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
        <TabButton active={tab === "classes"} onClick={() => setTab("classes")} icon={<School size={16} />}>
          By classroom
        </TabButton>
        <TabButton active={tab === "users"} onClick={() => setTab("users")} icon={<Users size={16} />}>
          Assigned Users
        </TabButton>
        <TabButton active={tab === "permissions"} onClick={() => setTab("permissions")} icon={<Layers size={16} />}>
          Sections
        </TabButton>
      </div>

      {tab === "classes" ? (
        <div className="space-y-3">
          <p className="text-sm text-stone">
            Classrooms this doc is assigned to. Every student in them gets the doc.
          </p>
          <ClassSectionMatrix fileId={fileId} onChanged={() => { void reload(); }} />
        </div>
      ) : tab === "users" ? (
        <AssignedUsersTab fileId={fileId} assignedTo={assignedTo} reload={reload} setError={setError} />
      ) : (
        <PermissionsTab
          fileId={fileId}
          assignedTo={assignedTo}
          sections={sections}
          grantByEmail={grantByEmail}
          reload={reload}
          setError={setError}
        />
      )}
    </>
  );
}
