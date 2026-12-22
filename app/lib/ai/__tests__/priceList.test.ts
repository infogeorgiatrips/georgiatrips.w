import { test } from "node:test";
import assert from "node:assert/strict";

import { routeFaresText, transferRulesText } from "../../transfers/priceList.js";
import { SEASONAL_ROUTE_PRICES, SEASONAL_EXTRA_PRICES } from "../../transfers/seasonalPriceList.js";
import { EXTRA_MAIN_ROUTES, defaultTransferPrices, ownerRulesText, pricesForSeason } from "../../transfers/seasonalPrices.js";
import { ROUTE_PAGES } from "../../transfers/routePages.js";
import { extractAmounts, validateReply } from "../validator.ts";

test("price list: every route page and main route has four seasons of prices", () => {
  for (const route of ROUTE_PAGES) {
    const rows = (SEASONAL_ROUTE_PRICES as Record<string, number[][]>)[route.slug];
    assert.ok(rows, route.slug);
    assert.equal(rows.length, 4, route.slug);
    for (const row of rows) assert.ok(row.every((v) => v > 0), route.slug);
  }
  for (const r of EXTRA_MAIN_ROUTES) assert.ok(SEASONAL_EXTRA_PRICES.some((x) => x.from === r.from && x.to === r.to), `${r.from}→${r.to}`);
  const t: any = defaultTransferPrices();
  assert.deepEqual(t.routes["batumi-to-tbilisi"].seasons.summer, { sedan: 550, minivan: 700, minivan7: null, jeep: 750, sprinter: 1300 });
  assert.deepEqual(t.city.winter, { sedan: 50, minivan: 70, minivan7: null, jeep: 120, sprinter: 130 });
});

test("price list: the owner's rules reach the prompt", () => {
  const text = ownerRulesText();
  assert.match(text, /Tbilisi 15 km, Batumi 7 km, Kutaisi 10 km/);
  assert.match(text, /10% off/);
  assert.match(text, /Waiting during a same-day return trip is free/);
  assert.match(text, /Minimum price of any trip: sedan 50 ₾/);
  assert.match(text, /confirm estimated prices yourself/);
  assert.match(transferRulesText(), /Holidays: the same prices/);
});

test("price list: a reply with a listed price passes, a formula price does not", () => {
  const spring = pricesForSeason("spring").routes["batumi-to-tbilisi"];
  const sources = [routeFaresText(spring), transferRulesText()];
  assert.deepEqual(extractAmounts(routeFaresText(spring)).sort((a, b) => a - b), [500, 650, 700, 1200]);
  const reply = (text: string) => ({ language: "en", reply: text, intent: "transfer_price" as const, needsOperator: false });
  assert.equal(validateReply(reply("A sedan Batumi → Tbilisi is 500 ₾ per vehicle."), sources).ok, true);
  assert.equal(validateReply(reply("An extra stop is 25 ₾."), sources).ok, true);
  assert.equal(validateReply(reply("A sedan is about 450 ₾."), sources).ok, false);
});
