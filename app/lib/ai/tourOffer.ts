import { stems } from "./retrieval.ts";
import { missingItems, type Ask } from "./tripFacts.ts";
import { offerTextFor, type Offer, type VehicleKey } from "./offer.ts";

// "A tour of ours first" (the owner, 2026-12-27): a customer asked for a tour
// to Goderdzi for tomorrow, and the request went to the manager for a price,
// though the site has that very tour with its price. So when a customer wants
// a tour that is the same as one of ours, or close to it, they get ours: name,
// price, duration, route and link, in fixed words. Only then, or when nothing
// of ours fits, does the request go to the manager.
//
// The model names the tours ("tourTitles"); the prices and the texts come from
// the tours themselves, here. When the model names none, the customer's own
// words are matched with the places on our routes.

export interface CatalogTour {
  id: string;
  path: string; // "/tours/slug"
  titles: Record<string, string>;
  durations: Record<string, string>;
  stops: Record<string, string[]>;
  // Names of all the places on the site (the same list on every tour).
  known?: string[];
  startTime: string;
  multiDay: boolean;
  groupPrice: number;
  groupDates: string[];
  privatePrice: number;
  cars: { vehicle: VehicleKey; price: number; seats: number }[];
}

const TOUR_LANGS = ["ka", "en", "ru", "tr", "ar"];
const langOf = (code: string) => (TOUR_LANGS.includes(code) ? code : "en");

// ── Which tours the customer means ───────────────────────────────────

// Words on every route, or in any message: they tell no tour from another.
const COMMON = new Set(
  [...stems(
    "ბათუმი ბათუმიდან აჭარა აჭარის საქართველო ტური ტურები მთიანი კურორტი უღელტეხილი ჩანჩქერი ციხე ხიდი ტბა კანიონი მღვიმე მონასტერი პარკი ქალაქი სანაპირო ძველი სასტუმრო აეროპორტი გამარჯობა დილა საღამო ხვალ დღეს ოჯახი ოჯახური საოჯახო ბავშვები ზღვა დასვენება " +
    "batumi adjara adjarian ajara georgia georgian tour tours trip mountain mountainous resort pass waterfall waterfalls fortress castle bridge lake canyon cave monastery park city old town beach sea hotel airport day evening morning hello queen king saint national museum square village river view family kids children good great beautiful private group " +
    "батуми аджария горная грузия тур туры экскурсия курорт перевал водопад крепость мост озеро каньон пещера монастырь парк город старый море отель аэропорт добрый вечер день царицы семья семейный дети частный " +
    "batum acara gürcistan turu turlar geçidi şelalesi kalesi köprüsü gölü kanyonu mağarası manastırı merkezi şehir otel aile özel " +
    "باتومي أدجارا جورجيا جولة رحلة منتجع شلال قلعة جسر بحيرة وادي كهف دير حديقة مدينة فندق عائلة عائلية"
  )].map(String)
);
// Tours by what is done there rather than by a place.
const THEMES: [RegExp, RegExp][] = [
  [/ღვინ|მარან|wine|winery|вин[оаныу]|şarap|نبيذ/iu, /ღვინ|მარან|wine|winery/iu],
  [/თხილამ|სნოუბორ|\bski|snowboard|лыж|сноуборд|kayak|تزلج/iu, /თხილამ|\bski/iu],
  [/რაფტინგ|ზიპლაინ|rafting|zip-?line|рафтинг|зиплайн|تجديف/iu, /რაფტინგ|rafting/iu],
  [/იახტ|yacht|яхт|\byat(?:la|ı)?\b|يخت/iu, /იახტ|yacht/iu],
  [/მასტერკლას|cooking|кулинар|мастер-класс|yemek atölye|طبخ/iu, /მასტერკლას|cooking/iu],
  [/თოვლ|(?<!\p{L})snow(?!board)|снег|снеж|(?<!\p{L})kar(?!\p{L})|ثلج/iu, /თოვლ|snow/iu],
];
const SNOW = /თოვლ|თხილამ|snow|\bski/iu;

