"use client";

import React from "react";
import { ArrowLeft, Plus, UserPlus } from "lucide-react";

export function DashboardHeader({
  fileName, isOwner, onBack, onAssign, onNewChat,
}: {
  fileName: string;
  isOwner: boolean;
  onBack: () => void;
  onAssign: () => void;
  onNewChat: () => void;
}) {
  return (
    <header className="border-b border-line bg-paper backdrop-blur-md sticky top-0 z-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 w-full">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <button
              onClick={onBack}
              className="p-2 mt-1 rounded-lg hover:bg-paper transition-colors text-stone hover:text-char shrink-0"
              title="Go back"
            >
              <ArrowLeft size={20} />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg md:text-xl font-medium text-char break-words line-clamp-2">{fileName}</h1>
              <p className="text-sm text-stone mt-1">Chat &amp; Topics Dashboard</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isOwner && (
              <button
                onClick={onAssign}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#2f6f6a] to-[#2f6f6a] hover:from-[#2f6f6a] hover:to-[#2f6f6a] text-char font-semibold transition-all duration-200"
                title="Manage access & permissions"
              >
                <UserPlus size={18} />
                <span>Assign</span>
              </button>
            )}
            <button
              onClick={onNewChat}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-rust to-rust-dark hover:from-rust hover:to-rust-dark text-white font-semibold transition-all duration-200"
            >
              <Plus size={18} />
              <span>New Chat</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
