import { test } from "node:test";
import assert from "node:assert/strict";

import { SEASONAL_QUESTIONNAIRE, seasonalAnswersToTable } from "../../seasonalQuestionnaire.js";
import { ROUTE_PAGES } from "../../transfers/routePages.js";
import { EXTRA_MAIN_ROUTES, normalizeTransferPrices } from "../../transfers/seasonalPrices.js";

const all = SEASONAL_QUESTIONNAIRE.sections.flatMap((s: any) => s.groups.flatMap((g: any) => g.questions));
const questions = all.filter((q: any) => q.id.startsWith("S-"));

test("seasonal questionnaire: one 4 seasons × 4 vehicles table per route, Batumi city included", () => {
  assert.equal(questions.length, ROUTE_PAGES.length + EXTRA_MAIN_ROUTES.length + 1);
  assert.equal(new Set(questions.map((q: any) => q.id)).size, questions.length);
  for (const q of questions) {
    assert.equal(q.type, "table");
    assert.equal(q.rows.length, 4);
    assert.deepEqual(q.columns.slice(1), ["სედანი ₾", "მინივენი ₾", "ჯიპი / SUV ₾", "სპრინტერი ₾"]);
  }
  assert.ok(questions.some((q: any) => q.id === "S-tbilisi-airport-to-tbilisi"));
  assert.equal(all.length - questions.length, 11); // the rules section
});

test("seasonal answers fill only the cells that were given", () => {
  const row = (sedan: string, minivan = "") => ({ "სედანი ₾": sedan, "მინივენი ₾": minivan });
  const answers = {
    "S-tbilisi-airport-to-gudauri": { status: "answered", value: [row("320", "400"), row("260"), row("240 ₾"), row("")] },
    "S-kutaisi_airport--gudauri": { status: "answered", value: [row("600"), row("550"), row("550"), row("560")] },
    "S-batumi-to-tbilisi": { status: "unknown", value: [row("1")] },
  };
  const { table, cells }: any = seasonalAnswersToTable(answers, null);
  assert.equal(cells, 8);
  const g = table.routes["tbilisi-airport-to-gudauri"].seasons;
  assert.equal(g.winter.sedan, 320);
  assert.equal(g.winter.minivan, 400);
  assert.equal(g.spring.minivan, 300); // empty cell keeps the old price
  assert.equal(g.summer.sedan, 240);
  assert.equal(g.autumn.sedan, 250);
  assert.equal(table.routes["batumi-to-tbilisi"].seasons.winter.sedan, 450); // "unknown" is not applied
  // Answered as an extra route, before it had a route page.
  assert.equal(table.routes["kutaisi-airport-to-gudauri"].seasons.autumn.sedan, 560);
});

test("prices saved for an extra route move to its new route page", () => {
  const seasons = Object.fromEntries(["winter", "spring", "summer", "autumn"].map((s) => [s, { sedan: 777 }]));
  const saved = { model: "seasonal-2", routes: {}, custom: [{ from: "gudauri", to: "kutaisi_airport", note: "n", seasons }] };
  const t: any = normalizeTransferPrices(saved);
  assert.equal(t.routes["kutaisi-airport-to-gudauri"].seasons.summer.sedan, 777);
  assert.equal(t.custom.length, 0);
  // Saving the normalized table again keeps them there.
  assert.equal((normalizeTransferPrices(t) as any).routes["kutaisi-airport-to-gudauri"].seasons.summer.sedan, 777);
});

test("rules: outside-city km, minimum price and AI confirmation reach the quote and the prompt", async () => {
  const sp: any = await import("../../transfers/seasonalPrices.js");
  const { quoteTransfer } = await import("../../transfers/transferQuote.js");
  const { tripPricesText } = await import("../../transfers/tripEstimate.js");
  const one = (label: string, v: string) => [{ "": label, "სედანი ₾": v, "მინივენი ₾": v, "ჯიპი / SUV ₾": v, "სპრინტერი ₾": v }];
  const answers = {
    R01: { status: "answered", value: "10" },
    R02: { status: "answered", value: one("₾ / კმ", "2") },
    R03: { status: "answered", value: one("მინიმუმი ₾", "60") },
    R10: { status: "answered", value: "კი, ყოველთვის" },
  };
  const { table }: any = seasonalAnswersToTable(answers, null);
  assert.equal(table.rules.cityRadiusKm, 10);
  assert.equal(table.rules.outsideKmRate.sedan, 2);
  sp.setTransferPrices(table);
  try {
    // Mtskheta, ~20 km from central Tbilisi: Tbilisi Airport → Tbilisi price + extra km × 2 ₾.
    const q: any = quoteTransfer({ id: "tbilisi_airport" }, { lat: 41.8456, lng: 44.7208 });
    assert.equal(q.kind, "fixed");
    assert.ok(q.fares.minivan > 150, String(q.fares.minivan));
    assert.match(sp.ownerRulesText(), /Minimum price of any trip: sedan 60 ₾/);
    assert.equal(sp.aiMayConfirm(900), true);
    assert.match(tripPricesText(["Batumi to Vardzia"]), /confirm this price yourself|listed price/);
  } finally {
    sp.setTransferPrices(null);
  }
});
