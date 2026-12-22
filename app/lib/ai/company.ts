// Company identity: the one place the assistant learns who it works for.
//
// Every prompt (website chat, WhatsApp / Messenger / Instagram inbox, the
// manager relay, the learning notes), the fixed texts and the reply polish
// read the name and the services from here. Change a fact here and every
// channel says the new thing on the next deploy.
//
// Only facts the owner has confirmed belong here. Prices, tours, routes and
// dates are NOT here: they come from Firestore (tours, transfer pricing,
// hotels) and the admin knowledge base, so they are always current.
//
// No imports: the tests (node --test) and both assistants load this file.

export const COMPANY = {
  // The official brand. Always these two words, in every language and
  // script; Georgian text adds case endings with a hyphen ("Georgia Trips-ის").
  name: "Georgia Trips",
  domain: "georgiatrips.ge",
  city: "Batumi",
  country: "Georgia",
  address: "27 Kutaisi Street, Batumi, Adjara, Georgia",
  languages: ["Georgian", "English", "Russian", "Turkish", "Arabic"],
} as const;

// What Georgia Trips does, as confirmed by the owner (December 2026).
export const SERVICES = [
  "Private tours (own car with a professional driver; price per vehicle)",
  "Group tours (shared, price per person)",
  "Domestic transfers across Georgia and international transfers",
  "Airport transfers",
  "Cars with professional drivers (no self-drive rental)",
  "VIP and corporate transportation",
  "Hotel reservations",
  "Apartment management",
  "Professional guides",
  "Tours and experiences throughout Georgia, multi-day trips included",
] as const;

// Things customers ask for that Georgia Trips does NOT offer. The assistant
// says so plainly instead of improvising.
export const NOT_OFFERED = [
  "self-drive car rental (every vehicle comes with a professional driver)",
  "flight tickets",
  "visa processing",
] as const;

export const BOOKING_PROCESS = [
  "The customer sends a request (website, WhatsApp, Messenger, Instagram or this chat).",
  "The assistant collects the details: which tour or transfer, date, pickup place, destination, number of people, vehicle wishes, contact if needed.",
  "The Georgia Trips team confirms availability and the final details by WhatsApp or phone.",
  "The customer pays on the day of the tour or transfer, as agreed in the confirmation. No prepayment.",
] as const;

// The company block every prompt starts its data with.
export function companyFactsText(): string {
  return [
    "## Company (official, always true)",
    `- Name: ${COMPANY.name} (website ${COMPANY.domain}). Never write it any other way: not "GeorgiaTrips", "Georgia Trip", "Georgian Trips" or a translation.`,
    `- Based in ${COMPANY.city}, ${COMPANY.country}; office: ${COMPANY.address}. The team speaks ${COMPANY.languages.join(", ")}.`,
    "- Services:",
    ...SERVICES.map((s) => `  - ${s}`),
    `- Not offered: ${NOT_OFFERED.join("; ")}.`,
    "- Booking process:",
    ...BOOKING_PROCESS.map((s, i) => `  ${i + 1}. ${s}`),
    "- A booking is confirmed only when the team confirms it. Prices are in Georgian lari (₾, GEL). Group tours: per person. Private tours, transfers and cars with driver: per vehicle.",
  ].join("\n");
}

// Spellings models (and people) use for the brand. Domain names, e-mail
// addresses and @handles are left alone.
const BRAND_VARIANTS =
  /(?<![@\w./-])(?:Georgia(?:n)?[ \t_-]?[TP]rips?|GEORGIA ?TRIPS|Georgia ?trips|georgiatrips|Джорджия ?Трипс|Джорджиа ?Трипс|ჯორჯია ?ტრიპსი?|ჯორჯია ?თრიფსი?)(?:'s)?(?![\w.@]*\.(?:ge|com)\b)(?![\w@])/gu;

// "GeorgiaTrips-ის" → "Georgia Trips-ის"; "Georgian Trips" → "Georgia Trips".
// "Georgia trips" (lower-case t) is a normal phrase ("our Georgia trips")
// unless it is glued together, so only the glued lower-case form is fixed.
export function fixBrand(text: string): string {
  return String(text || "").replace(BRAND_VARIANTS, (m) => {
    if (/^Georgia trips$/.test(m)) return m;
    return m.endsWith("'s") ? `${COMPANY.name}'` : COMPANY.name;
  });
}
