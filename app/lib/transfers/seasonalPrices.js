/**
 * Transfer prices by season: for every route, four seasons × four vehicles
 * (+ an optional minivan price for 7–8 people). Edited in the admin panel
 * (admin → "ტრანსფერის ფასები"), stored in Firestore settings/transfer_prices.
 *
 * Until the owner saves the table, the seasonal questionnaire's prices
 * apply (./seasonalPriceList.js). A table saved under an older model (the
 * prices before that questionnaire) is ignored.
 *
 * Shape:
 *   {
 *     model: "seasonal-1",
 *     city:   { winter: Fares, spring: Fares, summer: Fares, autumn: Fares },   // rides inside Batumi
 *     routes: { [routePages slug]: { note, seasons: { winter: Fares, … } } },  // the route pages
 *     custom: [ { from, to, note, seasons: { winter: Fares, … } } ],          // routes added in the admin
 *     rules:  { cityRadiusKm, outsideKmRate, minFare, … },                   // seasonal questionnaire "R"
 *     (cityRadiusKm: one number for all cities, or { tbilisi_city: 15, … })
 *   }
 *   Fares = { sedan, minivan, minivan7, jeep, sprinter }, GEL per vehicle, null = no price.
 *
 * Every price user (calculator, route pages, booking check, assistants) reads
 * the "live" table: the server loads it from Firestore (cachedData.js,
 * loadTransferPrices), the calculator gets it as a prop. Without that, the
 * defaults below apply.
 *
 * No Firebase here: the public calculator and the tests import this file.
 */

import { SEASONAL_CITY_PRICES, SEASONAL_ROUTE_PRICES, SEASONAL_EXTRA_PRICES, SEASONAL_DEFAULT_RULES } from "./seasonalPriceList";

// "seasonal-2": the seasonal questionnaire's prices (2026-12-21). Tables saved
// as "seasonal-1" held the older prices and are not used any more.
export const TRANSFER_PRICES_MODEL = "seasonal-2";
export const SEASON_KEYS = ["winter", "spring", "summer", "autumn"];
export const PRICE_VEHICLE_KEYS = ["sedan", "minivan", "jeep", "sprinter"];
const FARE_KEYS = ["sedan", "minivan", "minivan7", "jeep", "sprinter"];

// Calendar seasons, by the date of the trip (Georgian time).
export const SEASONS = {
  winter: { months: [12, 1, 2], en: "Winter", ka: "ზამთარი", ru: "Зима", tr: "Kış", ar: "الشتاء", range: { en: "Dec–Feb", ka: "დეკ–თებ" } },
  spring: { months: [3, 4, 5], en: "Spring", ka: "გაზაფხული", ru: "Весна", tr: "İlkbahar", ar: "الربيع", range: { en: "Mar–May", ka: "მარ–მაი" } },
  summer: { months: [6, 7, 8], en: "Summer", ka: "ზაფხული", ru: "Лето", tr: "Yaz", ar: "الصيف", range: { en: "Jun–Aug", ka: "ივნ–აგვ" } },
  autumn: { months: [9, 10, 11], en: "Autumn", ka: "შემოდგომა", ru: "Осень", tr: "Sonbahar", ar: "الخريف", range: { en: "Sep–Nov", ka: "სექ–ნოე" } },
};

// Main routes that are not route pages yet: in the table from the start,
// without prices, for the owner to fill in. Until then they are estimated.
export const EXTRA_MAIN_ROUTES = [
  { from: "tbilisi_airport", to: "kutaisi_city" },
  { from: "tbilisi_airport", to: "borjomi" },
  { from: "tbilisi_airport", to: "sighnaghi" },
  { from: "tbilisi_airport", to: "telavi" },
  { from: "tbilisi_airport", to: "mestia" },
  { from: "kutaisi_airport", to: "tbilisi_airport" },
];

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

export function cleanFares(src) {
  const out = {};
  for (const k of FARE_KEYS) out[k] = num(src?.[k]);
  return out;
}

// [[sedan, minivan, jeep, sprinter] × 4 seasons] → { winter: Fares, … }
const fromRows = (rows) =>
  Object.fromEntries(SEASON_KEYS.map((s, i) => [s, cleanFares(Object.fromEntries(PRICE_VEHICLE_KEYS.map((k, j) => [k, rows?.[i]?.[j]])))]));

export function hasAnyFare(fares) {
  return PRICE_VEHICLE_KEYS.some((k) => fares?.[k] != null);
}

