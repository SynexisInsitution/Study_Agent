import { ChatGroq } from "@langchain/groq";

export const model = new ChatGroq({
  // Groq retired llama-3.1-8b-instant → use gpt-oss-20b (drop-in replacement).
  model: "openai/gpt-oss-20b",
  temperature: 0.7, // 0.7 for more conversational chat
  maxRetries: 1, // Prevent silent exponential backoff hanging
  timeout: 30000,
});

// Book chats answer from retrieved material — lower temperature = fewer invented details.
export const groundedModel = new ChatGroq({
  model: "openai/gpt-oss-20b",
  temperature: 0.3,
  maxRetries: 1,
  timeout: 30000,
});