// Booking state of one website chat: what the customer has told us about
// the trip so far, kept between messages (ai_sessions.booking), so the
// assistant never asks twice for the date or the number of people, a
// change ("make it the 5th") replaces the old value, and the team gets one
// clean summary.
//
// The model fills the fields with every reply (schema.ts); the code here
// cleans them, merges them with what was known before and decides what is
// still missing. Nothing here confirms anything: a complete request is
// handed to the team, who confirm by WhatsApp or phone.

import { COMPANY } from "./company.ts";

export const SERVICES = ["tour", "transfer", "car_with_driver", "hotel", "other", ""] as const;
export type BookingService = (typeof SERVICES)[number];

export interface BookingState {
  service: BookingService;
  // Tour name, route or hotel/city, in the customer's words.
  what: string;
  date: string; // YYYY-MM-DD
  pickup: string;
  destination: string;
  passengers: number; // 0 = unknown
  vehicle: string;
  contact: string;
  notes: string;
}

export const BOOKING_FIELDS = ["service", "what", "date", "pickup", "destination", "passengers", "vehicle", "contact", "notes"] as const;

export const EMPTY_BOOKING: BookingState = {
  service: "",
  what: "",
  date: "",
  pickup: "",
  destination: "",
  passengers: 0,
  vehicle: "",
  contact: "",
  notes: "",
};

// JSON Schema of the "booking" field (all required: Groq strict mode).
export const BOOKING_JSON_SCHEMA = {
  type: "object",
  properties: {
    service: { type: "string", enum: [...SERVICES] },
    what: { type: "string", description: "Tour name, route or hotel city, as the customer said it" },
    date: { type: "string", description: "YYYY-MM-DD or empty" },
    pickup: { type: "string" },
    destination: { type: "string" },
    passengers: { type: "integer", description: "0 if unknown" },
    vehicle: { type: "string" },
    contact: { type: "string", description: "WhatsApp number or e-mail only if the customer gave one" },
    notes: { type: "string" },
  },
  required: [...BOOKING_FIELDS],
  additionalProperties: false,
} as const;

const MONEY = /(?:₾|\$|€|\b(?:GEL|USD|EUR|lari|лари|ლარ\S*)\b)\s*\d+|\d+\s*(?:₾|\$|€|\b(?:GEL|USD|EUR|lari|лари|ლარ\S*))/giu;
const text = (v: unknown, max = 160) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f<>]/g, " ")
    .replace(MONEY, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

function todayIso(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function cleanDate(v: unknown, now: Date): string {
  const s = String(v ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return ""; // 2027-02-31
  // A date in the past, or more than two years ahead, is a misreading.
  const today = todayIso(now);
  if (s < today) return "";
  if (+m[1] > now.getUTCFullYear() + 2) return "";
  return s;
}

// The model's "booking" object → a state we can store. Anything malformed
// becomes empty rather than wrong.
export function cleanBooking(raw: unknown, now = new Date()): BookingState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const service = (SERVICES as readonly string[]).includes(String(r.service)) ? (r.service as BookingService) : "";
  const pax = Number(r.passengers);
  return {
    service,
    what: text(r.what),
    date: cleanDate(r.date, now),
    pickup: text(r.pickup),
    destination: text(r.destination),
    passengers: Number.isInteger(pax) && pax >= 1 && pax <= 99 ? pax : 0,
    vehicle: text(r.vehicle, 60),
    contact: text(r.contact, 80),
    notes: text(r.notes, 300),
  };
}

// What we knew + what this reply says. A newer non-empty value wins, so a
// changed date replaces the old one; an empty one never erases a detail
// (a model that forgot a field does not lose it).
export function mergeBooking(prev: BookingState | null | undefined, next: BookingState | null | undefined): BookingState {
  const a: BookingState = { ...EMPTY_BOOKING, ...(prev || {}) };
  if (!next) return a;
  // A different service for a different subject is a new request: start
  // again from it (the contact stays).
  const fresh = Boolean(next.service && a.service && next.service !== a.service && next.what && next.what !== a.what);
  const out: BookingState = fresh ? { ...EMPTY_BOOKING, contact: a.contact } : { ...a };
  for (const f of BOOKING_FIELDS) if (filled(next, f)) (out as unknown as Record<string, unknown>)[f] = next[f];
  return out;
}

const filled = (b: BookingState, f: keyof BookingState) => (f === "passengers" ? b.passengers > 0 : Boolean(b[f]));

export function isEmptyBooking(b: BookingState | null | undefined): boolean {
  if (!b) return true;
  return BOOKING_FIELDS.every((f) => !filled(b, f));
}

// What the team needs before it can confirm.
const NEEDS: Record<string, (keyof BookingState)[]> = {
  tour: ["what", "date", "passengers", "pickup"],
  transfer: ["pickup", "destination", "date", "passengers"],
  car_with_driver: ["date", "pickup", "passengers"],
  hotel: ["what", "date", "passengers"],
  other: ["what", "date"],
};

export function missingFields(b: BookingState | null | undefined): (keyof BookingState)[] {
  if (!b || !b.service) return ["service"];
  const need = NEEDS[b.service] || NEEDS.other;
  return need.filter((f) => !filled(b, f));
}

export function isComplete(b: BookingState | null | undefined): boolean {
  return !isEmptyBooking(b) && missingFields(b).length === 0;
}

const LABELS: Record<keyof BookingState, string> = {
  service: "Service",
  what: "Tour / route / hotel",
  date: "Date",
  pickup: "Pickup",
  destination: "Destination",
  passengers: "People",
  vehicle: "Vehicle",
  contact: "Contact",
  notes: "Notes",
};

// For the prompt: known details and what is still missing.
export function bookingStateText(b: BookingState | null): string {
  if (isEmptyBooking(b)) return "";
  const s = b as BookingState;
  const known = BOOKING_FIELDS.filter((f) => filled(s, f)).map((f) => `- ${LABELS[f]}: ${s[f]}`);
  const missing = missingFields(s).map((f) => LABELS[f]);
  return [...known, missing.length ? `Still missing: ${missing.join(", ")}` : "All details needed for the team are known: hand over to the team."].join("\n");
}

// One line the customer can send us on WhatsApp (no contact details: the
// number they write from is the contact).
export function handoffSummary(b: BookingState): string {
  return BOOKING_FIELDS.filter((f) => f !== "contact" && filled(b, f))
    .map((f) => `${LABELS[f]}: ${b[f]}`)
    .join("; ");
}

export function whatsappHandoffLink(waLink: string, b: BookingState | null): string {
  if (!b || isEmptyBooking(b)) return waLink;
  const summary = handoffSummary(b);
  if (!summary) return waLink;
  return `${waLink}?text=${encodeURIComponent(`Hello ${COMPANY.name}! Booking request: ${summary}`)}`;
}

// The same request twice must not alert the team twice.
export function bookingKey(b: BookingState): string {
  return BOOKING_FIELDS.filter((f) => f !== "notes")
    .map((f) => String(b[f]).toLowerCase().replace(/\s+/g, " ").trim())
    .join("|");
}
