/**
 * The seasonal transfer price questionnaire: for every route, the price of
 * each vehicle in each season, e.g. "Tbilisi Airport → Tbilisi, spring,
 * sedan". Filled in on /pricing-form/<token> like the main questionnaire
 * (server/pricingQuestionnaire.js, key "pricing_questionnaire_seasonal");
 * the admin panel turns the answers into the transfer price table
 * (seasonalPrices.js, settings/transfer_prices).
 *
 * One question per route: a table, rows = the four seasons, columns = the
 * four vehicles. Built from the route pages and the extra main routes, so
 * every route the site prices is asked about.
 */

import { ROUTE_PAGES } from "./transfers/routePages";
import { LOCATION_BY_ID } from "./transfers/routeCalculator";
import { EXTRA_MAIN_ROUTES, PRICE_VEHICLE_KEYS, SEASONS, SEASON_KEYS, defaultTransferPrices, normalizeTransferPrices } from "./transfers/seasonalPrices";

export const SEASONAL_QUESTIONNAIRE_KEY = "pricing_questionnaire_seasonal";

const SEASON_COL = "სეზონი";
const VEHICLE_COLS = { sedan: "სედანი ₾", minivan: "მინივენი ₾", jeep: "ჯიპი / SUV ₾", sprinter: "სპრინტერი ₾" };
const COLUMNS = [SEASON_COL, ...PRICE_VEHICLE_KEYS.map((k) => VEHICLE_COLS[k])];
const ROWS = SEASON_KEYS.map((s) => ({ [SEASON_COL]: `${SEASONS[s].ka} (${SEASONS[s].range.ka})` }));

const name = (id) => LOCATION_BY_ID[id]?.names?.ka || id;

// The site's default prices of a route ({ winter: Fares, … }), as a note.
function currentText(seasons) {
  if (!seasons || !SEASON_KEYS.some((s) => PRICE_VEHICLE_KEYS.some((k) => seasons[s]?.[k] != null))) return "ამ მარშრუტს ფასი ჯერ არ აქვს (საიტი სავარაუდოდ ითვლის).";
  const row = (p) => PRICE_VEHICLE_KEYS.map((k) => `${VEHICLE_COLS[k].replace(" ₾", "")} ${p?.[k] != null ? `${p[k]} ₾` : "—"}`).join(", ");
  return `ახლანდელი ფასი: ${SEASON_KEYS.map((s) => `${SEASONS[s].ka}: ${row(seasons[s])}`).join("; ")}.`;
}

function question(id, label, prices) {
  return {
    id,
    text: `${label}: ფასი თითოეულ სეზონზე და მანქანაზე (ერთ მანქანაზე, ცალმხრივი, ₾)`,
    type: "table",
    required: true,
    columns: COLUMNS,
    rows: ROWS,
    fixedRows: true,
    numeric: true,
    note: currentText(prices),
  };
}

// Rules (section "წესები"): what the assistant needs to price any trip,
// not only the listed routes. Short on purpose. Saved into table.rules.
const ONE_ROW = (label) => ({
  type: "table",
  columns: ["", ...PRICE_VEHICLE_KEYS.map((k) => VEHICLE_COLS[k])],
  rows: [{ "": label }],
  fixedRows: true,
  numeric: true,
});
const RULE_QUESTIONS = [
  { id: "R01", text: "ქალაქის საზღვარი: ცენტრიდან რამდენ კმ-მდე ითვლება ქალაქად (თბილისი, ბათუმი, ქუთაისი)?", type: "number", required: true, example: "10" },
  { id: "R02", text: "ქალაქის გარეთ აყვანა ან ჩასვლა: დამატებითი ფასი ყოველ კმ-ზე ქალაქის საზღვრიდან", ...ONE_ROW("₾ / კმ"), required: true, note: "მაგ. თბილისის აეროპორტი → მცხეთა = აეროპორტი–თბილისის ფასი + დამატებითი კმ × ეს ფასი." },
  { id: "R03", text: "მინიმალური ფასი ნებისმიერ მგზავრობაზე", ...ONE_ROW("მინიმუმი ₾"), required: true },
  { id: "R04", text: "ორმხრივი მგზავრობა იმავე დღეს: ფასდაკლება ორ ცალმხრივ ფასზე", type: "percent", required: true, example: "15" },
  { id: "R05", text: "ორმხრივის დროს ლოდინი: ფასი 1 საათზე", type: "money", required: true, example: "40" },
  { id: "R06", text: "მძღოლი მთელი დღით (8 საათი): ფასი", ...ONE_ROW("დღის ფასი ₾"), required: true },
  { id: "R07", text: "დღის ფასში რამდენი კმ შედის და რა ღირს ზედმეტი კმ?", type: "text", required: true, example: "200 კმ, ზედმეტი 1.5 ₾/კმ" },
  { id: "R08", text: "დღესასწაულებზე ფასი იცვლება? რომელ დღეებში და რამდენით?", type: "text", required: true, example: "31 დეკ – 2 იან: +20%" },
  { id: "R09", text: "ჯგუფი ერთ მანქანაში არ ეტევა: როგორ ითვლება?", type: "select", required: true, options: ["ორი მანქანის ფასი ჯამში", "ორი მანქანა, ფასდაკლებით", "მენეჯერი წყვეტს"] },
  { id: "R10", text: "სიაში არარსებულ მარშრუტზე სავარაუდო ფასს AI ასისტენტი თავად ადასტურებს?", type: "select", required: true, options: ["კი, ყოველთვის", "კი, თუ ფასი ლიმიტამდეა", "არა, მენეჯერი ადასტურებს"] },
  { id: "R11", text: "თუ ლიმიტით: მაქსიმუმ რა ფასამდე ადასტურებს AI თავად?", type: "money", required: false, example: "500" },
];

