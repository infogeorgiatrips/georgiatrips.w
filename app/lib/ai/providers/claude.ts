import Anthropic from "@anthropic-ai/sdk";
import { NO_REPLY, REPLY_JSON_SCHEMA, parseJson, parseReply } from "../schema.ts";
import { ProviderError, failureFromStatus, type GenerateRequest, type Provider, type ProviderResult } from "../types.ts";

// Anthropic Claude, through the official SDK. Off unless ANTHROPIC_API_KEY
// is set in Vercel; then it is the paid, most capable model of the chain:
// by default only the last resort when every free Gemini and Groq model
// failed (AI_CLAUDE_ROLE=fallback), or the first choice for complex
// requests (AI_CLAUDE_ROLE=complex). See config.ts and router.ts.
//
// The reply comes back as JSON constrained to the same schema the other
// providers get (structured outputs), so nothing downstream changes.

// Models that accept the server-side refusal fallback.
const SERVER_FALLBACK = /^claude-(opus-5|fable-5|sonnet-5-5)/;

// Claude's structured outputs want every object closed.
export function closedSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(closedSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    out[k] = k === "properties" && v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, closedSchema(pv)]))
      : closedSchema(v);
  }
  if (out.type === "object" && !("additionalProperties" in out)) out.additionalProperties = false;
  return out;
}

type MessagesClient = Pick<Anthropic, "beta">;

export function createClaudeProvider({
  apiKey,
  models,
  effort = "low",
  client,
}: {
  apiKey: string;
  models: string[];
  effort?: "low" | "medium" | "high";
  // Tests pass a fake; production builds the SDK client on first use.
  client?: MessagesClient;
}): Provider {
  let sdk: MessagesClient | undefined = client;
  return {
    name: "claude",
    models,
    configured: Boolean(apiKey || client) && models.length > 0,
    async generate(model: string, req: GenerateRequest): Promise<ProviderResult> {
      const started = Date.now();
      // Retries are the fallback chain's job (fallback.ts), not the SDK's.
      sdk ||= new Anthropic({ apiKey, maxRetries: 0 });
      const messages: Anthropic.Beta.BetaMessageParam[] = [];
      for (const t of req.turns) {
        const role = t.role === "assistant" ? "assistant" : "user";
        if (!messages.length && role === "assistant") continue; // must start with the customer
        messages.push({ role, content: t.text || "…" });
      }
      const params: Record<string, unknown> = {
        model,
        // Thinking counts against max_tokens on current models.
        max_tokens: Math.max(2048, req.maxTokens * 3),
        system: req.system,
        messages,
        output_config: { effort, format: { type: "json_schema", schema: closedSchema(req.schema || REPLY_JSON_SCHEMA) } },
      };
      if (SERVER_FALLBACK.test(model)) {
        params.betas = ["server-side-fallback-2026-07-01"];
        params.fallbacks = "default";
      }

      let res: Anthropic.Beta.BetaMessage;
      try {
        res = (await sdk.beta.messages.create(params as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming, {
          timeout: req.timeoutMs,
        })) as Anthropic.Beta.BetaMessage;
      } catch (err) {
        const e = err as { status?: number; message?: string; name?: string; headers?: { get?: (k: string) => string | null } };
        if (err instanceof Anthropic.APIConnectionTimeoutError || e?.name === "TimeoutError" || e?.name === "AbortError") {
          throw new ProviderError("claude", model, "timeout", e?.message || "timeout");
        }
        if (typeof e?.status === "number") {
          const retryAfter = Number(e.headers?.get?.("retry-after")) || null;
          throw new ProviderError("claude", model, failureFromStatus(e.status), String(e.message || "").slice(0, 300), {
            status: e.status,
            retryAfterSec: retryAfter,
          });
        }
        throw new ProviderError("claude", model, "unavailable", e?.message || "network error");
      }

      if (res.stop_reason === "refusal") throw new ProviderError("claude", model, "invalid_output", "refusal");
      const text = (res.content || [])
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      const json = req.schema ? parseJson(text) : null;
      const out = req.schema ? (json ? NO_REPLY : null) : parseReply(text);
      if (!out) throw new ProviderError("claude", model, "invalid_output", String(res.stop_reason || "no JSON"));
      return {
        out,
        ...(json ? { json } : {}),
        provider: "claude",
        model: res.model || model,
        usage: { inputTokens: Number(res.usage?.input_tokens) || 0, outputTokens: Number(res.usage?.output_tokens) || 0 },
        latencyMs: Date.now() - started,
      };
    },
  };
}
