/**
 * One-off: relabel old viva questions whose topicTitle is a broad outline
 * heading (often the PDF title) with the specific concept each question tests.
 *
 *   cd Backend && node scripts/relabelVivaTopics.js          # dry run
 *   cd Backend && node scripts/relabelVivaTopics.js --apply  # write changes
 */
import "dotenv/config";
import mongoose from "mongoose";
import EvaluationSession from "../evaluation/evaluationSession.js";
import { askJSON } from "../evaluation/evaluation.js";
import { conceptLabelsPrompt } from "../evaluation/prompts.js";

const APPLY = process.argv.includes("--apply");

await mongoose.connect(process.env.MONGODB_URI);
const sessions = await EvaluationSession.find({ "questions.0": { $exists: true } });
let changed = 0;

for (const s of sessions) {
  const todo = s.questions.filter((q) => !q.parentTopic);
  if (!todo.length) continue;
  let concepts = [];
  try {
    const out = await askJSON(conceptLabelsPrompt({ questions: todo.map((q) => ({ topic: q.topicTitle, question: q.question })) }), 0.2);
    concepts = Array.isArray(out.concepts) ? out.concepts : [];
  } catch (e) {
    console.error(`  ✗ ${s._id}: ${e.message}`);
    continue;
  }
  todo.forEach((q, i) => {
    const c = String(concepts[i] || "").trim().slice(0, 80);
    console.log(`  ${s._id} Q: "${q.question.slice(0, 60)}…"  ${q.topicTitle}  →  ${c || "(unchanged)"}`);
    q.parentTopic = q.topicTitle;
    if (c) q.topicTitle = c;
  });
  if (APPLY) { s.markModified("questions"); await s.save(); }
  changed += todo.length;
}

console.log(`\n${APPLY ? "Updated" : "Would update"} ${changed} questions in ${sessions.length} sessions.${APPLY ? "" : " Re-run with --apply to save."}`);
await mongoose.disconnect();
