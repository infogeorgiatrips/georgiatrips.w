import type { AssistantReply, ChatTurn } from "./types.ts";

// Replies that need no AI call, to save the free-tier quotas of the
// models for the questions that need them:
//
//   1. quickReply: a message that is only a greeting, a "thank you" or a
//      goodbye gets a fixed reply in its language;
//   2. ReplyCache: the first question of a conversation ("how much is
//      Batumi – Tbilisi?") is often asked word for word by many visitors.
//      Its checked reply is kept for a while and reused. The key includes a
//      hash of the company data the model was given, so a change of prices
//      or tours never serves an old answer.
//
// Follow-up messages are never cached: their meaning depends on the
// conversation before them.

type Kind = "greeting" | "thanks" | "bye";

const PATTERNS: { kind: Kind; lang: string; re: RegExp }[] = [
  { kind: "greeting", lang: "ka", re: /^(გამარჯობა(თ)?|სალამი|გაგიმარჯოთ|დილა მშვიდობისა|საღამო მშვიდობისა|gamarjoba(t)?|salami)$/u },
  { kind: "greeting", lang: "ru", re: /^(привет(ствую)?|здравствуй(те)?|добрый (день|вечер)|доброе утро|privet|zdravstvuite)$/u },
  { kind: "greeting", lang: "tr", re: /^(merhaba(lar)?|selam(lar)?|günaydın|iyi günler|iyi akşamlar)$/u },
  { kind: "greeting", lang: "ar", re: /^(مرحبا|مرحباً|السلام عليكم|سلام|أهلا|اهلا|أهلاً|صباح الخير|مساء الخير)$/u },
  { kind: "greeting", lang: "en", re: /^(hi|hello|hey|hi there|hello there|good (morning|afternoon|evening))$/u },
  { kind: "thanks", lang: "ka", re: /^(მადლობა|დიდი მადლობა|გმადლობთ|მადლობ|madloba|gmadlobt)$/u },
  { kind: "thanks", lang: "ru", re: /^(спасибо|спасибо большое|благодарю|spasibo)$/u },
  { kind: "thanks", lang: "tr", re: /^(teşekkürler|teşekkür ederim|sağ ol|sağol|çok teşekkürler)$/u },
  { kind: "thanks", lang: "ar", re: /^(شكرا|شكراً|شكرا جزيلا|شكراً جزيلاً|مشكور)$/u },
  { kind: "thanks", lang: "en", re: /^(thanks|thank you|thank you very much|thanks a lot|thx|ty)$/u },
  { kind: "bye", lang: "ka", re: /^(ნახვამდის|კარგად|კარგად იყავით|nakhvamdis|kargad)$/u },
  { kind: "bye", lang: "ru", re: /^(пока|до свидания|всего доброго)$/u },
  { kind: "bye", lang: "tr", re: /^(hoşça kal|görüşürüz|güle güle)$/u },
  { kind: "bye", lang: "ar", re: /^(مع السلامة|وداعا|وداعاً)$/u },
  { kind: "bye", lang: "en", re: /^(bye|goodbye|bye bye|see you)$/u },
];

const TEXT: Record<Kind, Record<string, string>> = {
  greeting: {
    ka: "გამარჯობა! რით შემიძლია დაგეხმაროთ: ტურები, ტრანსფერები თუ მოგზაურობის დაგეგმვა საქართველოში?",
    en: "Hello! How can I help you: tours, transfers or planning a trip in Georgia?",
    ru: "Здравствуйте! Чем могу помочь: туры, трансферы или планирование поездки по Грузии?",
    tr: "Merhaba! Size nasıl yardımcı olabilirim: turlar, transferler veya Gürcistan gezi planı?",
    ar: "مرحبًا! كيف يمكنني مساعدتك: الجولات أو التنقلات أو تخطيط رحلة في جورجيا؟",
  },
  thanks: {
    ka: "არაფრის! თუ კიდევ რამე გაინტერესებთ, მომწერეთ.",
    en: "You're welcome! Write any time if you have more questions.",
    ru: "Пожалуйста! Если появятся вопросы, пишите.",
    tr: "Rica ederim! Başka sorunuz olursa yazabilirsiniz.",
    ar: "على الرحب والسعة! إذا كان لديك أي سؤال آخر فاكتب لنا.",
  },
  bye: {
    ka: "ნახვამდის! სასიამოვნო მოგზაურობას გისურვებთ.",
    en: "Goodbye! Have a wonderful trip.",
    ru: "До свидания! Приятного путешествия.",
    tr: "Hoşça kalın! İyi yolculuklar.",
    ar: "مع السلامة! نتمنى لك رحلة ممتعة.",
  },
};