/** The seasonal questionnaire's prices and rules (./seasonalPriceList.js). */
export function defaultTransferPrices() {
  const routes = {};
  for (const [slug, rows] of Object.entries(SEASONAL_ROUTE_PRICES)) routes[slug] = { note: "", seasons: fromRows(rows) };
  const extra = (r) => SEASONAL_EXTRA_PRICES.find((x) => (x.from === r.from && x.to === r.to) || (x.from === r.to && x.to === r.from));
  return {
    model: TRANSFER_PRICES_MODEL,
    city: fromRows(SEASONAL_CITY_PRICES),
    routes,
    custom: EXTRA_MAIN_ROUTES.map((r) => ({ ...r, note: "", seasons: fromRows(extra(r)?.seasons) })),
    rules: normalizeRules(SEASONAL_DEFAULT_RULES),
  };
}

const posNum = (v, max = 100000) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : null;
};
const vehicleNums = (v, max) => {
  if (!v || typeof v !== "object") return null;
  const out = Object.fromEntries(PRICE_VEHICLE_KEYS.map((k) => [k, posNum(v[k], max)]));
  return Object.values(out).some((x) => x != null) ? out : null;
};
const text = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const CITY_RADIUS_IDS = ["tbilisi_city", "batumi_city", "kutaisi_city"];
const cityRadius = (v) => {
  if (v && typeof v === "object") {
    const out = Object.fromEntries(CITY_RADIUS_IDS.map((id) => [id, posNum(v[id], 60)]).filter(([, n]) => n != null));
    return Object.keys(out).length ? out : null;
  }
  return posNum(v, 60);
};

/** The owner's city radius (km) for one city id, or null. */
export function cityRadiusKmFor(rules, id) {
  const r = rules?.cityRadiusKm;
  if (!r || !CITY_RADIUS_IDS.includes(id)) return null;
  return typeof r === "object" ? r[id] ?? null : r;
}

/**
 * The owner's pricing rules (seasonal questionnaire, section R):
 *   cityRadiusKm      km from a city centre that still count as the city
 *                     (a number, or per city: { tbilisi_city, batumi_city, kutaisi_city })
 *   outsideKmRate     ₾ per km beyond that, per vehicle (added to the city's route price)
 *   minFare           lowest price of any trip, per vehicle
 *   returnDiscountPct, waitingPerHour, returnWaitingFree, dayRate (per vehicle), dayKm, holidays (text)
 *   bigGroup          "sum" | "discount" | "manager"
 *   aiConfirm         "always" | "limit" | "never"; aiConfirmLimit ₾
 */
export function normalizeRules(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const out = {
    cityRadiusKm: cityRadius(r.cityRadiusKm),
    outsideKmRate: vehicleNums(r.outsideKmRate, 50),
    minFare: vehicleNums(r.minFare, 5000),
    returnDiscountPct: posNum(r.returnDiscountPct, 90),
    waitingPerHour: posNum(r.waitingPerHour, 1000),
    returnWaitingFree: r.returnWaitingFree === true ? true : null,
    dayRate: vehicleNums(r.dayRate, 20000),
    dayKm: text(r.dayKm),
    holidays: text(r.holidays),
    bigGroup: ["sum", "discount", "manager"].includes(r.bigGroup) ? r.bigGroup : null,
    aiConfirm: ["always", "limit", "never"].includes(r.aiConfirm) ? r.aiConfirm : null,
    aiConfirmLimit: posNum(r.aiConfirmLimit, 100000),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v != null));
}

const cleanSeasons = (src, fallback) =>
  Object.fromEntries(SEASON_KEYS.map((s) => [s, cleanFares(src?.[s] ?? fallback?.[s])]));

// Routes that got a page after prices could already be saved (2026-12-22). In
// a table saved before that, the owner's prices for them are under "custom".
const PAGES_ADDED_LATER = {
  "kutaisi-airport-to-gudauri": ["gudauri", "kutaisi_airport"],
  "kutaisi-airport-to-kazbegi": ["kazbegi", "kutaisi_airport"],
  "kutaisi-airport-to-borjomi": ["borjomi", "kutaisi_airport"],
  "tbilisi-airport-to-bakuriani": ["bakuriani", "tbilisi_airport"],
  "tbilisi-to-kutaisi": ["kutaisi_city", "tbilisi_city"],
  "tbilisi-to-telavi": ["tbilisi_city", "telavi"],
  "tbilisi-to-mestia": ["mestia", "tbilisi_city"],
};

