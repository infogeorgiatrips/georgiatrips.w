import { INTENTS, type AssistantReply, type Intent } from "./types.ts";
import { BOOKING_JSON_SCHEMA, cleanBooking } from "./booking.ts";

// The answer's JSON schema, written once in plain JSON Schema: Gemini takes
// it as responseJsonSchema, Groq as a strict json_schema (which needs every
// property required and no extra ones).
export const REPLY_JSON_SCHEMA = {
  type: "object",
  properties: {
    // First, so the reply that follows is written in it.
    language: { type: "string", description: "ISO 639-1 code of the customer's latest message, e.g. ka, en, ru, tr, ar" },
    reply: { type: "string", description: "The answer to the customer, in that language" },
    intent: { type: "string", enum: [...INTENTS] },
    needsOperator: { type: "boolean" },
    booking: BOOKING_JSON_SCHEMA,
  },
  required: ["language", "reply", "intent", "needsOperator", "booking"],
  additionalProperties: false,
} as const;

// A model's raw JSON text → an object, or null.
export function parseJson(text: string): Record<string, unknown> | null {
  try {
    // Some models wrap JSON in a ```json fence despite JSON mode.
    // or put a sentence before it: from the first brace to the last.
    const bare = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    const data = JSON.parse(/^[^[{]*\{/.test(bare) ? bare.slice(bare.indexOf("{"), bare.lastIndexOf("}") + 1) : bare);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Gemini's older schema dialect (type "OBJECT", propertyOrdering), as the
// inbox code writes it → plain JSON Schema, which both providers take.
export function toJsonSchema(schema: unknown): Record<string, unknown> {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "propertyOrdering") continue;
      if (key === "type" && typeof value === "string") out.type = value.toLowerCase();
      else if (key === "properties" && value && typeof value === "object") {
        out.properties = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, walk(v)]));
      } else out[key] = walk(value);
    }
    return out;
  };
  return walk(schema) as Record<string, unknown>;
}

// The `out` of a result asked with a schema of its own (see GenerateRequest).
export const NO_REPLY: AssistantReply = { language: "", reply: "", intent: "other", needsOperator: false };

// A model's raw JSON text → a reply we can trust the shape of, or null.
export function parseReply(text: string): AssistantReply | null {
  let data: unknown;
  try {
    // Some models wrap JSON in a ```json fence despite JSON mode.
    data = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const reply = typeof d.reply === "string" ? d.reply.trim() : "";
  if (!reply) return null;
  const language = typeof d.language === "string" ? d.language.trim().toLowerCase().slice(0, 8) : "";
  const intent = (INTENTS as readonly string[]).includes(d.intent as string) ? (d.intent as Intent) : "other";
  const out: AssistantReply = { language: language || "en", reply, intent, needsOperator: d.needsOperator === true };
  if (d.booking && typeof d.booking === "object") out.booking = cleanBooking(d.booking);
  return out;
}
