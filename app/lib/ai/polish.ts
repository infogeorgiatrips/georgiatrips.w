import { fixBrand } from "./company.ts";

// Last touches on a reply before it reaches a customer, in code (no AI call):
//   - the company name always as "Georgia Trips" (company.ts);
//   - at most one emoji;
//   - no markdown (chat apps show the asterisks and brackets);
//   - tidy spaces and punctuation.
// And one check it cannot fix by itself: a reply in Georgian (or Russian,
// Arabic) with words in another script mixed in; the caller may ask the
// model once more.

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;
const FLAG = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;

// Mistakes the models keep making in Georgian, and what is meant.
const GEORGIAN: [RegExp, string][] = [
  [/გამარჯობათ(?!\p{L})/gu, "გამარჯობა"],
  [/რა რაოდენობის (?:მგზავრ|ადამიან|სტუმარ|სტუმრ)\S* (?:იქნებით|იქნება|ხართ|არის)(?!\p{L})/gu, "რამდენი ადამიანი იქნებით"],
  [/რამდენი მგზავრი იქნება(?!\p{L})/gu, "რამდენი ადამიანი იქნებით"],
  [/რომელ(?:ი|ს)? (?:ავტომობილ|მანქან|ავტომანქან)\S*(?: ტიპ\S*)? (გირჩევნიათ|გსურთ|გნებავთ)/gu, "რომელი მანქანა $1"],
  [/რა ტიპის (?:ავტომობილ|მანქან|ავტომანქან)\S* (გირჩევნიათ|გსურთ|გნებავთ)/gu, "რომელი მანქანა $1"],
  [/(?<!\p{L})გთხოვთ (?=მოგვწერ|მომწერ|გვითხრ|მიუთით|დაგვიდასტურ|დააზუსტ|შეგვატყობინ)/gu, "გთხოვთ, "],
];
// The familiar form ("გინდა", "შეგიძლია", "მომწერე") and wrong cases: worth a second draft.
const GEORGIAN_WRONG = /(?<!\p{L})(?:გინდა|გსურს|შეგიძლია|გნებავს|მომწერე|მოგვწერე|მითხარი|გვითხარი|გირჩევნია|გაინტერესებს|იქნები|გჭირდება)(?!\p{L})|\p{L}+(?:ს|მა) გირჩევნიათ|(?<!\p{L})(?:რა რაოდენობის|გთხოვ)(?!\p{L})/u;
export const badGeorgian = (text: string) => GEORGIAN_WRONG.test(polish(text));

export function polish(text: string): string {
  let out = String(text || "");
  // Markdown: [label](url) → label url; **bold**, __bold__, # headings.
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, label: string, url: string) =>
    url.includes(label.replace(/^https?:\/\//, "")) ? url : `${label} (${url})`
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1");
  out = out.replace(/^#{1,6}\s+/gm, "");
  out = fixBrand(out);
  for (const [wrong, right] of GEORGIAN) out = out.replace(wrong, right);
  // Keep the first emoji (or flag) only.
  let seen = 0;
  out = out.replace(new RegExp(`${FLAG.source}|${EMOJI.source}`, "gu"), (m) => (seen++ === 0 ? m : ""));
  out = out
    .replace(/[ \t]+([,.!?;:])/g, "$1")
    .replace(/([,;:])(?=[^\s\d/])/g, "$1 ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return out;
}

const SCRIPTS: Record<string, RegExp> = {
  georgian: /[\u10A0-\u10FF\u1C90-\u1CBF]/u,
  cyrillic: /[\u0400-\u04FF]/u,
  arabic: /[\u0600-\u06FF]/u,
};

// The script a reply is mainly written in, and whether words of another
// non-Latin script are mixed in ("გმადლობთ, спасибо"). Latin words (place
// names, "WhatsApp", links) are allowed in any reply.
export function mixedScript(text: string): boolean {
  const words = String(text || "").match(/[\p{L}]+/gu) || [];
  const counts: Record<string, number> = { georgian: 0, cyrillic: 0, arabic: 0 };
  for (const w of words) {
    for (const [name, re] of Object.entries(SCRIPTS)) if (re.test(w)) counts[name]++;
  }
  const used = Object.values(counts).filter((n) => n > 0);
  return used.length > 1;
}
