// Request checks shared by the public API routes.
import { z } from "zod";

export class RequestError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

/**
 * Reads a JSON body of at most `maxBytes`, also when the client sent no
 * Content-Length (chunked), and only with a JSON content type.
 */
export async function readJsonBody(request, maxBytes) {
  const type = (request.headers.get("content-type") || "").toLowerCase();
  if (!type.startsWith("application/json")) throw new RequestError("unsupported_media_type", 415);
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new RequestError("payload_too_large", 413);

  const reader = request.body?.getReader();
  if (!reader) throw new RequestError("empty_body");
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(() => {});
      throw new RequestError("payload_too_large", 413);
    }
    chunks.push(value);
  }
  const text = new TextDecoder().decode(Buffer.concat(chunks));
  try {
    return JSON.parse(text);
  } catch {
    throw new RequestError("invalid_json");
  }
}

// ── /api/bookings/create ────────────────────────────────────────────────
// Type and size checks only. The route still trims every field to its own,
// shorter limits and prices tours on the server, so these bounds are
// generous on purpose: a real customer's request must never fail here.
const text = (max) => z.string().max(max);
const optText = (max) => text(max).nullish();
const numberish = z.union([z.number().finite(), z.string().max(24)]).nullish();

export const bookingRequestSchema = z.looseObject({
  type: optText(20),
  tourId: optText(300),
  tourTitle: optText(600),
  tourType: optText(20),
  date: optText(60),
  time: optText(20),
  name: optText(300),
  phone: optText(64),
  contactPhone: optText(64),
  email: optText(320),
  people: numberish,
  adults: numberish,
  children: numberish,
  passengers: numberish,
  couponCode: optText(64),
  vehicle: optText(60),
  vehicleName: optText(120),
  channel: optText(60),
  notes: optText(5000),
  language: optText(10),
  country: optText(120),
  pickup: optText(1000),
  dropoff: optText(1000),
  distanceKm: numberish,
  duration: numberish,
  price: numberish,
  priceGEL: numberish,
  unitPrice: numberish,
  baseTotalPrice: numberish,
  source: z.record(z.string(), z.union([z.string().max(1000), z.number(), z.boolean(), z.null()])).nullish(),
  turnstileToken: optText(2048),
  // Honeypot: no field by this name is ever shown to people.
  website: optText(500),
});

/** Validated booking body, or a RequestError with the first failing field. */
export function parseBookingRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("invalid_body");
  const parsed = bookingRequestSchema.safeParse(body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path?.join(".") || "body";
    const err = new RequestError("invalid_field");
    err.field = field;
    throw err;
  }
  return parsed.data;
}
