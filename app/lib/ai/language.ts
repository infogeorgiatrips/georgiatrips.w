// Language detection in code, no AI call.
//
// The model names the language of its reply, but a model can slip (an
// Arabic question answered in English, Georgian in Latin letters answered in
// English). The script of the customer's message settles most cases for
// certain; for Latin text a few common words of transliterated Georgian and
// Russian, and Turkish letters, settle the rest. Used to:
//   - tell the model the detected language (prompt.ts),
//   - check that the reply is written in that script, and ask once more if
//     not (orchestrator.ts),
//   - pick the language of fixed texts (quick replies, "unavailable"),
//   - mark right-to-left replies for the chat UI.

export interface Detected {
  // ISO 639-1, or "" when the text does not tell.
  code: string;
  // True when the script alone decides (Georgian, Arabic, Cyrillic, Hebrew)
  // or a clear marker was found.
  confident: boolean;
}

const RE = {
  georgian: /[\u10A0-\u10FF\u1C90-\u1CBF]/gu,
  arabic: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/gu,
  persian: /[پچژگک]/u,
  hebrew: /[\u0590-\u05FF]/gu,
  cyrillic: /[\u0400-\u04FF]/gu,
  ukrainian: /[іїєґІЇЄҐ]/u,
  latin: /[A-Za-z\u00C0-\u024F]/gu,
  turkishLetters: /[ğĞşŞıİ]/u,
};

// Whole words only (checked against the lower-cased text).
const GEORGIAN_LATIN = /\b(gamarjoba|gamarjobat|gaumarjos|madloba|gmadlobt|ra\s+g?h?irs|ramdeni|rogor|minda|gvinda|sad\s+aris|kargi|kargad|dzalian|xval|khval|zeg|dghes|dges|batumidan|tbilisshi|tbilisidan|manqana|mankana|turi|transferi)\b/u;
const RUSSIAN_LATIN = /\b(privet|zdravstvu\w*|skolko|stoit|spasibo|pozhalu\w*|hochu|khochu|nuzhno|mozhno|zavtra|segodnya|ekskursi\w*|mashin\w*|dobryy|dobriy|dobry)\b/u;
const TURKISH_WORDS = /\b(merhaba|selam|fiyat|fiyatı|kaç|kac|nasıl|nasil|için|icin|yarın|yarin|bugün|bugun|teşekkür\w*|tesekkur\w*|lütfen|lutfen|kişi|kisi|otel|havalimanı|havalimani)\b/u;
const ENGLISH_WORDS = /\b(the|how|much|price|cost|tour|tours|transfer|want|need|hello|hi|please|tomorrow|people|airport|from|book|we|are|you|what|which|have|can|would|like|trip|day|days|interested|persons|thanks|thank)\b/u;

const count = (text: string, re: RegExp) => (text.match(re) || []).length;

// Letters only, without links, e-mails and @handles (which are Latin in any language).
function letters(text: string): string {
  return String(text || "").replace(/https?:\/\/\S+|\S+@\S+|@\w+|www\.\S+/g, " ");
}

export function detectLanguage(text: string): Detected {
  const t = letters(text);
  const counts = {
    ka: count(t, RE.georgian),
    ar: count(t, RE.arabic),
    he: count(t, RE.hebrew),
    ru: count(t, RE.cyrillic),
    latin: count(t, RE.latin),
  };
  const nonLatin = Object.entries(counts)
    .filter(([k]) => k !== "latin")
    .sort((a, b) => b[1] - a[1]);
  const [top, n] = nonLatin[0];
  // A non-Latin script that is most of the letters decides.
  if (n > 0 && n >= counts.latin * 0.5) {
    if (top === "ar") return { code: RE.persian.test(t) && !/[ةى]/u.test(t) ? "fa" : "ar", confident: true };
    if (top === "ru") return { code: RE.ukrainian.test(t) ? "uk" : "ru", confident: true };
    return { code: top, confident: true };
  }
  const lower = t.toLowerCase();
  if (RE.turkishLetters.test(t)) return { code: "tr", confident: true };
  if (GEORGIAN_LATIN.test(lower)) return { code: "ka", confident: true };
  if (RUSSIAN_LATIN.test(lower)) return { code: "ru", confident: true };
  if (TURKISH_WORDS.test(lower)) return { code: "tr", confident: true };
  if (counts.latin > 0 && ENGLISH_WORDS.test(lower)) return { code: "en", confident: false };
  return { code: "", confident: false };
}

const RTL = new Set(["ar", "he", "fa", "ur"]);
export const isRtl = (code: string) => RTL.has(String(code || "").slice(0, 2));
export const dirFor = (code: string): "rtl" | "ltr" => (isRtl(code) ? "rtl" : "ltr");

// Which script a language is written in.
const SCRIPT_OF: Record<string, keyof typeof RE> = { ka: "georgian", ar: "arabic", fa: "arabic", ur: "arabic", he: "hebrew", ru: "cyrillic", uk: "cyrillic", bg: "cyrillic" };

// Does the reply use the script of the customer's language? Latin words
// (place names, "Georgia Trips", "WhatsApp", links) are fine in any reply,
// so only the share of letters is checked.
export function replyMatchesLanguage(reply: string, code: string): boolean {
  const t = letters(reply);
  const latin = count(t, RE.latin);
  const script = SCRIPT_OF[code];
  if (script) {
    const own = count(t, RE[script]);
    return own > 0 && own >= latin * 0.6;
  }
  // A Latin-script language (en, tr, de...): the reply must be mostly Latin.
  const other = count(t, RE.georgian) + count(t, RE.arabic) + count(t, RE.hebrew) + count(t, RE.cyrillic);
  return other <= latin * 0.2;
}

// English names of the languages detectLanguage returns, for the prompt.
const NAMES: Record<string, string> = { ka: "Georgian", en: "English", ru: "Russian", uk: "Ukrainian", tr: "Turkish", ar: "Arabic", fa: "Persian", he: "Hebrew" };
export const languageName = (code: string) => NAMES[code] || "";

// The language of a chat: the customer's latest message, or when that one
// does not tell (a short "We are 3 persons"), their few messages before it.
export function chatLanguage(customerMessages: string[]): string {
  const recent = customerMessages.filter(Boolean).slice(-4);
  const latest = detectLanguage(recent.at(-1) || "");
  if (latest.code && latest.confident) return latest.code;
  const all = detectLanguage(recent.join("\n"));
  return all.code || latest.code;
}
