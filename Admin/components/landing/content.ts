// Copy for each audience homepage. Edit text here; layout lives in AudienceLanding.tsx.

// Teacher/company pages live in the main app; this app serves the institutions page at "/".
export const APP = process.env.NEXT_PUBLIC_STUDENT_APP_URL || "http://localhost:3000";

export type Audience = "teachers" | "institutions" | "companies";

export const AUDIENCES: { id: Audience; label: string; href: string }[] = [
  { id: "teachers", label: "I'm a teacher", href: `${APP}/` },
  { id: "institutions", label: "I'm an institution", href: "/" },
  { id: "companies", label: "I'm a company", href: `${APP}/companies` },
];

export type Flow = {
  title: string;
  start: string;
  branches: string[];
  enrolled: { label: string; pct: string };
  loop: { label: string; pct: string; rounds: string[] };
  between: [string, string];
  outcome: { label: string; pct: string };
  stages: { name: string; detail: string }[];
};

export type Feature = {
  tag: string;
  title: string;
  desc: string;
  cta: string;
  mock: "viva" | "matrix" | "reports" | "table";
};

export type AudienceContent = {
  title: string;
  description: string;
  headline: string;
  sub: string;
  primaryCta: string;
  flow: Flow;
  features: Feature[];
  stats: { val: string; label: string }[];
  closing: { title: string; sub: string; checklist: string[] };
};

const STAGES_TEACHER = [
  { name: "Upload a chapter", detail: "Drop in a textbook, NCERT chapter or your own notes as a PDF." },
  { name: "Extract & map", detail: "Synexis builds a chapter → topic → detail tree and embeddings." },
  { name: "Share with class", detail: "Grant section-level access to a student group." },
  { name: "Scoped AI tutor", detail: "Students chat with an AI that only answers from your material." },
  { name: "Live viva loop", detail: "A voice examiner asks, listens and probes follow-ups." },
  { name: "Scored report", detail: "Every answer is rubric-scored and summarised for you." },
  { name: "Revise weak topics", detail: "Students who need help surface first, with the exact topics." },
];

