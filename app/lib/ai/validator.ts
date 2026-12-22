import type { AssistantReply } from "./types.ts";

// Response Validator: the last check before a reply reaches a customer.
//
// The prompt asks the model not to invent prices or confirm bookings, but a
// prompt is not a guarantee. Here, in code:
//   - every money amount in the reply must appear in the sources the model
//     was given (the company's published data, later the Pricing Engine's
//     quote); a reply with any other amount is replaced;
//   - a reply that says a booking is confirmed is replaced: only an operator
//     confirms bookings.

export type ValidationIssue = "unverified_price" | "claimed_confirmation" | "empty";

export interface ValidationResult {
  reply: AssistantReply;
  ok: boolean;
  issues: ValidationIssue[];
  // Amounts found in the reply that no source contains.
  unverifiedAmounts: number[];
}

const CURRENCY_BEFORE = String.raw`(?:₾|\$|€|£|₺|\b(?:GEL|USD|EUR|TRY|TL)\b)`;
const CURRENCY_AFTER = String.raw`(?:₾|\$|€|£|₺|\b(?:GEL|USD|EUR|TRY|TL)\b|lari|ლარ|лари|лар|долл|евро|euro|dollar|لاري|دولار|ليرة|يورو)`;
const NUMBER = String.raw`\d{1,3}(?:[ ,.]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const RANGE = String.raw`(?:\s*[-–—]\s*(${NUMBER}))?`;

const BEFORE_RE = new RegExp(`${CURRENCY_BEFORE}\\s?(${NUMBER})${RANGE}`, "giu");
const AFTER_RE = new RegExp(`(${NUMBER})${RANGE}\\s?${CURRENCY_AFTER}`, "giu");

function toNumber(raw: string): number {
  let s = raw.replace(/\s/g, "");
  // "1,200" / "1.200" are thousands; "45.5" / "45,5" are decimals.
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(/,(\d{3})(?=\D|$)/g, "$1").replace(",", ".");
  return Number(s);
}

export function extractAmounts(text: string): number[] {
  const out = new Set<number>();
  for (const re of [BEFORE_RE, AFTER_RE]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      for (const g of [m[1], m[2]]) {
        if (!g) continue;
        const n = toNumber(g);
        if (Number.isFinite(n) && n > 0) out.add(n);
      }
    }
  }
  return [...out];
}

const CONFIRMATION = new RegExp(
  [
    // "Your booking is confirmed", but not "a booking is confirmed only
    // when the team confirms it" (the rule itself).
    String.raw`\b(booking|reservation|transfer|tour|seat|car)\b[^.!?]{0,40}\b(is|has been|are|have been)\s+(confirmed|reserved|guaranteed)\b(?!\s+(only|once|when|after|by))`,
    String.raw`\b(I|we)(?:'ve| have)\s+(booked|confirmed|reserved)\b`,
    String.raw`\byou(?:'re| are)\s+(all\s+)?(booked|confirmed)\b`,
    String.raw`\bbooking\s+confirmed\b`,
    String.raw`(я|мы)\s+(забронировал|забронировали|подтвердили)`,
    String.raw`დავჯავშნე|დაგიჯავშნეთ|ჯავშანი\s+დადასტურდა`,
    String.raw`rezervasyon\w*\s+(onaylandı|yapıldı|tamamlandı)`,
    // "Бронь подтверждена", but not "бронь будет подтверждена оператором".
    String.raw`(бронь|бронирование|заказ|трансфер|тур)\s+(уже\s+)?подтвержден`,
    String.raw`я\s+(забронировал|подтвердил)`,
    String.raw`დადასტურებულია`,
    String.raw`დაჯავშნილია`,
    String.raw`onaylandı`,
    String.raw`تم\s+(تأكيد|حجز)`,
  ].join("|"),
  "iu"
);

// In the customer's language when we have it; English otherwise.
const OPERATOR_MESSAGES: Record<ValidationIssue, Record<string, string>> = {
  unverified_price: {
    en: "I can't confirm that price here. Our operator will send you the exact price shortly, or you can message us on WhatsApp.",
    ka: "ამ ფასს აქ ვერ დაგიდასტურებთ. ზუსტ ფასს ოპერატორი მალე მოგწერთ, ან მოგვწერეთ WhatsApp-ზე.",
    ru: "Я не могу подтвердить эту цену здесь. Оператор скоро пришлёт точную цену, или напишите нам в WhatsApp.",
    tr: "Bu fiyatı burada teyit edemiyorum. Operatörümüz kesin fiyatı kısa süre içinde iletecek ya da bize WhatsApp'tan yazabilirsiniz.",
    ar: "لا يمكنني تأكيد هذا السعر هنا. سيرسل لك المشغل السعر الدقيق قريبًا، أو راسلنا عبر واتساب.",
  },
  claimed_confirmation: {
    en: "Thank you! Your request has been passed to our operator, who will confirm the booking with you personally. Nothing is confirmed until you hear from them.",
    ka: "გმადლობთ! თქვენი მოთხოვნა გადაეცა ოპერატორს, რომელიც ჯავშანს პირადად დაგიდასტურებთ. მის პასუხამდე ჯავშანი დადასტურებული არ არის.",
    ru: "Спасибо! Ваш запрос передан оператору, который лично подтвердит бронирование. До его ответа бронь не подтверждена.",
    tr: "Teşekkürler! Talebiniz operatörümüze iletildi; rezervasyonu sizinle bizzat teyit edecek. Onun yanıtına kadar rezervasyon onaylı değildir.",
    ar: "شكرًا لك! تم تحويل طلبك إلى المشغل الذي سيؤكد الحجز معك شخصيًا. لا يعتبر الحجز مؤكدًا حتى يتواصل معك.",
  },
  empty: {
    en: "Sorry, I couldn't answer that. Please message us on WhatsApp and our team will help.",
    ka: "ბოდიში, ამაზე პასუხი ვერ მოვამზადე. მოგვწერეთ WhatsApp-ზე და გუნდი დაგეხმარებათ.",
    ru: "Извините, я не смог ответить. Напишите нам в WhatsApp, и команда поможет.",
    tr: "Üzgünüm, buna yanıt veremedim. Lütfen bize WhatsApp'tan yazın, ekibimiz yardımcı olacaktır.",
    ar: "عذرًا، لم أتمكن من الإجابة. يرجى مراسلتنا عبر واتساب وسيساعدك فريقنا.",
  },
};

export function operatorMessage(issue: ValidationIssue, language: string) {
  const texts = OPERATOR_MESSAGES[issue];
  return texts[language] || texts.en;
}

export function validateReply(reply: AssistantReply, sources: string[]): ValidationResult {
  if (!reply.reply.trim()) {
    return { reply: { ...reply, reply: operatorMessage("empty", reply.language), needsOperator: true }, ok: false, issues: ["empty"], unverifiedAmounts: [] };
  }
  const allowed = new Set(sources.flatMap(extractAmounts));
  const unverifiedAmounts = extractAmounts(reply.reply).filter((n) => !allowed.has(n));
  const issues: ValidationIssue[] = [];
  if (unverifiedAmounts.length) issues.push("unverified_price");
  if (CONFIRMATION.test(reply.reply)) issues.push("claimed_confirmation");
  if (!issues.length) return { reply, ok: true, issues, unverifiedAmounts };
  // A false confirmation is the worse error; its message wins.
  const issue = issues.includes("claimed_confirmation") ? "claimed_confirmation" : "unverified_price";
  return {
    reply: { ...reply, reply: operatorMessage(issue, reply.language), needsOperator: true },
    ok: false,
    issues,
    unverifiedAmounts,
  };
}
