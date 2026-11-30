import StudentsTable from "@/components/teacher/StudentsTable";
export default function Page() {
  return <StudentsTable title="Needs help" crumb="Needs help" sub="Struggling (avg < 50%), inactive 14+ days, or never active" preset={{ status: "needs" }} />;
}
