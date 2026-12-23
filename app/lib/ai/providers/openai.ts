import { NO_REPLY, REPLY_JSON_SCHEMA, parseJson, parseReply } from "../schema.ts";
import {
  ProviderError,
  failureFromStatus,
  type FetchLike,
  type GenerateRequest,
  type Provider,
  type ProviderName,
  type ProviderResult,
} from "../types.ts";
import { asKeys, withKeys } from "../keys.ts";

// Providers with an OpenAI-compatible chat completions API (Groq, OpenRouter):
// one HTTP call, the same errors, the same JSON answer. What differs is the
// address and a few fields of the request (`extra`).

export function createOpenAiProvider({
  name,
  endpoint,
  apiKey,
  models,
  strictSchema = () => false,
  extra = () => ({}),
  fetchImpl = fetch,
}: {
  name: ProviderName;
  endpoint: string;
  // One key, or several (each account has a quota of its own; keys.ts).
  apiKey: string | string[];
  models: string[];
  // Models with constrained decoding: they get the schema itself.
  strictSchema?: (model: string) => boolean;
  extra?: (model: string) => Record<string, unknown>;
  fetchImpl?: FetchLike;
}): Provider {
  const keys = asKeys(apiKey);
  return {
    name,
    models,
    configured: keys.length > 0 && models.length > 0,
    generate: (model: string, req: GenerateRequest) => withKeys(name, keys, model, (key) => generateWith(key, model, req)),
  };

  async function generateWith(key: string, model: string, req: GenerateRequest): Promise<ProviderResult> {
    const started = Date.now();
    // Strict mode needs every property required; the other schemas
    // (inbox) have optional ones, so they go in the prompt.
    const strict = !req.schema && strictSchema(model);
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
      ...extra(model),
    };

    let res: Response;
    try {
      res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(req.timeoutMs),
      });
    } catch (err) {
      const e = err as Error;
      const timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
      throw new ProviderError(name, model, timedOut ? "timeout" : "unavailable", e?.message || "network error");
    }

    const data = (await res.json().catch(() => ({}))) as any;
    // OpenRouter also reports a failure of the model behind it as a 200 with
    // an "error" in the body, its code being the HTTP status.
    const status = res.ok && data?.error ? Number(data.error.code) || 502 : res.status;
    if (!res.ok || data?.error) {
      const retryAfter = Number(res.headers.get("retry-after")) || null;
      throw new ProviderError(name, model, failureFromStatus(status), data?.error?.message || res.statusText, {
        status,
        retryAfterSec: retryAfter,
      });
    }
    const choice = data?.choices?.[0];
    const content = String(choice?.message?.content || "");
    const json = req.schema ? parseJson(content) : null;
    const out = req.schema ? (json ? NO_REPLY : null) : parseReply(content);
    if (!out) throw new ProviderError(name, model, "invalid_output", String(choice?.finish_reason || "no JSON"));
    return {
      out,
      ...(json ? { json } : {}),
      provider: name,
      model,
      usage: {
        inputTokens: Number(data?.usage?.prompt_tokens) || 0,
        outputTokens: Number(data?.usage?.completion_tokens) || 0,
      },
      latencyMs: Date.now() - started,
    };
  }
}