function savedCustomRoute(custom, slug) {
  const pair = PAGES_ADDED_LATER[slug]?.join("|");
  if (!pair || !Array.isArray(custom)) return null;
  return custom.find((r) => [String(r?.from || ""), String(r?.to || "")].sort().join("|") === pair) || null;
}

/**
 * A stored or edited table in a consistent shape. Anything that is not a
 * seasonal table (nothing saved yet) gives the defaults; route pages missing
 * from a saved table get their default prices.
 */
export function normalizeTransferPrices(raw) {
  const def = defaultTransferPrices();
  if (!raw || typeof raw !== "object" || raw.model !== TRANSFER_PRICES_MODEL) return def;
  const routes = {};
  for (const slug of Object.keys(def.routes)) {
    const r = raw.routes?.[slug];
    const moved = r ? null : savedCustomRoute(raw.custom, slug);
    routes[slug] = r || moved
      ? { note: String((r || moved).note || "").slice(0, 300), seasons: cleanSeasons((r || moved).seasons) }
      : def.routes[slug];
  }
  // A pair that has its own route page now is priced there only.
  const seen = new Set(Object.values(PAGES_ADDED_LATER).map((pair) => pair.join("|")));
  const custom = [];
  for (const r of Array.isArray(raw.custom) ? raw.custom : []) {
    const from = String(r?.from || "");
    const to = String(r?.to || "");
    const key = [from, to].sort().join("|");
    if (!from || !to || from === to || seen.has(key)) continue;
    seen.add(key);
    custom.push({ from, to, note: String(r.note || "").slice(0, 300), seasons: cleanSeasons(r.seasons) });
  }
  return { model: TRANSFER_PRICES_MODEL, city: cleanSeasons(raw.city, def.city), routes, custom, rules: normalizeRules(raw.rules) };
}

const MONTH_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tbilisi", month: "numeric" });

/** "winter" | "spring" | "summer" | "autumn" for a date ("YYYY-MM-DD", Date or empty = today). */
export function seasonOf(date) {
  let month = null;
  if (typeof date === "string") {
    const m = /^\d{4}-(\d{2})/.exec(date);
    if (m) month = Number(m[1]);
  } else if (date instanceof Date && !Number.isNaN(date.getTime())) {
    month = Number(MONTH_FMT.format(date));
  }
  if (!month) month = Number(MONTH_FMT.format(new Date()));
  return SEASON_KEYS.find((s) => SEASONS[s].months.includes(month)) || "winter";
}

export function seasonLabel(season, lang = "en") {
  const s = SEASONS[season];
  return s ? s[lang] || s.en : season;
}

// ── The live table ───────────────────────────────────────────────────────
let live = null;
let liveKey = "";
const flatBySeason = new Map();

/** Use this table from now on (server: after loading Firestore; browser: the page's prop). */
export function setTransferPrices(table) {
  const key = JSON.stringify(table ?? null);
  if (live && key === liveKey) return live;
  live = normalizeTransferPrices(table);
  liveKey = key;
  flatBySeason.clear();
  return live;
}

export function getTransferPrices() {
  if (!live) setTransferPrices(null);
  return live;
}

/**
 * One season of the live table, flat: { season, city, routes: { slug: Fares },
 * custom: [{ from, to, note, fares }] }. The same object until the table changes.
 */
export function pricesForSeason(season) {
  const s = SEASON_KEYS.includes(season) ? season : seasonOf();
  const table = getTransferPrices();
  if (flatBySeason.has(s)) return flatBySeason.get(s);
  const routes = {};
  for (const [slug, r] of Object.entries(table.routes)) routes[slug] = { ...r.seasons[s], note: r.note };
  const flat = {
    season: s,
    rules: table.rules,
    city: table.city[s],
    routes,
    custom: table.custom.map((r) => ({ from: r.from, to: r.to, note: r.note, fares: r.seasons[s] })),
  };
  flatBySeason.set(s, flat);
  return flat;
}

/** A short fingerprint of the live table (for caches that depend on prices). */
export function transferPricesVersion() {
  getTransferPrices();
  let h = 0;
  for (let i = 0; i < liveKey.length; i++) h = (h * 31 + liveKey.charCodeAt(i)) | 0;
  return `seasonal-${(h >>> 0).toString(36)}`;
}

