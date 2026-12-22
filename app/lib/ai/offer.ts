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