// Question id of a route: S-<slug> for a route page, S-<from>--<to> otherwise.
const pageId = (slug) => `S-${slug}`;
const pairId = (from, to) => `S-${from}--${to}`;

const ORIGINS = [
  { key: "batumi", title: "ბათუმი. მარშრუტები ბათუმიდან და ბათუმის აეროპორტიდან", ids: ["batumi_city", "batumi_airport"] },
  { key: "tbs", title: "თბილისის აეროპორტი. მარშრუტები თბილისის აეროპორტიდან", ids: ["tbilisi_airport"] },
  { key: "tbilisi", title: "თბილისი. მარშრუტები თბილისიდან", ids: ["tbilisi_city"] },
  { key: "kut", title: "ქუთაისის აეროპორტი. მარშრუტები ქუთაისის აეროპორტიდან", ids: ["kutaisi_airport"] },
];

function buildQuestionnaire() {
  const def = defaultTransferPrices();
  const extra = (r) => def.custom.find((c) => c.from === r.from && c.to === r.to)?.seasons;
  const routes = [
    ...ROUTE_PAGES.map((r) => ({ id: pageId(r.slug), from: r.from, to: r.to, prices: def.routes[r.slug]?.seasons })),
    ...EXTRA_MAIN_ROUTES.map((r) => ({ id: pairId(r.from, r.to), from: r.from, to: r.to, prices: extra(r) })),
  ];
  const sections = ORIGINS.map((o) => ({
    id: o.key.toUpperCase(),
    title: o.title,
    intro: "ყველა ფასი ერთ მანქანაზეა, ლარში, ერთი მიმართულებით (უკან იგივე ფასი). თუ ფასი ყველა სეზონში ერთია, ოთხივე რიგში ერთი და იგივე ჩაწერეთ. თუ რომელიმე მანქანით ამ მარშრუტზე არ მუშაობთ, უჯრა ცარიელი დატოვეთ.",
    groups: [
      {
        title: o.title.split(". ")[1],
        questions: [
          ...(o.key === "batumi" ? [question("S-batumi-city", "ბათუმის შიგნით (10–15 კმ)", def.city)] : []),
          ...routes
            .filter((r) => o.ids.includes(r.from))
            .map((r) => question(r.id, `${name(r.from)} → ${name(r.to)}`, r.prices)),
        ],
      },
    ],
  }));
  sections.push({
    id: "R",
    title: "წესები. ნებისმიერი ტრანსფერის ფასისთვის",
    intro: "ამ პასუხებით AI ასისტენტი და კალკულატორი ითვლის ფასს იმ მგზავრობაზეც, რომელიც ზემოთ სიაში არ არის.",
    groups: [{ title: "ფასის წესები", questions: RULE_QUESTIONS }],
  });
  return {
    version: "seasonal-1.1",
    title: "ტრანსფერის სეზონური ფასების კითხვარი",
    lead: "ყველა მარშრუტზე ჩაწერეთ ფასი ოთხივე სეზონზე (ზამთარი, გაზაფხული, ზაფხული, შემოდგომა) და ოთხივე მანქანაზე (სედანი, მინივენი, ჯიპი, სპრინტერი). ყოველი პასუხი ავტომატურად ინახება, შეგიძლიათ დახუროთ და მოგვიანებით გააგრძელოთ.",
    sections,
  };
}

