"use client";

import { PageHeader } from "@/components/ui";
import JoinRequests from "../../join-code/JoinRequests";

// Suggested by Claude: student join requests for every role with students.view (FA / HOD included, spec §6C)
export default function Page() {
  return (
    <>
      <PageHeader title="Join requests" sub="Students who asked to join with a code. Approve them into one of your batches." />
      <JoinRequests />
    </>
  );
}
