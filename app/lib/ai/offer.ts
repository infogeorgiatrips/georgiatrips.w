import { replyMatchesLanguage } from "./language.ts";
import { extractAmounts } from "./validator.ts";

// A price offer for a ready request, built from the site's own prices.
//
// The model only picks lines: which listed price applies (a tour per person
// or per vehicle, a transfer route for a vehicle type) and how many of it.
// Every unit price must appear in the company data the model was shown, and
// the total is added up here, in code, so a price the site does not state,
// or a miscounted sum, can never reach a customer.
//
// The customer's text is written by the model with "{PRICE}" where the
// total goes, so the manager's own price can take its place later.

export interface OfferItem {
  label: string;
  unitPrice: number;
  qty: number;
}

export interface Offer {
  total: number;
  currency: "GEL";
  items: OfferItem[];
  // The message to the customer, in their language, with {PRICE}.
  text: string;
}

export const PRICE_PLACEHOLDER = "{PRICE}";
// The ways a model writes the placeholder: {PRICE}, {{price}}, [PRICE], {ფასი}.
const PRICE_FORMS = /\{+\s*(?:total[ _]?)?(?:price|ფასი|цена|fiyat|السعر)\s*\}+|\[\s*(?:total[ _]?)?PRICE\s*\]/giu;
// Any unfilled template field: "{PRICE}", "{DATE}", "[PRICE]".
const TEMPLATE_FIELD = /[{}]|\[\s*[A-Z][A-Z _]*\]/u;

// True when a text still has a template field in it: it must never be sent.
export const hasPlaceholder = (text: unknown) => TEMPLATE_FIELD.test(String(text || ""));

// The offer in fixed words, when the model's own text can't be used.
const OFFER_TEXT: Record<string, string> = {
  ka: "თქვენი მოთხოვნის მიხედვით, სრული ფასია {PRICE}. გაწყობთ?",
  en: "For your request, the total price is {PRICE}. Does that suit you?",
  ru: "По Вашему запросу полная стоимость — {PRICE}. Вам подходит?",
  uk: "За Вашим запитом повна вартість — {PRICE}. Вам підходить?",
  tr: "Talebiniz için toplam fiyat {PRICE}. Sizin için uygun mu?",
  ar: "السعر الإجمالي لطلبكم هو {PRICE}. هل يناسبكم؟",
  he: "המחיר הכולל לבקשה שלכם הוא {PRICE}. האם זה מתאים לכם?",
};

// The model's offer text when it is usable: in the customer's language, the
// total exactly where {PRICE} stands, no other field and no amount of its own.
export function offerTextFor(text: string, language: string): string {
  const own = String(text || "").replace(PRICE_FORMS, PRICE_PLACEHOLDER);
  const rest = own.split(PRICE_PLACEHOLDER).join("");
  const usable = own.includes(PRICE_PLACEHOLDER) && !hasPlaceholder(rest) && !extractAmounts(rest).length;
  if (usable && (!language || replyMatchesLanguage(rest, language))) return own;
  return OFFER_TEXT[language] || OFFER_TEXT.en;
}

// A transfer in one line: the route, the car, the price.
const SUITS: Record<string, string> = {
  ka: "გაწყობთ?", en: "Does that suit you?", ru: "Вам подходит?", uk: "Вам підходить?", tr: "Sizin için uygun mu?", ar: "هل يناسبكم؟", he: "האם זה מתאים לכם?",
};
export function carOfferText(language: string, vehicle: VehicleKey, route = ""): string {
  const code = OPTION_WORDS[language] ? language : "en";
  const car = OPTION_WORDS[code][vehicle].replace(/\s*\([^)]*\)/, "");
  const start = route ? `${route}, ${car}` : `${car[0].toUpperCase()}${car.slice(1)}`;
  return `${start}: ${PRICE_PLACEHOLDER}. ${SUITS[code]} 🚗`;
}

const MAX_ITEMS = 6;
const MAX_QTY = 60;

export type OfferProblem = "no_items" | "price_not_in_data" | "bad_quantity" | "no_text";

