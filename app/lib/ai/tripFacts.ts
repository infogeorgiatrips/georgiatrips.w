import { languageCode } from "./quick.ts";

// The date, the time and the number of people a customer has already written,
// read in code. The models sometimes miss them ("ხვალ 3 ადამიანი" was answered
// with "tell us the date and the number of people"), so what is known goes into
// the prompt as a fact, and a reply that asks for it again is caught before it
// is sent. Only plain, certain wordings are read; the model reads the rest.

export interface TripFacts {
  date: string; // YYYY-MM-DD, "" when nobody wrote it
  time: string; // HH:MM, "3" (morning or afternoon not said), a flight number or "now"
  people: number;
}
export type Fact = keyof TripFacts;
interface Written {
  text: string;
  timestamp: number;
  // The message answers our question about this ("3" after "how many people?").
  answers?: Fact[];
}

const ZONE = "Asia/Tbilisi";
const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: ZONE });

// Lower case, one digit alphabet.
const plain = (text: string) =>
  String(text || "")
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\s+/g, " ");

// Not in the middle of a word, in any script.
const W = String.raw`(?<![\p{L}\p{N}])`;
const END = String.raw`(?![\p{L}])`;

// The longer words first: "ზეგ" is no part of "მაზეგ", "tomorrow" is in both.
const DAY_WORDS: [number, RegExp][] = [
  [2, new RegExp(`${W}(?:ზეგ\\S*|zeg${END}|(?:the )?day after tomorrow|послезавтра|післязавтра|öbür gün|بعد غد|מחרתיים)`, "u")],
  [1, new RegExp(`${W}(?:ხვალ\\S*|xval\\S*|khval\\S*|tomorrow|tmrw|завтра|zavtra|yarın|yarin|غدا|غدًا|غداً|בוקר מחר|מחר)`, "u")],
  [0, new RegExp(`${W}(?:დღეს(?!ასწაულ)\\S*|dghes${END}|dges${END}|today|tonight|сегодня|сьогодні|segodnya|bugün|bugun|اليوم|היום)`, "u")],
];
const MONTHS: RegExp[] = [
  // Latin ones as whole words: "3 Novotel", "2 Marriott" are no dates.
  ["იანვ|янв|січ|يناير", "jan(?:uary)?|ocak\\p{L}*|ianv\\p{L}*"], ["თებერ|фев|лют|فبراير", "feb(?:ruary)?|şubat\\p{L}*|subat|tebervl?\\p{L}*"],
  ["მარტ|март|берез|مارس", "mar(?:ch)?|mart|marts"], ["აპრ|апр|квіт|أبريل|ابريل", "apr(?:il)?|nisan\\p{L}*|apr?ils"],
  ["მაის|ма[яй]|трав|مايو", "may|mayıs\\p{L}*|mayis|maiss?"], ["ივნ|июн|черв|يونيو", "june?|haziran\\p{L}*|ivnis\\p{L}*"],
  ["ივლ|июл|лип|يوليو", "july?|temmuz\\p{L}*|ivlis\\p{L}*"], ["აგვ|авг|серп|أغسطس|اغسطس", "aug(?:ust)?|ağustos\\p{L}*|agustos|agvist\\p{L}*"],
  ["სექტ|сент|верес|سبتمبر", "sept?(?:ember)?|eylül\\p{L}*|eylul|sekt?emb\\p{L}*"], ["ოქტ|окт|жовт|أكتوبر|اكتوبر", "oct(?:ober)?|ekim\\p{L}*|oktomb\\p{L}*"],
  ["ნოე|нояб|листоп|نوفمبر", "nov(?:ember)?|kasım\\p{L}*|kasim|noemb\\p{L}*"], ["დეკ|дек|груд|ديسمبر", "dec(?:ember)?|aralık\\p{L}*|aralik|dekemb\\p{L}*"],
].map(([stem, whole]) => new RegExp(`^(?:(?:${stem})\\p{L}*|${whole})$`, "u"));
const monthOf = (word: string) => MONTHS.findIndex((re) => re.test(word)) + 1;

// The next such day from the message on; "" for a day that does not exist.
function dayFrom(day: number, month: number, year: number, from: number): string {
  const today = isoDay(from);
  const make = (y: number, m: number) => {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const at = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === iso ? iso : "";
  };
  if (year) return make(year < 100 ? 2000 + year : year, month);
  const thisYear = Number(today.slice(0, 4));
  const first = make(thisYear, month);
  return first && first >= today ? first : make(thisYear + 1, month);
}

