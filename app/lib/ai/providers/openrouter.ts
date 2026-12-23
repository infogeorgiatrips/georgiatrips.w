import type { FetchLike, Provider } from "../types.ts";
import { createOpenAiProvider } from "./openai.ts";

// OpenRouter: free models of several companies behind one key. Off unless
// OPENROUTER_API_KEY is set. Free models (their names end in ":free") allow
// 20 requests a minute and 50 a day per account (openrouter.ai/docs, December
// 2026), but take long prompts, so they answer from the full company brief
// when every Gemini model is overloaded.

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export function createOpenRouterProvider({ apiKey, models, fetchImpl }: { apiKey: string | string[]; models: string[]; fetchImpl?: FetchLike }): Provider {
  return createOpenAiProvider({
    name: "openrouter",
    endpoint: ENDPOINT,
    apiKey,
    models,
    fetchImpl,
    // The customer is waiting: as little reasoning as the model allows.
    extra: () => ({ reasoning: { effort: "low" } }),
  });
}