export function buildOffer(
  raw: { offerItems?: unknown; offerText?: unknown },
  sources: string
): { offer: Offer | null; problem?: OfferProblem } {
  const list = Array.isArray(raw.offerItems) ? raw.offerItems.slice(0, MAX_ITEMS) : [];
  if (!list.length) return { offer: null, problem: "no_items" };
  const known = new Set(extractAmounts(sources));
  const items: OfferItem[] = [];
  for (const entry of list) {
    const e = (entry || {}) as Record<string, unknown>;
    const unitPrice = Number(e.unitPrice);
    const qty = Number(e.qty ?? 1);
    if (!(unitPrice > 0) || !known.has(unitPrice)) return { offer: null, problem: "price_not_in_data" };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { offer: null, problem: "bad_quantity" };
    items.push({ label: String(e.label || "").trim().slice(0, 120) || "—", unitPrice, qty });
  }
  const text = String(raw.offerText || "").trim();
  if (!text) return { offer: null, problem: "no_text" };
  const total = Math.round(items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0) * 100) / 100;
  return { offer: { total, currency: "GEL", items, text: text.slice(0, 1200) } };
}

// ── Prices of several cars to choose from ────────────────────────────

export type VehicleKey = "sedan" | "minivan" | "jeep" | "sprinter";
export interface VehicleOption {
  vehicle: VehicleKey;
  price: number;
}

const VEHICLE_WORDS: [VehicleKey, RegExp][] = [
  ["sedan", /სედან\S*|sedan\S*|седан\S*/giu],
  ["minivan", /მინივენ\S*|მინივან\S*|mini-?\s?van\S*|минив[эе]н\S*/giu],
  ["jeep", /ჯიპ\S*|jeep\S*|\bsuvs?\b|4\s?[x×х]\s?4|джип\S*|внедорожник\S*/giu],
  ["sprinter", /სპრინტერ\S*|მიკროავტობუს\S*|sprinter\S*|mini-?\s?bus\S*|спринтер\S*|микроавтобус\S*/giu],
];

// One line per car for the same trip ("sedan 50, minivan 70, 4x4 120") is a
// choice, never a sum. The lines as { vehicle, item }, or null when they are
// something else: one line, or different trips ("airport – hotel, sedan" and
// "Batumi – Gudauri, jeep") that do add up.
export function vehicleChoice(offerItems: unknown): { vehicle: VehicleKey; item: Record<string, unknown> }[] | null {
  const list = (Array.isArray(offerItems) ? offerItems : []) as Record<string, unknown>[];
  if (list.length < 2) return null;
  const out: { vehicle: VehicleKey; item: Record<string, unknown> }[] = [];
  const trips = new Set<string>();
  for (const item of list) {
    let rest = String(item?.label || "").toLowerCase();
    const named = VEHICLE_WORDS.filter(([, re]) => rest.search(re) >= 0);
    for (const [, re] of VEHICLE_WORDS) rest = rest.replace(re, " ");
    const vehicles = new Set(named.map(([v]) => v));
    if (vehicles.size !== 1) return null;
    out.push({ vehicle: named[0][0], item });
    // What is left names the trip, without "(up to 3 people)".
    const trip = rest.replace(/\([^)]*\)/g, " ").replace(/[^\p{L}]+/gu, " ").trim();
    if (trip) trips.add(trip);
  }
  if (new Set(out.map((o) => o.vehicle)).size !== out.length) return null;
  // Every line with a trip of its own: they are parts of one journey.
  return trips.size === out.length ? null : out;
}

/** The cars a text names. */
export const vehiclesIn = (text: string): VehicleKey[] => VEHICLE_WORDS.filter(([, re]) => String(text).toLowerCase().search(re) >= 0).map(([v]) => v);

// Does a message list the prices of several cars (a choice, not an offer)?
export const listsCars = (text: string) =>
  extractAmounts(text).length > 1 && VEHICLE_WORDS.filter(([, re]) => String(text).search(re) >= 0).length > 1;

