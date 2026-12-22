import { NO_REPLY, REPLY_JSON_SCHEMA, parseJson, parseReply } from "../schema.ts";
import {
  ProviderError,
  failureFromStatus,
  type FetchLike,
  type GenerateRequest,
  type Provider,
  type ProviderResult,
} from "../types.ts";
import { asKeys, withKeys } from "../keys.ts";

// Groq's OpenAI-compatible chat completions API.
// Models with constrained decoding (strict json_schema) get the schema
// itself; the others get JSON object mode with the schema in the prompt
// (console.groq.com/docs/structured-outputs, December 2026).

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const STRICT_SCHEMA_MODELS = /^(openai\/gpt-oss|qwen\/)/;
// gpt-oss reasons before answering; "low" keeps it fast and cheap.
const REASONING_MODELS = /^openai\/gpt-oss/;

export function createGroqProvider({
  apiKey,
  models,
  fetchImpl = fetch,
}: {
  // One key, or several (each Groq account has a quota of its own; keys.ts).
  apiKey: string | string[];
  models: string[];
  fetchImpl?: FetchLike;
}): Provider {
  const keys = asKeys(apiKey);
  return {
    name: "groq",
    models,
    configured: keys.length > 0 && models.length > 0,
    generate: (model: string, req: GenerateRequest) => withKeys("groq", keys, model, (key) => generateWith(key, model, req)),
  };

  async function generateWith(apiKey: string, model: string, req: GenerateRequest): Promise<ProviderResult> {
      const started = Date.now();
      // Strict mode needs every property required; the other schemas
      // (inbox) have optional ones, so they go in the prompt.
      const strict = !req.schema && STRICT_SCHEMA_MODELS.test(model);
      const system = strict
        ? req.system
        : `${req.system}\n\nAnswer with one JSON object only, matching this JSON schema:\n${JSON.stringify(req.schema || REPLY_JSON_SCHEMA)}`;
      const body: Record<string, unknown> = {
        model,
        messages: [{ role: "system", content: system }, ...req.turns.map((t) => ({ role: t.role, content: t.text }))],
        max_completion_tokens: req.maxTokens,
        temperature: 0.4,
        response_format: strict
          ? { type: "json_schema", json_schema: { name: "assistant_reply", strict: true, schema: REPLY_JSON_SCHEMA } }
          : { type: "json_object" },
      };
      if (REASONING_MODELS.test(model)) body.reasoning_effort = "low";

      let res: Response;
      try {
        res = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(req.timeoutMs),
        });
      } catch (err) {
        const e = err as Error;
        const timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
        throw new ProviderError("groq", model, timedOut ? "timeout" : "unavailable", e?.message || "network error");
      }

      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) {
        const retryAfter = Number(res.headers.get("retry-after")) || null;
        throw new ProviderError("groq", model, failureFromStatus(res.status), data?.error?.message || res.statusText, {
          status: res.status,
          retryAfterSec: retryAfter,
        });
      }
      const choice = data?.choices?.[0];
      const content = String(choice?.message?.content || "");
      const json = req.schema ? parseJson(content) : null;
      const out = req.schema ? (json ? NO_REPLY : null) : parseReply(content);
      if (!out) throw new ProviderError("groq", model, "invalid_output", String(choice?.finish_reason || "no JSON"));
      return {
        out,
        ...(json ? { json } : {}),
        provider: "groq",
        model,
        usage: {
          inputTokens: Number(data?.usage?.prompt_tokens) || 0,
          outputTokens: Number(data?.usage?.completion_tokens) || 0,
        },
        latencyMs: Date.now() - started,
      };
  }
}