const sameFares = (a, b) => FARE_KEYS.every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));

/**
 * Prices of one route for a prompt: one line when all seasons are equal,
 * else one per season. `faresText` formats one Fares object.
 */
export function seasonalFaresText(seasons, faresText) {
  const first = seasons[SEASON_KEYS[0]];
  if (SEASON_KEYS.every((s) => sameFares(seasons[s], first))) return `${faresText(first)} (all year)`;
  return SEASON_KEYS.map((s) => `${SEASONS[s].en} (${SEASONS[s].range.en}): ${hasAnyFare(seasons[s]) ? faresText(seasons[s]) : "price from a manager"}`).join("; ");
}

/** For a prompt: how seasons work, and which one is now. */
export function seasonRulesText() {
  const now = seasonOf();
  const list = SEASON_KEYS.map((s) => `${SEASONS[s].en} ${SEASONS[s].range.en}`).join(", ");
  return `- Transfer prices can depend on the season of the TRAVEL DATE: ${list}. Today is in ${SEASONS[now].en}. If the customer has not said when they travel and the prices differ by season, give the price for the season of their date or ask for the date.`;
}

/** May the assistant confirm this estimated price itself (owner's rule R10/R11)? */
export function aiMayConfirm(price) {
  const r = getTransferPrices().rules;
  if (r.aiConfirm === "always") return true;
  if (r.aiConfirm === "limit") return r.aiConfirmLimit != null && price != null && price <= r.aiConfirmLimit;
  return false;
}

const vehText = (v) =>
  PRICE_VEHICLE_KEYS.filter((k) => v?.[k] != null).map((k) => `${{ sedan: "sedan", minivan: "minivan", jeep: "4x4 SUV", sprinter: "Sprinter" }[k]} ${v[k]} ₾`).join(", ");

/** The owner's answered rules, for a prompt ("" when none are answered). */
export function ownerRulesText() {
  const r = getTransferPrices().rules;
  const lines = [];
  if (r.cityRadiusKm && typeof r.cityRadiusKm === "object") {
    const names = { tbilisi_city: "Tbilisi", batumi_city: "Batumi", kutaisi_city: "Kutaisi" };
    const parts = Object.entries(r.cityRadiusKm).map(([id, n]) => `${names[id]} ${n} km`);
    lines.push(`Distance from the city centre that still counts as the city (same price as the city): ${parts.join(", ")}.`);
  } else if (r.cityRadiusKm) lines.push(`Up to ${r.cityRadiusKm} km from a city centre counts as the city (same price as the city).`);
  if (r.outsideKmRate) lines.push(`Pickup or drop-off outside the city: the city's route price plus, per km beyond the city: ${vehText(r.outsideKmRate)} (already included in the prices computed for the places in this chat).`);
  if (r.minFare) lines.push(`Minimum price of any trip: ${vehText(r.minFare)}.`);
  if (r.returnDiscountPct) lines.push(`Return trip the same day: ${r.returnDiscountPct}% off the two one-way prices.`);
  if (r.returnWaitingFree) lines.push("Waiting during a same-day return trip is free: nothing is added for it.");
  else if (r.waitingPerHour) lines.push(`Waiting during a return trip: ${r.waitingPerHour} ₾ per hour.`);
  if (r.dayRate) lines.push(`Driver for a full day (8 hours): ${vehText(r.dayRate)}${r.dayKm ? `; km included / extra km: ${r.dayKm}` : ""}.`);
  if (r.holidays) lines.push(`Holidays: ${r.holidays}`);
  if (r.bigGroup === "sum") lines.push("A group that does not fit one vehicle: two vehicles, the two prices added up.");
  if (r.bigGroup === "discount") lines.push("A group that does not fit one vehicle: two vehicles, with a discount the team gives.");
  if (r.bigGroup === "manager") lines.push("A group that does not fit one vehicle: a manager decides the vehicles and the price (needsOperator).");
  if (r.aiConfirm === "always") lines.push("The owner lets you confirm estimated prices yourself (no manager needed for the price).");
  if (r.aiConfirm === "limit" && r.aiConfirmLimit) lines.push(`The owner lets you confirm an estimated price yourself when it is at most ${r.aiConfirmLimit} ₾; above that the team confirms it.`);
  if (!lines.length) return "";
  return ["## Owner's transfer pricing rules (these replace the general rules where they differ)", ...lines.map((l) => `- ${l}`)].join("\n");
}