// Lowercase, without punctuation, emoji and repeated spaces.
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[\p{P}\p{S}\p{Emoji_Presentation}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function quickReply(message: string): AssistantReply | null {
  const text = normalize(message);
  if (!text || text.length > 40) return null;
  for (const p of PATTERNS) {
    if (p.re.test(text)) {
      return { language: p.lang, reply: TEXT[p.kind][p.lang], intent: p.kind === "greeting" ? "greeting" : "other", needsOperator: false };
    }
  }
  return null;
}

// FNV-1a, enough to tell two versions of the company data apart.
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// Only the first question of a conversation, and not a very long one.
export function cacheable(turns: ChatTurn[]): boolean {
  const users = turns.filter((t) => t.role === "user");
  return users.length === 1 && turns.length === 1 && normalize(users[0].text).length <= 200;
}

export class ReplyCache {
  private items = new Map<string, { reply: AssistantReply; expires: number }>();
  private max: number;
  private ttlMs: number;
  constructor(max = 300, ttlMs = 6 * 60 * 60 * 1000) {
    this.max = max;
    this.ttlMs = ttlMs;
  }

  key(message: string, knowledge: string, locale = ""): string {
    return `${locale}|${hash(knowledge)}|${normalize(message)}`;
  }

  get(key: string, now = Date.now()): AssistantReply | null {
    const item = this.items.get(key);
    if (!item) return null;
    if (item.expires <= now) {
      this.items.delete(key);
      return null;
    }
    // Most recently used goes last, so the oldest is dropped first.
    this.items.delete(key);
    this.items.set(key, item);
    return item.reply;
  }

  set(key: string, reply: AssistantReply, now = Date.now()) {
    this.items.delete(key);
    this.items.set(key, { reply, expires: now + this.ttlMs });
    while (this.items.size > this.max) this.items.delete(this.items.keys().next().value as string);
  }

  clear() {
    this.items.clear();
  }
}

// ── Fixed texts for the inbox (WhatsApp, Messenger, Instagram) ───────

// The first greeting of a chat introduces the assistant.
const INTRO: Record<string, string> = {
  ka: "გამარჯობა! მე ვარ გიდო, Georgia Trips-ის ვირტუალური ასისტენტი. რით შემიძლია დაგეხმაროთ?",
  en: "Hello! I am Guido, the Georgia Trips virtual assistant. How can I help you?",
  ru: "Здравствуйте! Я Гидо, виртуальный ассистент Georgia Trips. Чем могу помочь?",
  tr: "Merhaba! Ben Guido, Georgia Trips'in sanal asistanıyım. Size nasıl yardımcı olabilirim?",
  ar: "مرحبًا! أنا غيدو، المساعد الافتراضي لشركة Georgia Trips. كيف يمكنني مساعدتك؟",
};

export function greetingWithIntro(reply: AssistantReply): AssistantReply {
  return reply.intent === "greeting" && INTRO[reply.language] ? { ...reply, reply: INTRO[reply.language] } : reply;
}

// A ready request went to the manager: what the customer is told.
const RECEIVED: Record<string, [string, string]> = {
  // [with a price the manager is checking, without one]. No number of
  // minutes: the manager may take longer.
  ka: [
    "გმადლობთ! თქვენი მოთხოვნა მივიღეთ. ფასს ვამოწმებთ და მალე მოგწერთ.",
    "გმადლობთ! თქვენი მოთხოვნა მივიღეთ და მენეჯერი უკვე ამზადებს შეთავაზებას. მალე მოგწერთ.",
  ],
  en: [
    "Thank you! We have received your request. We are checking the price and will write to you soon.",
    "Thank you! We have received your request, and our manager is already preparing an offer. We will write to you soon.",
  ],
  ru: [
    "Спасибо! Мы получили Ваш запрос. Уточняем цену и скоро Вам напишем.",
    "Спасибо! Мы получили Ваш запрос, менеджер уже готовит предложение. Скоро Вам напишем.",
  ],
  tr: [
    "Teşekkürler! Talebinizi aldık. Fiyatı kontrol ediyoruz, kısa süre içinde size yazacağız.",
    "Teşekkürler! Talebinizi aldık, yöneticimiz teklifinizi hazırlıyor. Kısa süre içinde size yazacağız.",
  ],
  ar: [
    "شكرًا لكم! استلمنا طلبكم، ونتحقق من السعر وسنكتب لكم قريبًا.",
    "شكرًا لكم! استلمنا طلبكم، ويقوم مديرنا الآن بإعداد العرض. سنكتب لكم قريبًا.",
  ],
};

// The same when the customer already knows the price.
const RECEIVED_PRICED: Record<string, string> = {
  ka: "გმადლობთ! თქვენი მოთხოვნა მივიღეთ, ფასია {PRICE}. დადასტურებას მალე მოგწერთ.",
  en: "Thank you! We have received your request, the price is {PRICE}. We will write to you soon to confirm it.",
  ru: "Спасибо! Мы получили Ваш запрос, цена — {PRICE}. Скоро напишем Вам подтверждение.",
  tr: "Teşekkürler! Talebinizi aldık, fiyat {PRICE}. Onay için kısa süre içinde size yazacağız.",
  ar: "شكرًا لكم! استلمنا طلبكم، والسعر هو {PRICE}. سنكتب لكم قريبًا للتأكيد.",
};

// The transfer is as good as agreed: the owner wants the customer to read that
// the details went to the manager and that a photo of the car is on its way.
// [the details, the price, the photo]
const PASSED_ON: Record<string, [string, string, string]> = {
  ka: ["გმადლობთ! თქვენი მონაცემები მენეჯერს გადავეცი", ", ფასია {PRICE}", " ავტომობილის ფოტოსაც მალე გამოგიგზავნით 🚗"],
  en: ["Thank you! I have passed your details to our manager", ", the price is {PRICE}", " We will also send you a photo of the car soon 🚗"],
  ru: ["Спасибо! Я передал Ваши данные менеджеру", ", цена — {PRICE}", " Фото автомобиля тоже скоро пришлём 🚗"],
  uk: ["Дякую! Я передав Ваші дані менеджеру", ", ціна — {PRICE}", " Фото автомобіля теж незабаром надішлемо 🚗"],
  tr: ["Teşekkürler! Bilgilerinizi yöneticimize ilettim", ", fiyat {PRICE}", " Aracın fotoğrafını da yakında göndereceğiz 🚗"],
  ar: ["شكرًا لكم! نقلت بياناتكم إلى مديرنا", "، والسعر هو {PRICE}", " وسنرسل لكم صورة السيارة قريبًا 🚗"],
  he: ["תודה! העברתי את הפרטים שלכם למנהל שלנו", ", המחיר הוא {PRICE}", " גם תמונה של הרכב נשלח לכם בקרוב 🚗"],
};
const passedOn = (code: string, priced: boolean, photo: boolean) => {
  const [details, price, picture] = PASSED_ON[code] || PASSED_ON.en;
  return `${details}${priced ? price : ""}.${photo ? picture : ""}`;
};
export const passedOnText = (language: string, { price = 0, photo = false } = {}): string =>
  passedOn(PASSED_ON[language] ? language : languageCode(language), price > 0, photo).replace("{PRICE}", `${price} ₾`);

// "Too expensive": no promise of a discount.
const TOO_DEAR: Record<string, string> = {
  ka: "გასაგებია. ვნახავთ, შეგვიძლია თუ არა უკეთესი ფასის შემოთავაზება, და მალე მოგწერთ.",
  en: "I understand. We will see whether we can offer a better price and write to you soon.",
  ru: "Понимаю. Мы посмотрим, можем ли предложить лучшую цену, и скоро Вам напишем.",
  uk: "Розумію. Ми подивимося, чи можемо запропонувати кращу ціну, і незабаром Вам напишемо.",
  tr: "Anlıyorum. Daha uygun bir fiyat sunup sunamayacağımıza bakıp kısa süre içinde size yazacağız.",
  ar: "أتفهم ذلك. سنرى إن كان بإمكاننا تقديم سعر أفضل وسنكتب لكم قريبًا.",
  he: "מובן. נבדוק אם נוכל להציע מחיר טוב יותר ונכתוב לכם בקרוב.",
};
export const tooDearText = (language: string): string => TOO_DEAR[language] || TOO_DEAR[languageCode(language)] || TOO_DEAR.en;

// The customer's plain answer to a price, for when the model misses it: a
// short "yes, please" or "too expensive"; "" for anything else.
const DEAR = /ძვირ|(?<!\p{L})(?:too (?:much(?!\s+(?:luggage|baggage|people|snow|time|traffic))|expensive|high|pricey)|(?:very )?expensive|costly)(?!\p{L})|дорого|дорогов|pahal|çok fazla|غالي|غالية|יקר/iu;
const NOT_DEAR = /не\s*дорог|not (?:too |so |that |very )*(?:expensive|costly)|არ(?:ც)?\s+(?:არის\s+)?ძვირ|pahalı değil|ليس غالي|לא יקר/iu;
const AGREED =
  /^[\s\p{P}\p{S}]*(?:(?:👍\p{M}*|👌|✅|კი|კიი+|mawyobs|gvawyobs|დიახ|ჰო|ხო|კარგი|თანახმა(?: ვარ(?:თ)?)?|მაწყობს|გვაწყობს|მომწონს|ki|diax|kargi|tanaxma var|yes|yep|yeah|ok|okay|okey|fine|good|great|perfect|deal|sure|agreed?|i agree|we agree|that works|that suits (?:me|us)|suits (?:me|us)|sounds good|let'?s do it|book it|go ahead|да|хорошо|согласен|согласна|согласны|подходит|устраивает|договорились|отлично|ок|окей|так|підходить|влаштовує|добре|згоден|згодна|evet|tamam|olur|uygun|kabul|نعم|موافق|حسنا|حسنًا|تمام|מתאים|כן|בסדר|please|thanks|thank you|გმადლობთ|მადლობა|спасибо|пожалуйста|teşekkürler|شكرا|תודה|გთხოვთ|მინდა|გვინდა|very|დიდი|большое|it|that|is|works|for|me|us)[\s\p{P}\p{S}]*)+$/iu;
const YES_WORD = /👍|👌|✅|wyobs|підход|влашт|კი|დიახ|ჰო|ხო|კარგი|თანახმა|წყობს|მომწონს|yes|yep|yeah|ok|fine|good|great|perfect|deal|sure|agree|works|suits|book|go ahead|(?<!\p{L})(?:да|так|ki|diax|kargi|tanaxma)(?!\p{L})|хорош|соглас|подход|устраив|договор|отличн|окей|добре|згод|evet|tamam|olur|uygun|kabul|نعم|موافق|حسن|تمام|מתאים|כן|בסדר/iu;
export function answerToPrice(text: string): "yes" | "dear" | "" {
  const t = String(text || "").trim();
  if (/[?？؟]/.test(t)) return "";
  if (DEAR.test(t)) return NOT_DEAR.test(t) ? "" : "dear";
  return AGREED.test(t) && YES_WORD.test(t) ? "yes" : "";
}

// Messenger and Instagram: the team can only call or write back with a number.
const PHONE_ASK: Record<string, string> = {
  ka: "გთხოვთ, მოგვწეროთ თქვენი WhatsApp-ის ნომერიც, რომ დაგიკავშირდეთ.",
  en: "Please also send us your WhatsApp number, so our team can reach you.",
  ru: "Напишите, пожалуйста, и Ваш номер WhatsApp, чтобы мы могли с Вами связаться.",
  uk: "Напишіть, будь ласка, і Ваш номер WhatsApp, щоб ми могли з Вами зв'язатися.",
  tr: "Size ulaşabilmemiz için lütfen WhatsApp numaranızı da yazın.",
  ar: "يرجى أيضًا إرسال رقم الواتساب الخاص بكم لنتمكن من التواصل معكم.",
  he: "אנא כתבו גם את מספר הוואטסאפ שלכם, כדי שנוכל ליצור אתכם קשר.",
};
export const phoneQuestion = (language: string): string => PHONE_ASK[language] || PHONE_ASK[languageCode(language)] || PHONE_ASK.en;
const PHONE = "whatsapp|واتساب|וואטסאפ|phone|ტელეფონ|телефон|telefon|هاتف|טלפון";
const NUMBER = "ნომ[ერ]|number|numara|номер|رقم|מספר";
const ASKS_PHONE = new RegExp(`(?:${PHONE})[^\\n]{0,20}(?:${NUMBER})|(?:${NUMBER})[^\\n]{0,20}(?:${PHONE})`, "iu");
export const asksForPhone = (text: string) => ASKS_PHONE.test(String(text || ""));
export const hasPhone = (text: string) => (String(text || "").match(/\+?\d[\d\s()-]{6,}\d/g) || []).some((n) => n.replace(/\D/g, "").length >= 9);

// The first message of a chat says who writes, also when its text is ours.
const HELLO_ME: Record<string, string> = {
  ka: "გამარჯობა! მე ვარ გიდო, Georgia Trips-ის ვირტუალური ასისტენტი.",
  en: "Hello! I am Guido, the Georgia Trips virtual assistant.",
  ru: "Здравствуйте! Я Гидо, виртуальный ассистент Georgia Trips.",
  uk: "Вітаю! Я Гідо, віртуальний асистент Georgia Trips.",
  tr: "Merhaba! Ben Guido, Georgia Trips'in sanal asistanıyım.",
  ar: "مرحبًا! أنا غيدو، المساعد الافتراضي لشركة Georgia Trips.",
  he: "שלום! אני גידו, העוזר הווירטואלי של Georgia Trips.",
};
const SAYS_WHO = /virtual assistant|ვირტუალურ\S* ასისტენტ|виртуальн\S* (?:ассистент|помощник)|віртуальн\S* (?:асистент|помічник)|sanal asistan|المساعد الافتراضي|הווירטואלי|გიდო|Guido|Гидо|Гідо/iu;
const HELLO = /^(?:გამარჯობათ?|მოგესალმებით|hello(?: there)?|hi(?: there)?|dear customer|здравствуйте|добрый (?:день|вечер)|привет|вітаємо|вітаю|добрий день|merhabalar?|merhaba|مرحبًا|مرحبا|أهلًا|שלום)(?![\p{L}])(?:[^!.?\n]{0,25}!|[,.])?\s*/iu;
export function withIntro(text: string, language: string): string {
  const intro = HELLO_ME[language];
  const t = String(text || "").trim();
  if (!intro || SAYS_WHO.test(t)) return t;
  const rest = t.replace(HELLO, "");
  if (!rest) return intro;
  return `${intro}${rest.includes("\n") ? "\n\n" : " "}${/^[a-zа-яёіїєğüşöçı]/i.test(rest) ? rest[0].toUpperCase() : rest[0]}${rest.slice(1)}`;
}

export function requestReceivedText(language: string, withOffer: boolean, price = 0): string | null {
  const code = languageCode(language);
  if (price > 0) return RECEIVED_PRICED[code]?.replace("{PRICE}", `${price} ₾`) || null;
  const texts = RECEIVED[code];
  return texts ? texts[withOffer ? 0 : 1] : null;
}

// Phrases for the prompt when the customer writes in Georgian.
export const GEORGIAN_PHRASES =
  'Georgian must be correct. Ready sentences to use or follow: "რამდენი ადამიანი იქნებით?", "რომელ დღეს გსურთ?", "რომელი მანქანა გირჩევნიათ?", "სად აგიყვანოთ?", "რისი ნახვა გსურთ?", "რამდენდღიანი ტური გსურთ?", "დიახ, რა თქმა უნდა.", "ტურის ფასია 350 ₾ მანქანაზე.". "გირჩევნიათ" and "გსურთ" take the nominative ("რომელი მანქანა", never "მანქანის ტიპს"). Always the polite plural ("შეგიძლიათ", "გსურთ", "იქნებით"). "გამარჯობა", never "გამარჯობათ". No word-for-word translation from English or Russian.';

// The manager confirmed in a word or two ("დაადასტურე"): what the customer reads.
const CONFIRMED: Record<string, string> = {
  ka: "თქვენი ჯავშანი დადასტურებულია! გმადლობთ, რომ Georgia Trips აირჩიეთ.",
  en: "Your booking is confirmed! Thank you for choosing Georgia Trips.",
  ru: "Ваше бронирование подтверждено! Спасибо, что выбрали Georgia Trips.",
  tr: "Rezervasyonunuz onaylandı! Georgia Trips'i seçtiğiniz için teşekkürler.",
  ar: "تم تأكيد حجزكم! شكرًا لاختياركم Georgia Trips.",
};
export const confirmedText = (language: string) => CONFIRMED[languageCode(language)] || CONFIRMED.en;

// The inbox model names the language ("English", "ქართული"); the website one
// gives the ISO code. Either way: ka, en, ru, tr, ar, or "" for others.
export function languageCode(language: string): string {
  const l = String(language || "").trim().toLowerCase();
  if (/^(ka|geo|georgian|ქართ)/.test(l)) return "ka";
  if (/^(en|english)/.test(l)) return "en";
  if (/^(ru|russian|рус)/.test(l)) return "ru";
  if (/^(tr|turkish|türk)/.test(l)) return "tr";
  if (/^(ar|arabic|عرب)/.test(l)) return "ar";
  return "";
}

// When no model could answer (every quota spent) or a reply could not be
// written in the customer's language: one short, fixed message, so the
// customer is never left without an answer while the team takes over.
const HOLDING: Record<string, string> = {
  ka: "გმადლობთ შეტყობინებისთვის! ჩვენი გუნდი მალე გიპასუხებთ.",
  en: "Thank you for your message! Our team will reply to you shortly.",
  ru: "Спасибо за сообщение! Наша команда скоро Вам ответит.",
  uk: "Дякуємо за повідомлення! Наша команда незабаром Вам відповість.",
  tr: "Mesajınız için teşekkürler! Ekibimiz kısa süre içinde size yanıt verecek.",
  ar: "شكرًا لرسالتكم! سيرد عليكم فريقنا قريبًا.",
  he: "תודה על ההודעה! הצוות שלנו יענה לכם בקרוב.",
};

export function holdingText(language: string): string {
  return HOLDING[language] || HOLDING[languageCode(language)] || HOLDING.en;
}

export const isHoldingText = (text: string) => Object.values(HOLDING).includes(String(text || "").trim());

// A gentle follow-up when the customer has not answered our offer or
// question for a few minutes (inboxAi.js sendFollowUps): once, friendly,
// never pushing. [after a price or offer, after a question]
const FOLLOW_UP: Record<string, [string, string]> = {
  ka: [
    "ეს შეთავაზება თუ მოგწონთ? 😊 რამე კითხვა თუ გაქვთ, სიამოვნებით გიპასუხებთ.",
    "როცა მოგიხერხდებათ, მომწერეთ და მაშინვე დაგეხმარებით 😊",
  ],
  en: [
    "Does this option work for you? 😊 I'm happy to answer any questions.",
    "Whenever you're ready, just write to me and I'll help you right away 😊",
  ],
  ru: [
    "Подходит ли Вам этот вариант? 😊 С удовольствием отвечу на любые вопросы.",
    "Когда Вам будет удобно, просто напишите, и я сразу помогу 😊",
  ],
  uk: [
    "Чи підходить Вам цей варіант? 😊 Із задоволенням відповім на будь-які питання.",
    "Коли Вам буде зручно, просто напишіть, і я одразу допоможу 😊",
  ],
  tr: [
    "Bu seçenek size uygun mu? 😊 Sorularınız varsa memnuniyetle yanıtlarım.",
    "Hazır olduğunuzda bana yazmanız yeterli, hemen yardımcı olurum 😊",
  ],
  ar: [
    "هل يناسبكم هذا الخيار؟ 😊 يسعدني الإجابة عن أي سؤال.",
    "عندما يناسبكم، اكتبوا لي وسأساعدكم فورًا 😊",
  ],
  he: [
    "האם האפשרות הזו מתאימה לכם? 😊 אשמח לענות על כל שאלה.",
    "מתי שנוח לכם, פשוט כתבו לי ואעזור מיד 😊",
  ],
};

export function followUpText(language: string, afterOffer: boolean): string {
  const texts = FOLLOW_UP[language] || FOLLOW_UP[languageCode(language)] || FOLLOW_UP.en;
  return texts[afterOffer ? 0 : 1];
}

export const isFollowUpText = (text: string) => Object.values(FOLLOW_UP).some((t) => t.includes(String(text || "").trim()));

// The fixed "request received" texts: then we wait for the manager, not the customer.
export const isReceivedText = (text: string) => {
  // Without the introduction or the question for a phone number around it.
  const t = String(text || "").replace(/\d+(?:[.,]\d+)? ₾/g, "{PRICE}");
  const ours = [...Object.values(RECEIVED).flat(), ...Object.values(RECEIVED_PRICED), ...Object.values(TOO_DEAR), ...Object.keys(PASSED_ON).flatMap((c) => [passedOn(c, true, false), passedOn(c, false, false)])];
  return ours.some((x) => t.includes(x));
};

// Looks unfinished: ends in a comma, "..." or a joining word, or is a few
// words without an end mark in the middle of a burst.
const JOINING = /(?:^|\s)(and|or|but|we|i|want|need|to|for|with|from|the|a|და|ან|მაგრამ|მინდა|გვინდა|и|или|но|хочу|хотим|в|на|из|ve|veya|ama|istiyorum|و|أو)$/iu;
export function looksUnfinished(text: string): boolean {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return false;
  if (/[,:;\-–]$|\.\.\.$|…$/.test(t)) return true;
  if (/[.!?？؟)😊🙂👍🙏]$/u.test(t)) return false;
  return JOINING.test(t.replace(/[^\p{L}\s]/gu, "").trim());
}
