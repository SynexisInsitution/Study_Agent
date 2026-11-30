"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

/** Old results URL → the teacher results page. */
export default function VivaResultsRedirect() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const router = useRouter();
  useEffect(() => { router.replace(`/teacher/vivas/results/${assignmentId}`); }, [router, assignmentId]);
  return null;
}