export const SEASONAL_QUESTIONNAIRE = buildQuestionnaire();

/**
 * The answers as the transfer price table: every filled cell overwrites the
 * same cell of `base` (the saved table); empty cells keep it. Returns
 * { table, cells } where cells is how many prices came from the answers.
 */
export function seasonalAnswersToTable(answers = {}, base = null) {
  const table = normalizeTransferPrices(base);
  const byId = new Map();
  byId.set("S-batumi-city", table.city);
  for (const r of ROUTE_PAGES) if (table.routes[r.slug]) byId.set(pageId(r.slug), table.routes[r.slug].seasons);
  for (const r of EXTRA_MAIN_ROUTES) {
    let entry = table.custom.find((c) => (c.from === r.from && c.to === r.to) || (c.from === r.to && c.to === r.from));
    if (!entry) {
      const empty = { sedan: null, minivan: null, minivan7: null, jeep: null, sprinter: null };
      entry = { from: r.from, to: r.to, note: "", seasons: Object.fromEntries(SEASON_KEYS.map((s) => [s, { ...empty }])) };
      table.custom.push(entry);
    }
    byId.set(pairId(r.from, r.to), entry.seasons);
  }
  // Answers given before a route got its own page are under its pair id.
  const oldId = new Map(ROUTE_PAGES.map((r) => [pageId(r.slug), pairId(r.from, r.to)]));
  let cells = 0;
  for (const [id, seasons] of byId) {
    const a = answers[id] ?? answers[oldId.get(id)];
    if (a?.status !== "answered" || !Array.isArray(a.value)) continue;
    SEASON_KEYS.forEach((s, i) => {
      const row = a.value[i] || {};
      for (const k of PRICE_VEHICLE_KEYS) {
        const n = Number(String(row[VEHICLE_COLS[k]] ?? "").replace(/[^\d.]/g, ""));
        if (n > 0) {
          seasons[s] = { ...seasons[s], [k]: Math.round(n) };
          cells++;
        }
      }
    });
  }
  const rules = rulesFromAnswers(answers, table.rules);
  cells += rules.count;
  return { table: normalizeTransferPrices({ ...table, rules: rules.rules }), cells };
}

const toNum = (v) => {
  const n = Number(String(v ?? "").replace(",", ".").replace(/[^\d.]/g, ""));
  return n > 0 ? n : null;
};

// The answered rules over the saved ones.
function rulesFromAnswers(answers, base = {}) {
  const rules = { ...base };
  let count = 0;
  const got = (id) => (answers[id]?.status === "answered" ? answers[id].value : null);
  const set = (key, value) => {
    if (value == null || value === "" || (typeof value === "object" && !Object.values(value).some((x) => x != null))) return;
    rules[key] = value;
    count++;
  };
  const vehicles = (id) => {
    const row = Array.isArray(got(id)) ? got(id)[0] || {} : null;
    return row ? Object.fromEntries(PRICE_VEHICLE_KEYS.map((k) => [k, toNum(row[VEHICLE_COLS[k]])])) : null;
  };
  set("cityRadiusKm", toNum(got("R01")));
  set("outsideKmRate", vehicles("R02"));
  set("minFare", vehicles("R03"));
  set("returnDiscountPct", toNum(got("R04")));
  set("waitingPerHour", toNum(got("R05")));
  set("dayRate", vehicles("R06"));
  set("dayKm", got("R07") ? String(got("R07")) : null);
  set("holidays", got("R08") ? String(got("R08")) : null);
  const group = { "ორი მანქანის ფასი ჯამში": "sum", "ორი მანქანა, ფასდაკლებით": "discount", "მენეჯერი წყვეტს": "manager" }[got("R09")];
  set("bigGroup", group || null);
  const ai = { "კი, ყოველთვის": "always", "კი, თუ ფასი ლიმიტამდეა": "limit", "არა, მენეჯერი ადასტურებს": "never" }[got("R10")];
  set("aiConfirm", ai || null);
  set("aiConfirmLimit", toNum(got("R11")));
  return { rules, count };
}
