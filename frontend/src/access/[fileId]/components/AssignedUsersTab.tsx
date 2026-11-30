"use client";

import React, { useState } from "react";
import { Plus, Loader2, Users, FileSpreadsheet } from "lucide-react";
import { assignUser, revokeUser } from "../services";
import { BulkAssignModal } from "./BulkAssignModal";

export function AssignedUsersTab({
  fileId, assignedTo, reload, setError,
}: {
  fileId: string;
  assignedTo: string[];
  reload: () => Promise<void>;
  setError: (e: string | null) => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkMode, setBulkMode] = useState<"group" | "excel" | null>(null);

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      await assignUser(fileId, email.trim());
      setEmail("");
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not assign");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(mail: string) {
    try {
      await revokeUser(fileId, mail);
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not revoke");
    }
  }

  return (
    <div className="rounded-xl border border-line bg-paper-2 p-4">
      <p className="mb-3 text-sm text-stone">
        Assign this document to another user. They receive an email and can chat with the topics you
        approve (they cannot view the raw file). Multiple emails allowed, separated by commas or spaces.
      </p>
      <form onSubmit={assign} className="mb-4 flex gap-2">
        <input
          type="text"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="user@example.com"
          className="flex-1 rounded-md border border-line bg-paper px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="inline-flex items-center gap-1 rounded-md bg-rust px-4 py-2 text-sm hover:bg-rust-dark disabled:opacity-50"
        >
          {busy ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} Assign
        </button>
      </form>

      <div className="-mt-2 mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-stone">Or assign many at once:</span>
        <button
          type="button"
          onClick={() => setBulkMode("group")}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#6b5ca5]/30 bg-[#6b5ca5]/10 px-3 py-1.5 text-xs text-[#6b5ca5] hover:bg-[#6b5ca5]/15"
        >
          <Users size={13} /> By group
        </button>
        <button
          type="button"
          onClick={() => setBulkMode("excel")}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#2f6f6a]/30 bg-[#2f6f6a]/10 px-3 py-1.5 text-xs text-[#2f6f6a] hover:bg-[#2f6f6a]/15"
        >
          <FileSpreadsheet size={13} /> From Excel
        </button>
      </div>

      <h3 className="mb-2 text-sm font-medium text-char">Assigned Users</h3>
      {assignedTo.length === 0 ? (
        <p className="text-xs text-stone">Not assigned to anyone yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {assignedTo.map((mail) => (
            <li key={mail} className="flex items-center justify-between py-2 text-sm">
              <span>{mail}</span>
              <button onClick={() => revoke(mail)} className="text-xs text-rust hover:underline">
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}

      {bulkMode && (
        <BulkAssignModal
          fileId={fileId}
          mode={bulkMode}
          assignedTo={assignedTo}
          onClose={() => setBulkMode(null)}
          onDone={reload}
        />
      )}
    </div>
  );
}