const CONTENT: Record<Exclude<Audience, "companies">, AudienceContent> = {
  teachers: {
    title: "Synexis for Teachers — AI tutor & live viva from your own notes",
    description:
      "Upload your chapters once. Synexis tutors every student from your material, runs spoken vivas and hands you a scored report.",
    headline: "You teach the chapter. We handle the follow-up.",
    sub: "Upload your notes once. Synexis tutors every student from your material, runs a spoken viva with a voice AI, and shows you exactly who needs help and on which topic.",
    primaryCta: "Start free",
    flow: {
      title: "End-to-end class flow",
      start: "Upload a chapter",
      branches: ["Extract topics", "Map sections", "Build embeddings"],
      enrolled: { label: "Students study", pct: "100%" },
      loop: { label: "Live viva loop", pct: "100%", rounds: ["Concepts", "Numericals", "Oral"] },
      between: ["Scoped tutor · topic scores", "Scored report · revision plan"],
      outcome: { label: "Needs your attention", pct: "20%" },
      stages: STAGES_TEACHER,
    },
    features: [
      {
        tag: "Live viva",
        title: "A viva examiner for every student.",
        desc: "A voice agent asks questions from your chapter, listens to the answer, probes the reasoning with follow-ups and keeps a full transcript. No more twenty-minute slots per student.",
        cta: "Try a sample viva",
        mock: "viva",
      },
      {
        tag: "Section access",
        title: "Share exactly the chapters you've taught.",
        desc: "Unlock sections for a group as you cover them. The AI tutor only sees what you've released, so students can't skip ahead or wander off-syllabus.",
        cta: "Set up a class",
        mock: "matrix",
      },
      {
        tag: "Auto-scored reports",
        title: "Know who's stuck before the test does.",
        desc: "Each viva and chat is rubric-scored per topic. Open one card to see the student's weak areas, transcript highlights and a suggested revision plan.",
        cta: "See a sample report",
        mock: "reports",
      },
      {
        tag: "Assignments",
        title: "Assign a viva in two clicks.",
        desc: "Pick a group, pick the sections, set a due date. Track completion and average scores for every assignment from one table.",
        cta: "Create an assignment",
        mock: "table",
      },
    ],
    stats: [
      { val: "1×", label: "Upload once, reuse every term" },
      { val: "100%", label: "Answers grounded in your PDFs" },
      { val: "0", label: "Viva slots to schedule by hand" },
    ],
    closing: {
      title: "Teaching doesn't stop at the bell. Now the follow-up doesn't either.",
      sub: "Start with one chapter and one class. It's free to try.",
      checklist: ["Upload your first PDF", "Create a student group", "Assign a sample viva", "No credit card"],
    },
  },
  institutions: {
    title: "Synexis for Institutions — AI tutoring & viva at department scale",
    description:
      "Give every department a scoped AI tutor and voice viva built on your own curriculum, with access control and analytics across classes.",
    headline: "Every class gets a tutor. You get the full picture.",
    sub: "Roll out a curriculum-scoped AI tutor and spoken viva across departments. Teachers keep control of their sections; you see performance across every class, batch and subject.",
    primaryCta: "Book a demo",
    flow: {
      title: "End-to-end institution flow",
      start: "Load the curriculum",
      branches: ["Departments", "Teachers", "Batches"],
      enrolled: { label: "Students onboarded", pct: "100%" },
      loop: { label: "Assessment loop", pct: "100%", rounds: ["Chat practice", "Viva", "Review"] },
      between: ["Section access · per-teacher control", "Analytics · intervention list"],
      outcome: { label: "Flagged for intervention", pct: "20%" },
      stages: [
        { name: "Load the curriculum", detail: "Upload syllabus PDFs once into a shared library." },
        { name: "Set up departments", detail: "Create departments, invite teachers and import batches." },
        { name: "Teacher control", detail: "Each teacher releases sections to their own groups." },
        { name: "Scoped AI tutor", detail: "Students practise only on the approved curriculum." },
        { name: "Viva at scale", detail: "Run spoken assessments for whole batches in parallel." },
        { name: "Analytics", detail: "Compare topics, classes and teachers in one view." },
        { name: "Intervene early", detail: "Students at risk are flagged with the topics behind it." },
      ],
    },
    features: [
      {
        tag: "Viva at scale",
        title: "Oral assessment for a whole batch, in one afternoon.",
        desc: "The voice examiner runs vivas in parallel, follows up on weak answers and records a transcript for every student, so faculty review results instead of running sessions.",
        cta: "Watch a viva",
        mock: "viva",
      },
      {
        tag: "Access control",
        title: "One curriculum library. Teacher-level control.",
        desc: "Departments share a library of syllabus material. Teachers decide which sections each group can study, and the AI never answers beyond that boundary.",
        cta: "See access control",
        mock: "matrix",
      },
      {
        tag: "Analytics",
        title: "See every class, batch and topic at once.",
        desc: "Per-topic scores roll up from student to class to department. Spot the chapter that's failing everywhere, or the batch that needs an extra session.",
        cta: "Explore analytics",
        mock: "reports",
      },
      {
        tag: "Groups & roles",
        title: "Built for how your institution is organised.",
        desc: "Departments, teachers, batches and student groups map straight onto Synexis, with role-based access so everyone sees only what they should.",
        cta: "Plan a rollout",
        mock: "table",
      },
    ],
    stats: [
      { val: "1", label: "Curriculum library for every department" },
      { val: "100%", label: "Answers within the approved syllabus" },
      { val: "Live", label: "Performance across every batch" },
    ],
    closing: {
      title: "Better outcomes start with seeing every student. We built the view.",
      sub: "A 30-minute walkthrough with your own syllabus.",
      checklist: ["Live walkthrough", "Your curriculum loaded", "Rollout plan for departments", "No commitment"],
    },
  },
};

export function getContent(a: Exclude<Audience, "companies">) {
  return CONTENT[a];
}