const OPTION_WORDS: Record<string, { head: string; ask: string; askPeople: string } & Record<VehicleKey, string>> = {
  ka: { head: "ფასი ერთი მიმართულებით, მანქანაზე:", ask: "რომელი მანქანა გირჩევნიათ?", askPeople: "რამდენი ადამიანი იქნებით და რომელი მანქანა გირჩევნიათ?", sedan: "სედანი (3 ადამიანამდე)", minivan: "მინივენი", jeep: "ჯიპი 4x4 (4 ადამიანამდე)", sprinter: "სპრინტერი" },
  en: { head: "Price one way, per car:", ask: "Which car would you like?", askPeople: "How many people are you, and which car would you like?", sedan: "sedan (up to 3 people)", minivan: "minivan", jeep: "4x4 SUV (up to 4 people)", sprinter: "Sprinter minibus" },
  ru: { head: "Цена в одну сторону, за машину:", ask: "Какую машину Вы предпочитаете?", askPeople: "Сколько вас человек и какую машину Вы предпочитаете?", sedan: "седан (до 3 человек)", minivan: "минивэн", jeep: "внедорожник 4x4 (до 4 человек)", sprinter: "микроавтобус Sprinter" },
  uk: { head: "Ціна в один бік, за авто:", ask: "Яке авто Вам більше підходить?", askPeople: "Скільки вас осіб і яке авто Вам більше підходить?", sedan: "седан (до 3 осіб)", minivan: "мінівен", jeep: "позашляховик 4x4 (до 4 осіб)", sprinter: "мікроавтобус Sprinter" },
  tr: { head: "Tek yön, araç başı fiyat:", ask: "Hangi aracı tercih edersiniz?", askPeople: "Kaç kişisiniz ve hangi aracı tercih edersiniz?", sedan: "sedan (3 kişiye kadar)", minivan: "minivan", jeep: "4x4 SUV (4 kişiye kadar)", sprinter: "Sprinter minibüs" },
  ar: { head: "السعر لاتجاه واحد، للسيارة:", ask: "أي سيارة تفضلون؟", askPeople: "كم عددكم، وأي سيارة تفضلون؟", sedan: "سيدان (حتى 3 أشخاص)", minivan: "ميني فان", jeep: "دفع رباعي 4x4 (حتى 4 أشخاص)", sprinter: "حافلة صغيرة Sprinter" },
  he: { head: "מחיר לכיוון אחד, לרכב:", ask: "איזה רכב תעדיפו?", askPeople: "כמה אנשים אתם, ואיזה רכב תעדיפו?", sedan: "סדאן (עד 3 אנשים)", minivan: "מיניוואן", jeep: "רכב שטח 4x4 (עד 4 אנשים)", sprinter: "מיניבוס Sprinter" },
};
// A private tour is there and back: no "one way" in its heading.
const TOUR_HEAD: Record<string, string> = {
  ka: "ფასი მანქანაზე:", en: "Price per car:", ru: "Цена за машину:", uk: "Ціна за авто:", tr: "Araç başı fiyat:", ar: "السعر للسيارة:", he: "מחיר לרכב:",
};

// The prices of the cars, each on its own line, in fixed words.
export function optionsText(language: string, options: VehicleOption[], { route = "", people = 0, tour = false } = {}): string {
  const code = OPTION_WORDS[language] ? language : "en";
  const w = OPTION_WORDS[code];
  return [
    ...(route ? [route] : []),
    tour ? TOUR_HEAD[code] : w.head,
    ...options.map((o) => `• ${w[o.vehicle]}: ${o.price} ₾`),
    people ? w.ask : w.askPeople,
  ].join("\n");
}

// "how much", "what does it cost" in the customers' languages; not "how much
// time" or "how much luggage".
const PRICE_QUESTION =
  /\b(price|prices|cost|costs|fare|rate|rates|quote)\b|how much(?!\s+(time|luggage|baggage|longer))|ფას|ღირ(ს|ება|დება)|\bfasi\b|\bgirs\b|цен[аыуе]|стоит|стоимост|сколько\s+(будет|с нас|за|до|из|от)|\bskolko stoit\b|цін[аиу]|коштує|fiyat|ne kadar(?!\s+(sür|zaman))|kaç\s+(para|lira|tl)|ücret|سعر|اسعار|أسعار|بكم|تكلفة|מחיר|כמה עולה/iu;
export const asksForPrice = (text: string) => PRICE_QUESTION.test(String(text || ""));

// The customer's message with the price filled in.
export function offerMessage(text: string, price: number): string {
  const amount = `${price} ₾`;
  const own = text.replace(PRICE_FORMS, PRICE_PLACEHOLDER);
  return own.includes(PRICE_PLACEHOLDER) ? own.split(PRICE_PLACEHOLDER).join(amount) : `${own} ${amount}`;
}

// A price the manager wrote: "250", "250 ლარი", "₾ 1 200". null if none.
export function priceFrom(text: string): number | null {
  const amounts = extractAmounts(text);
  if (amounts.length === 1) return amounts[0];
  const bare = String(text || "").replace(/\s/g, "").match(/^\d{2,6}(?:[.,]\d{1,2})?$/);
  return bare ? Number(bare[0].replace(",", ".")) : null;
}
