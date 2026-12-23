import type { FetchLike, Provider } from "../types.ts";
import { createOpenAiProvider } from "./openai.ts";

// Groq's chat completions API (console.groq.com/docs, December 2026).
// gpt-oss takes the JSON schema itself (strict json_schema); the others get
// JSON object mode with the schema in the prompt.

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const GPT_OSS = /^openai\/gpt-oss/;
const QWEN = /^qwen\//;

export function createGroqProvider({ apiKey, models, fetchImpl }: { apiKey: string | string[]; models: string[]; fetchImpl?: FetchLike }): Provider {
  return createOpenAiProvider({
    name: "groq",
    endpoint: ENDPOINT,
    apiKey,
    models,
    fetchImpl,
    strictSchema: (model) => GPT_OSS.test(model),
    extra: (model) => {
      // gpt-oss reasons before answering; "low" keeps it fast and cheap.
      if (GPT_OSS.test(model)) return { reasoning_effort: "low" };
      // Qwen can answer without reasoning; JSON mode refuses the raw format.
      if (QWEN.test(model)) return { reasoning_effort: "none", reasoning_format: "hidden" };
      return {};
    },
  });
}