const DAY_MONTH = new RegExp(`${W}(\\d{1,2})(?:st|nd|rd|th|-?ე)?(?: of)?[ -]?(\\p{L}{3,})\\.?,?(?: (20\\d\\d))?`, "gu");
const MONTH_DAY = new RegExp(`${W}(\\p{L}{3,})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?![:\\d]|\\.\\d)(?:,? (20\\d\\d))?`, "gu");
const NUMERIC = /(?<![\d.:/])(\d{1,2})[./-](\d{1,2})(?:[./-](20\d\d|\d\d))?(?![\d:]|[./]\d)/gu;

function dateIn(text: string, at: number): string {
  const iso = /(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/.exec(text);
  if (iso) return dayFrom(Number(iso[3]), Number(iso[2]), Number(iso[1]), at);
  for (const m of text.matchAll(DAY_MONTH)) {
    const month = monthOf(m[2]);
    if (month && Number(m[1]) >= 1 && Number(m[1]) <= 31) return dayFrom(Number(m[1]), month, Number(m[3]) || 0, at);
  }
  for (const m of text.matchAll(MONTH_DAY)) {
    const month = monthOf(m[1]);
    if (month && Number(m[2]) >= 1 && Number(m[2]) <= 31) return dayFrom(Number(m[2]), month, Number(m[3]) || 0, at);
  }
  for (const m of text.matchAll(NUMERIC)) {
    const [day, month] = [Number(m[1]), Number(m[2])];
    // "2-3" people and "10.30" o'clock are no dates.
    if (day < 1 || day > 31 || month < 1 || month > 12 || (m[0].includes("-") && !m[3])) continue;
    return dayFrom(day, month, Number(m[3]) || 0, at);
  }
  for (const [days, re] of DAY_WORDS) if (re.test(text)) return isoDay(at + days * DAY_MS);
  return "";
}

const PEOPLE_WORDS = "ადამიან|კაც|მგზავრ|პიროვნ|ზრდასრულ|სულ(?!\\S)|adamian|kaci|katsi|mgzavr|people|persons?|pax|passengers?|adults?|guests?|of us|человек|чел(?!\\p{L})|взросл|пассажир|туристов|людей|осіб|людин|kişi|kisi|yolcu|أشخاص|اشخاص|شخص|أفراد|افراد|ركاب|נוסעים|אנשים";
const NUMBER_WORDS: Record<string, number> = {
  ერთი: 1, ორი: 2, სამი: 3, ოთხი: 4, ხუთი: 5, ექვსი: 6, შვიდი: 7, რვა: 8,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  один: 1, два: 2, три: 3, четыре: 4, четверо: 4, пять: 5, пятеро: 5, шесть: 6, двое: 2, трое: 3,
  bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6,
};
const COUNT = `(\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")})`;
const PEOPLE: RegExp[] = [
  new RegExp(`${W}${COUNT}[ -]?(?:ნი )?(?:${PEOPLE_WORDS})`, "u"),
  new RegExp(`(?:we are|we're|we will be|ვართ|ვიქნებით|vart|нас(?: будет)?|biz|نحن|אנחנו) (?:სულ |a group of )?${COUNT}(?![\\p{L}\\d:.])`, "u"),
  new RegExp(`${W}${COUNT}(?:-?ნი)? (?:ვართ|ვიქნებით|vart|viqnebit)`, "u"),
];
const NI: Record<string, number> = { ორნი: 2, სამნი: 3, ოთხნი: 4, ხუთნი: 5, ექვსნი: 6 };

function peopleIn(text: string): number {
  for (const re of PEOPLE) {
    const m = re.exec(text);
    const n = m ? NUMBER_WORDS[m[1]] || Number(m[1]) : 0;
    if (n > 0) return n;
  }
  const ni = Object.entries(NI).find(([w]) => new RegExp(`${W}${w}${END}`, "u").test(text));
  return ni ? ni[1] : 0;
}

const pad = (h: number, m = 0) => (h >= 0 && h < 24 && m >= 0 && m < 60 ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : "");
function timeIn(text: string): string {
  const half = /(?<![\d:.])(\d{1,2})(?:[:.](\d\d))? ?(a\.?m|p\.?m)(?!\p{L})/u.exec(text);
  if (half) return pad((Number(half[1]) % 12) + (half[3].startsWith("p") ? 12 : 0), Number(half[2]) || 0);
  const clock = /(?<![\d:./])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/u.exec(text) || /(?<![\d:./])([01]?\d|2[0-3])\.([0-5]\d)(?= ?(?:საათ|სთ|-?ზე|час))/u.exec(text);
  if (clock) return pad(Number(clock[1]), Number(clock[2]));
  const hour =
    /(?<![\d:./])(\d{1,2}) ?(?:საათ(?!იან|ში)|სთ|saat(?:ze|ze|i)|-?ზე(?!\p{L}))/u.exec(text) ||
    /(?:^| )в (\d{1,2})(?= ?(?:час|утра|вечера|дня|ночи|$|[,.!]))/u.exec(text) ||
    /(?:saat|الساعة|בשעה|at) (\d{1,2})(?![\d.:/]| ?(?:people|persons|pax))/u.exec(text);
  if (hour) {
    const later = /საღამო|evening|вечера|дня|akşam|مساء/u.test(text) && Number(hour[1]) < 12 ? 12 : 0;
    // "at 3" is rarely 03:00: passed on as it was written.
    const h = Number(hour[1]) + later;
    return h < 7 && !later ? (h > 0 ? String(h) : "") : pad(h);
  }
  if (new RegExp(`${W}(?:ახლა|ახლავე|right now|now|asap|сейчас|şimdi|الآن)${END}`, "u").test(text)) return "now";
  return "";
}
const flightIn = (text: string) => /(?<![A-Z0-9])((?:[A-Z]{2}|[A-Z]\d|\d[A-Z])) ?-?(\d{2,4})(?![A-Z0-9:])/.exec(String(text || ""))?.slice(1).join(" ") || "";

const bareNumber = (text: string) => Number(/^\D{0,3}(\d{1,2})\D{0,3}$/.exec(text.trim())?.[1]) || 0;

// "3 ჯიპი ვრანგლერი" after "how many people, and which car?": the only number
// is the people. Not when it could be the day or the hour we also asked for.
function loneNumber(text: string, answers: Fact[] = [], date: string): number {
  if (!answers.includes("people") || (answers.includes("date") && !date) || (answers.includes("time") && !timeIn(text))) return 0;
  // A date or a time in figures has numbers of its own.
  if ((date && !DAY_WORDS.some(([, re]) => re.test(text))) || /\d[:.]\d/.test(text) || (timeIn(text) && timeIn(text) !== "now")) return 0;
  const numbers = text.replace(/4 ?[x×х] ?4/gu, " ").match(/\d+/g) || [];
  const n = Number(numbers[0]);
  return numbers.length === 1 && n >= 1 && n <= 19 && !/\d+ ?-?(?:დღ|საათ|days?|hours?|дн|час|gün|saat|₾|ლარ|lari|gel)/u.test(text) ? n : 0;
}

/** What the customer's messages say; a later message wins. Days that are over do not count. */
export function tripFacts(messages: Written[], now = Date.now()): TripFacts {
  const facts: TripFacts = { date: "", time: "", people: 0 };
  for (const m of messages) {
    const text = plain(m.text);
    const bare = bareNumber(text);
    const date = dateIn(text, m.timestamp);
    if (date && date >= isoDay(now)) facts.date = date;
    facts.people = peopleIn(text) || loneNumber(text, m.answers, date) || facts.people;
    facts.time = timeIn(text) || flightIn(m.text) || (bare && m.answers?.length === 1 && m.answers[0] === "time" ? pad(bare) : "") || facts.time;
  }
  return facts;
}

// How many words of a message say something other than the date, the time, the
// people and politeness.
const SMALL_WORDS = new RegExp(
  `${W}(?:${PEOPLE_WORDS}|ხვალ|ზეგ|დღეს|საათ|ვართ|ვიქნებით|მჭირდება|გვჭირდება|მინდა|გვინდა|გამარჯობა|მადლობა|გმადლობ|დიახ|კი|კარგი|tomorrow|today|we|are|is|need|want|for|the|on|at|hello|hi|please|thanks?|you|yes|ok(?:ay)?|завтра|сегодня|нас|нужн|хочу|хотим|спасибо|да|yarın|bugün|evet|teşekkür|غدا|نعم|شكرا)[\\p{L}]*`,
  "gu"
);
export function otherWords(text: string): number {
  const rest = plain(text)
    .replace(SMALL_WORDS, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => /^\p{L}{3,}$/u.test(w) && !monthOf(w));
  return rest.length;
}

// ── What a reply asks for ────────────────────────────────────────────

const ASKING = /[?？؟]|მოგვწერ|მომწერ|გვითხარ|გვითხრ|მითხარ|მითხრ|მიუთით|დააზუსტ|გვაცნობ|please|let (?:us|me) know|tell (?:us|me)|could you|напиш|подскаж|уточнит|укаж|сообщит|yazar|yazın|bildir|paylaş|يرجى|أخبر|اكتب|אנא|כתבו|ספרו/u;
const ASKS: Record<Fact, RegExp> = {
  date: /თარიღ|რა დღ|რომელ (?:დღ|რიცხვ)|რა რიცხვ|როდის|(?<!\p{L})dates?(?!\p{L})|what day|which day|when (?:would|do|are|will|is)|(?<!\p{L})дат[ауыу]|как(?:ой|ого|ое) (?:день|числ)|когда|коли|tarih|hangi gün|ne zaman|تاريخ|متى|أي يوم|תאריך|מתי/u,
  people: /რამდენი (?:ადამიან|კაც|მგზავრ|ბრძანდ|იქნებ|ხართ|სტუმ)|რამდენნი|(?<!დღეების )რაოდენობ|how many (?:people|persons|passengers|guests|of you|are you|will|travel)|number of (?:people|persons|passengers|guests|travel)|сколько (?:вас|человек|пассажир|будет)|количеств|кількіст|скільки(?! днів)|kaç kişi|kişi sayı|yolcu sayı|كم (?:عدد|شخص)|عدد (?:الأشخاص|الركاب|المسافرين)|כמה(?! ימים)|מספר (?:אנשים|נוסעים)/u,
  time: /რომელ საათ|რა დრო|აყვანის დრო|ჩამოფრენის დრო|რეისის|what time|which time|pickup time|arrival time|landing time|flight number|во сколько|в котором часу|время|номер рейса|о котрій|час прильоту|номер рейсу|saat kaç|kaçta|uçuş|iniş saat|أي ساعة|وقت|رقم الرحلة|באיזו שעה|שעת/u,
};

const WAY_BACK = /უკან|დაბრუნ|(?<!\p{L})(?:return|back)(?!\p{L})|обратн|назад|dönüş|العودة|חזרה/u;

// Each question on its own: "On 28 December. How many people?" asks one.
// The way back has a date and a time of its own.
const questionsOf = (text: string) =>
  String(text || "").toLowerCase().split(/(?<=[?？؟!\n]|\.(?=\s|$))/u).filter((p) => ASKING.test(p) && !WAY_BACK.test(p));

/** Which facts a text asks the customer for. */
export function asksFor(text: string): Fact[] {
  const parts = questionsOf(text);
  return (Object.keys(ASKS) as Fact[]).filter((f) => parts.some((p) => ASKS[f].test(p)));
}

const TRIP_ASKS: Record<TripAsk, RegExp> = {
  car: /(?:რომელ|რა|სასურველ|როგორ)\S*\s+(?:ტიპის\s+)?(?:მანქან|ავტომობილ|ავტომანქან|ტრანსპორტ)|(?:which|what) (?:type of |kind of )?(?:car|vehicle)|как(?:ую|ой|ая) (?:машин|автомобил|авто)|яке авто|hangi araç|hangi arac|tercih ettiğiniz araç|أي سيارة|السيارة المفضلة|איזה רכב/u,
  pickup: /აყვანის (?:ადგილ|მისამართ)|საიდან|სად (?:აგიყვან|ბრძანდ|იმყოფ|ცხოვრ|ჩერდ)|სასტუმრო|pick\S* (?:you|address|place|point|location)|your (?:hotel|address)|which hotel|where (?:are you staying|should we)|отел|откуда|где вас|готель|звідки|otel|nereden|adres|الفندق|عنوان|من أين|המלון|מאיפה|כתובת/u,
  places: /(?:რისი|რა|რომელ\S*|სასურველი) (?:\S+ )?(?:ნახვა|ადგილ)|which places|what (?:places|would you like to see)|where would you like to go|как(?:ие|ое) мест|що (?:хочете )?побачити|які місця|görmek ist|nereleri|الأماكن|מקומות/u,
  days: /რამდენი დღ|რამდენდღიან|დღეების რაოდენობ|how many days|how long|на сколько дней|сколько дней|скільки днів|kaç gün|عدد أيام|كم يوم|כמה ימים/u,
};
/** The same for what a tour needs besides: the car, the pickup place, what to see, how many days. */
export function asksTrip(text: string): TripAsk[] {
  const parts = questionsOf(text);
  return (Object.keys(TRIP_ASKS) as TripAsk[]).filter((f) => parts.some((p) => TRIP_ASKS[f].test(p)));
}

// "რა რაოდენობის მგზავრები იქნება და რომელ ავტომობილის ტიპს გირჩევნიათ?" was
// sent on 2026-12-27. A Georgian reply that is nothing but such questions is
// written in our own fixed words instead: what it asks for, else null.
const NICETY = /^[\s\p{P}\p{S}]*(?:(?:გამარჯობა|გმადლობთ|მადლობა|დიდი მადლობა|კარგი|რა თქმა უნდა|სიამოვნებით|გასაგებია|შესანიშნავია|კარგი არჩევანია)[\s\p{P}\p{S}]*)*$/u;
export function onlyAsks(text: string): (Fact | TripAsk)[] | null {
  const parts = String(text || "").split(/(?<=[?!.\n])/u).filter((p) => /\p{L}/u.test(p));
  const asked = new Set<Fact | TripAsk>();
  for (const p of parts) {
    if (NICETY.test(p)) continue;
    const here = [...asksFor(p), ...asksTrip(p)];
    // Something else is in it: a price, a tour, a choice between two trips.
    if (!here.length || /\d|ტური(?!ს დღე)|ტრანსფერ|თუ\s/u.test(p) || p.split(/\s+/).length > 16) return null;
    here.forEach((x) => asked.add(x));
  }
  return asked.size ? [...asked] : null;
}

// ── The question for what is really missing, in fixed words ──────────

export type TripAsk = "car" | "pickup" | "places" | "days";
export type Ask = Fact | "flight" | TripAsk;
const QUESTION: Record<string, { ask: string; and: string; end: string } & Record<Ask, string>> = {
  ka: { ask: "გთხოვთ, მოგვწეროთ", and: "და", end: ".", date: "თარიღი", people: "ადამიანების რაოდენობა", time: "აყვანის დრო", flight: "ჩამოფრენის დრო და რეისის ნომერი", car: "სასურველი მანქანა", pickup: "აყვანის ადგილი (სასტუმრო ან მისამართი)", places: "სასურველი ადგილები", days: "ტურის დღეების რაოდენობა" },
  en: { ask: "Please tell us", and: "and", end: ".", date: "the date", people: "the number of people", time: "what time to pick you up", flight: "your arrival time and flight number", car: "which car you prefer", pickup: "your hotel or pickup address", places: "which places you would like to see", days: "how many days the trip should take" },
  ru: { ask: "Напишите, пожалуйста,", and: "и", end: ".", date: "дату", people: "количество человек", time: "в какое время Вас забрать", flight: "время прилёта и номер рейса", car: "какую машину предпочитаете", pickup: "отель или адрес, откуда Вас забрать", places: "какие места хотите посмотреть", days: "на сколько дней планируете поездку" },
  uk: { ask: "Напишіть, будь ласка,", and: "та", end: ".", date: "дату", people: "кількість осіб", time: "о котрій Вас забрати", flight: "час прильоту та номер рейсу", car: "яке авто Вам більше підходить", pickup: "готель або адресу, звідки Вас забрати", places: "які місця хочете побачити", days: "на скільки днів плануєте поїздку" },
  tr: { ask: "Lütfen bize yazın:", and: "ve", end: ".", date: "tarih", people: "kişi sayısı", time: "sizi saat kaçta alalım", flight: "iniş saati ve uçuş numarası", car: "tercih ettiğiniz araç", pickup: "otelinizin adı veya alınacağınız adres", places: "görmek istediğiniz yerler", days: "gezinin kaç gün süreceği" },
  ar: { ask: "يرجى إخبارنا بـ", and: "و", end: ".", date: "التاريخ", people: "عدد الأشخاص", time: "وقت الانطلاق", flight: "وقت الوصول ورقم الرحلة", car: "السيارة المفضلة", pickup: "اسم الفندق أو عنوان الانطلاق", places: "الأماكن التي ترغبون في زيارتها", days: "عدد أيام الرحلة" },
  he: { ask: "אנא כתבו לנו:", and: "ו", end: ".", date: "תאריך", people: "מספר אנשים", time: "באיזו שעה לאסוף אתכם", flight: "שעת הנחיתה ומספר הטיסה", car: "איזה רכב תעדיפו", pickup: "שם המלון או כתובת האיסוף", places: "אילו מקומות תרצו לראות", days: "כמה ימים יימשך הטיול" },
};

const questionIn = (language: string) => QUESTION[language] || QUESTION[languageCode(language)] || QUESTION.en;
/** "the date, the number of people and your hotel." */
export function missingItems(language: string, missing: Ask[]): string {
  const q = questionIn(language);
  const items = missing.map((m) => q[m]);
  const last = items.pop();
  return `${items.length ? `${items.join(", ")} ${q.and} ${last}` : last}${q.end}`;
}
export const missingQuestion = (language: string, missing: Ask[]): string => `${questionIn(language).ask} ${missingItems(language, missing)}`;

// "28 დეკემბერი 2026"
const KA_MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
export const georgianDate = (iso: string) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso || ""));
  return m && KA_MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${KA_MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(iso || "");
};
