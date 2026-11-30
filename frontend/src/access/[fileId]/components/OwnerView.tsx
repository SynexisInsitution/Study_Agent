"use client";

import React from "react";
import { Users, ShieldCheck, School } from "lucide-react";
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
        <TabButton active={tab === "permissions"} onClick={() => setTab("permissions")} icon={<ShieldCheck size={16} />}>
          Per student
        </TabButton>
      </div>

      {tab === "classes" ? (
        <div className="space-y-3">
          <p className="text-sm text-stone">
            Give each classroom its own sections. Students get every section from all their classes; use <b className="text-char">Per student</b> for one-off exceptions.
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
