// Langfuse v5 tracing: OpenTelemetry + Langfuse span processor.
// Imported once at the top of index.js (right after dotenv) so every
// LangChain / OpenAI call traced via services/langfuse.js is exported.
// Reads LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL.
import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";

export const langfuseSpanProcessor = new LangfuseSpanProcessor();

if (process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) {
  const sdk = new NodeSDK({ spanProcessors: [langfuseSpanProcessor] });
  sdk.start();
  console.log("[langfuse] OpenTelemetry tracing started");
  const shutdown = () => sdk.shutdown().finally(() => process.exit(0));
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} else {
  console.warn("[langfuse] keys not set — tracing disabled");
}
