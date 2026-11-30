import StudentsTable from "@/components/teacher/StudentsTable";
export default function Page() {
  return <StudentsTable title="Inactive students" crumb="Inactive" sub="No viva or chat in the last 14 days" preset={{ status: "inactive" }} />;
}