export function matchTours(tours: CatalogTour[], text: string, { vehicle = "", month = new Date().getUTCMonth() + 1 } = {}): CatalogTour[] {
  const anchors = (s: string) => [...stems(s)].filter((x) => !COMMON.has(x) && !/^\d+$/.test(x));
  const words = new Set(anchors(text));
  if (!words.size) return [];
  const wanted = THEMES.filter(([asked]) => asked.test(text));
  const placeWords = new Set([...tours.flatMap((t) => Object.values(t.stops).flat()), ...(tours[0]?.known || [])].flatMap(anchors));
  const scored = tours.map((tour) => {
    const title = Object.values(tour.titles).join(" ");
    // Only names of places count in a title: "evening", "family" are no wish.
    const inTitle = new Set(anchors(title).filter((x) => placeWords.has(x)));
    const inStops = new Set(Object.values(tour.stops).flat().flatMap(anchors));
    let score = 0;
    let hits = 0;
    for (const w of words) {
      if (inTitle.has(w)) score += 3;
      else if (inStops.has(w)) score += 1;
      else continue;
      hits++;
    }
    for (const [, ours] of wanted) if (ours.test(title)) (score += 3), hits++;
    // A route that is mostly about other places ("Vardzia ... over Goderdzi").
    const names = new Set(anchors(tour.titles.en || title).filter((x) => placeWords.has(x))).size;
    score /= Math.sqrt(Math.max(1, names));
    if (vehicle && tour.cars.length && !tour.cars.some((c) => c.vehicle === vehicle)) score *= 0.7;
    if (SNOW.test(title)) score *= month === 12 || month <= 3 ? 1.3 : month >= 5 && month <= 10 ? 0.3 : 1;
    return { tour, score, hits };
  });
  // Several places of which the tour has only a few are a trip of their own.
  const asked = [...words].filter((w) => placeWords.has(w)).length + wanted.length;
  const found = scored.filter((s) => s.hits > 0 && s.score >= 0.9 && s.hits * 2 >= asked).sort((a, b) => b.score - a.score);
  return found.filter((s) => s.score >= found[0].score * 0.6).slice(0, 3).map((s) => s.tour);
}

