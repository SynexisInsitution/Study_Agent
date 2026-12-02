"use client";

import StudentCalendarView from "@/components/student/StudentCalendarView";

export default function StudentCalendarPage() {
  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-10 py-8 space-y-6">
      <div>
        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-rust">Calendar</p>
        <h1 className="font-label font-bold text-3xl tracking-tight mt-1">Schedule &amp; Deadlines</h1>
        <p className="text-stone text-sm mt-1">Events, written assignment due dates, and voice viva deadlines across all your classes.</p>
      </div>
      <StudentCalendarView />
    </div>
  );
}
