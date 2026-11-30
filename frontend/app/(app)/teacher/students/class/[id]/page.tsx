"use client";
import { useParams } from "next/navigation";
import StudentsTable from "@/components/teacher/StudentsTable";
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <StudentsTable title="Students by classroom" crumb="Classroom" preset={{ classId: id }} />;
}
