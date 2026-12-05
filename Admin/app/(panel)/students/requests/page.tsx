import { redirect } from "next/navigation";

// Join requests moved to Settings → Join code
export default function Page() { redirect("/join-code"); }