const plain = (s: string) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The tours a model named, whatever language or shortening it used. */
export function toursNamed(tours: CatalogTour[], names: unknown): CatalogTour[] {
  const out: CatalogTour[] = [];
  for (const name of (Array.isArray(names) ? names : [names]).slice(0, 3)) {
    const wanted = plain(String(name || ""));
    if (wanted.length < 5) continue;
    const titles = (t: CatalogTour) => Object.values(t.titles).map(plain);
    const own = stems(wanted);
    const overlap = (t: CatalogTour) => Math.max(...titles(t).map((x) => [...own].filter((s) => stems(x).has(s)).length / Math.max(1, own.size)));
    const hit =
      tours.find((t) => titles(t).includes(wanted)) ||
      tours.find((t) => titles(t).some((x) => x.length > 8 && wanted.length > 8 && (x.includes(wanted) || wanted.includes(x)))) ||
      (own.size >= 3 ? tours.map((t) => ({ t, o: overlap(t) })).filter((x) => x.o >= 0.75).sort((a, b) => b.o - a.o)[0]?.t : undefined);
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

const names = (text: string, tour: CatalogTour) => new RegExp(`${tour.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w%-])`).test(String(text || ""));
/** The tours whose page a message of ours links to. */
export const toursIn = (tours: CatalogTour[], text: string) => tours.filter((t) => names(text, t));

// ── The price of a tour ──────────────────────────────────────────────

export interface Wish {
  people?: number;
  date?: string;
  vehicle?: string;
}

const groupFits = (t: CatalogTour, date = "") => t.groupPrice > 0 && t.groupDates.length > 0 && (!date || t.groupDates.includes(date));
// The cars that seat them; a small group is not offered a minibus. Nobody
// fits, or people not known: every car, with how many it takes.
function carsOf(t: CatalogTour, { people = 0, vehicle = "" }: Wish) {
  const fit = people ? t.cars.filter((c) => c.seats >= people) : t.cars;
  const small = fit.filter((c) => c.vehicle !== "sprinter" || !people || people > 6);
  const list = small.length ? small : fit;
  const own = list.filter((c) => c.vehicle === vehicle);
  return own.length ? own : list;
}

/** What is left to choose: the car, or the group tour or a private one. */
export const choicesOf = (t: CatalogTour, wish: Wish) => carsOf(t, wish).length + (t.cars.length ? 0 : t.privatePrice ? 1 : 0) + (groupFits(t, wish.date) ? 1 : 0);

const CAR_KA: Record<VehicleKey, string> = { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი 4x4", sprinter: "სპრინტერი" };

/** The one price that applies to this customer, or null while there is a choice (or no car seats them). */
export function tourPrice(t: CatalogTour, wish: Wish & { group?: boolean }, language: string): Offer | null {
  const offer = (label: string, unitPrice: number, qty = 1): Offer => ({
    total: Math.round(unitPrice * qty * 100) / 100, currency: "GEL", items: [{ label: `${t.titles.ka || t.titles.en} (${label})`, unitPrice, qty }], text: offerTextFor("", language),
  });
  if (!wish.people) return null;
  const cars = carsOf(t, wish);
  const group = groupFits(t, wish.date);
  if (group && (wish.group || (!cars.length && !t.privatePrice))) return offer("ჯგუფური, ერთ ადამიანზე", t.groupPrice, wish.people);
  if (cars.length === 1 && (cars[0].vehicle === wish.vehicle || !group)) return offer(CAR_KA[cars[0].vehicle], cars[0].price);
  if (!t.cars.length && t.privatePrice && !group) return offer("ინდივიდუალური", t.privatePrice);
  return null;
}

// ── The message, in fixed words ──────────────────────────────────────

interface Words {
  hello: string; one: string; several: string; from: (n: number) => string; group: (n: number) => string; next: string; whole: string;
  upTo: (n: number) => string; price: string; duration: string; start: string; route: string; more: string; ifOk: string; ok: string; which: string;
  cars: Record<VehicleKey, string>;
}
const T: Record<string, Words> = {
  ka: {
    hello: "გამარჯობა!", one: "გვაქვს ასეთი ტური:", several: "გვაქვს რამდენიმე შესაფერისი ტური:", from: (n) => `ფასი: ${n} ₾-დან`, group: (n) => `ჯგუფური ტური: ${n} ₾ ერთ ადამიანზე`,
    next: "უახლოესი თარიღი", whole: "ინდივიდუალური ტური, სრული ფასი", upTo: (n) => `${n} ადამიანამდე`, price: "ფასი", duration: "ხანგრძლივობა", start: "დაწყება", route: "მარშრუტი", more: "დეტალები და ფოტოები",
    ifOk: "თუ გაწყობთ, მოგვწერეთ", ok: "გაწყობთ ეს ტური?", which: "რომელი ტური გირჩევნიათ?", cars: { sedan: "სედანი", minivan: "მინივენი", jeep: "ჯიპი 4x4", sprinter: "სპრინტერი" },
  },
  en: {
    hello: "Hello!", one: "We have a tour like this:", several: "We have several tours that fit:", from: (n) => `Price: from ${n} ₾`, group: (n) => `Group tour: ${n} ₾ per person`,
    next: "next date", whole: "Private tour, total price", upTo: (n) => `up to ${n} people`, price: "Price", duration: "Duration", start: "Start", route: "Route", more: "Details and photos",
    ifOk: "If it suits you, please tell us", ok: "Does this tour suit you?", which: "Which tour would you like?", cars: { sedan: "sedan", minivan: "minivan", jeep: "4x4 jeep", sprinter: "Sprinter minibus" },
  },
  ru: {
    hello: "Здравствуйте!", one: "У нас есть такой тур:", several: "У нас есть несколько подходящих туров:", from: (n) => `Цена: от ${n} ₾`, group: (n) => `Групповой тур: ${n} ₾ с человека`,
    next: "ближайшая дата", whole: "Индивидуальный тур, полная цена", upTo: (n) => `до ${n} человек`, price: "Цена", duration: "Продолжительность", start: "Начало", route: "Маршрут", more: "Подробности и фото",
    ifOk: "Если Вам подходит, напишите, пожалуйста,", ok: "Вам подходит этот тур?", which: "Какой тур Вам больше нравится?", cars: { sedan: "седан", minivan: "минивэн", jeep: "джип 4x4", sprinter: "микроавтобус Sprinter" },
  },
  uk: {
    hello: "Вітаємо!", one: "У нас є такий тур:", several: "У нас є кілька відповідних турів:", from: (n) => `Ціна: від ${n} ₾`, group: (n) => `Груповий тур: ${n} ₾ з особи`,
    next: "найближча дата", whole: "Індивідуальний тур, повна ціна", upTo: (n) => `до ${n} осіб`, price: "Ціна", duration: "Тривалість", start: "Початок", route: "Маршрут", more: "Деталі та фото",
    ifOk: "Якщо Вам підходить, напишіть, будь ласка,", ok: "Вам підходить цей тур?", which: "Який тур Вам більше подобається?", cars: { sedan: "седан", minivan: "мінівен", jeep: "джип 4x4", sprinter: "мікроавтобус Sprinter" },
  },
  tr: {
    hello: "Merhaba!", one: "Böyle bir turumuz var:", several: "Size uygun birkaç turumuz var:", from: (n) => `Fiyat: ${n} ₾'den başlıyor`, group: (n) => `Grup turu: kişi başı ${n} ₾`,
    next: "en yakın tarih", whole: "Özel tur, toplam fiyat", upTo: (n) => `${n} kişiye kadar`, price: "Fiyat", duration: "Süre", start: "Başlangıç", route: "Güzergâh", more: "Ayrıntılar ve fotoğraflar",
    ifOk: "Sizin için uygunsa lütfen bize yazın:", ok: "Bu tur sizin için uygun mu?", which: "Hangi turu tercih edersiniz?", cars: { sedan: "sedan", minivan: "minivan", jeep: "4x4 jeep", sprinter: "Sprinter minibüs" },
  },
  ar: {
    hello: "مرحبًا!", one: "لدينا جولة مشابهة:", several: "لدينا عدة جولات مناسبة:", from: (n) => `السعر: ابتداءً من ${n} ₾`, group: (n) => `جولة جماعية: ${n} ₾ للشخص`,
    next: "أقرب موعد", whole: "جولة خاصة، السعر الإجمالي", upTo: (n) => `حتى ${n} أشخاص`, price: "السعر", duration: "المدة", start: "البداية", route: "المسار", more: "التفاصيل والصور",
    ifOk: "إذا كانت تناسبكم، يرجى إخبارنا بـ", ok: "هل تناسبكم هذه الجولة؟", which: "أي جولة تفضلون؟", cars: { sedan: "سيدان", minivan: "ميني فان", jeep: "جيب 4x4", sprinter: "حافلة صغيرة Sprinter" },
  },
  he: {
    hello: "שלום!", one: "יש לנו טיול כזה:", several: "יש לנו כמה טיולים מתאימים:", from: (n) => `מחיר: החל מ-${n} ₾`, group: (n) => `טיול קבוצתי: ${n} ₾ לאדם`,
    next: "התאריך הקרוב", whole: "טיול פרטי, מחיר כולל", upTo: (n) => `עד ${n} אנשים`, price: "מחיר", duration: "משך", start: "התחלה", route: "מסלול", more: "פרטים ותמונות",
    ifOk: "אם זה מתאים לכם, אנא כתבו לנו:", ok: "האם הטיול הזה מתאים לכם?", which: "איזה טיול תעדיפו?", cars: { sedan: "סדאן", minivan: "מיניוואן", jeep: "ג'יפ 4x4", sprinter: "מיניבוס Sprinter" },
  },
};
/** Our cars in the customers' languages. */
export const CAR_NAMES: Record<string, Record<VehicleKey, string>> = Object.fromEntries(Object.entries(T).map(([code, t]) => [code, t.cars]));
const INTL: Record<string, string> = { ka: "ka-GE", en: "en-GB", ru: "ru-RU", uk: "uk-UA", tr: "tr-TR", ar: "ar-u-nu-latn", he: "he-IL" };
const KA_DATE = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
const dayText = (iso: string, code: string) =>
  code === "ka" ? `${Number(iso.slice(8))} ${KA_DATE[Number(iso.slice(5, 7)) - 1]}` : new Date(`${iso}T12:00:00Z`).toLocaleDateString(INTL[code] || "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

const pricesOf = (t: CatalogTour, wish: Wish) => [...carsOf(t, wish).map((c) => c.price), ...(!t.cars.length && t.privatePrice ? [t.privatePrice] : []), ...(groupFits(t, wish.date) ? [t.groupPrice] : [])];
export const hasPrice = (t: CatalogTour, wish: Wish = {}) => pricesOf(t, wish).length > 0;

/**
 * One tour with everything about it, or two or three to choose from.
 * `missing`: what is still asked for (date, people, pickup).
 */
export function tourMessage(list: CatalogTour[], language: string, siteUrl: string, wish: Wish, { missing = [] as Ask[], greet = false } = {}): { text: string; amounts: number[] } {
  const code = T[language] ? language : "en";
  const w = T[code];
  const lang = langOf(code);
  const link = (t: CatalogTour) => `${siteUrl}/${lang}${t.path}`;
  const title = (t: CatalogTour) => t.titles[lang] || t.titles.en || t.titles.ka;
  const hello = greet ? `${w.hello} ` : "";
  if (list.length > 1) {
    const lines = list.map((t, i) => `${i + 1}. ${title(t)}\n${w.from(Math.min(...pricesOf(t, wish)))}\n${link(t)}`);
    return { text: `${hello}${w.several}\n\n${lines.join("\n\n")}\n\n${w.which}`, amounts: list.map((t) => Math.min(...pricesOf(t, wish))) };
  }
  const t = list[0];
  const cars = carsOf(t, wish);
  const stops = (t.stops[lang] || []).filter((s, i, all) => s !== all[i - 1]).slice(0, 7);
  const lines = [
    ...(cars.length === 1 ? [`${w.price}: ${cars[0].price} ₾, ${w.cars[cars[0].vehicle]} (${w.upTo(cars[0].seats)})`] : cars.map((c) => `${w.cars[c.vehicle]} (${w.upTo(c.seats)}): ${c.price} ₾`)),
    !t.cars.length && t.privatePrice && `${w.whole}: ${t.privatePrice} ₾`,
    groupFits(t, wish.date) && `${w.group(t.groupPrice)}${wish.date ? "" : ` (${w.next}: ${dayText(t.groupDates[0], code)})`}`,
    t.durations[lang] && `${w.duration}: ${t.durations[lang]}`,
    t.startTime && `${w.start}: ${t.startTime}`,
    stops.length > 1 && `${w.route}: ${stops.join(" – ")}`,
  ].filter(Boolean);
  const ask = missing.length ? `${w.ifOk} ${missingItems(code, missing)}` : w.ok;
  return { text: `${hello}${w.one}\n${title(t)}\n\n${lines.map((l) => `• ${l}`).join("\n")}\n\n${w.more}: ${link(t)}\n\n${ask}`, amounts: pricesOf(t, wish) };
}
