import { test } from "node:test";
import assert from "node:assert/strict";

import { quoteTransfer } from "../../transfers/transferQuote.js";
import { findPlaces, tripPricesText } from "../../transfers/tripEstimate.js";
import { extractAmounts } from "../validator.ts";

const id = (x: string) => ({ id: x });
type Fares = Record<string, number | null>;
const fares = (q: any): Fares => (q?.fares || {}) as Fares;

test("quote: a listed route gives the owner's price, both ways, hotels snapped to the city", () => {
  const q = quoteTransfer(id("batumi_city"), id("tbilisi_city"), { date: "2027-04-10" });
  assert.equal(q?.kind, "fixed");
  assert.deepEqual(q?.fares, { sedan: 500, minivan: 650, jeep: 700, sprinter: 1200 });
  assert.equal(fares(quoteTransfer(id("tbilisi_city"), id("batumi_city"), { date: "2027-07-10" })).sedan, 550);
  assert.equal(fares(quoteTransfer(id("tbilisi_city"), id("batumi_city"), { date: "2027-01-10" })).sprinter, 1100);
  assert.equal(quoteTransfer({ lat: 41.645, lng: 41.62 }, id("tbilisi_city"))?.kind, "fixed");
});

test("quote: inside Batumi is the city price", () => {
  const q = quoteTransfer({ lat: 41.645, lng: 41.62 }, { lat: 41.63, lng: 41.6 }, { date: "2027-07-01" });
  assert.equal(q?.kind, "fixed");
  assert.equal(fares(q).sedan, 60);
  assert.equal(fares(quoteTransfer({ lat: 41.645, lng: 41.62 }, { lat: 41.63, lng: 41.6 }, { date: "2027-01-01" })).jeep, 120);
});

test("quote: the owner's \"same as\" routes and the seasonal extra routes are fixed prices", () => {
  // Tbilisi → Kutaisi = Tbilisi Airport → Kutaisi; Kutaisi Airport → Tbilisi Airport too.
  assert.deepEqual(fares(quoteTransfer(id("tbilisi_city"), id("kutaisi_city"), { date: "2027-07-01" })), { sedan: 400, minivan: 500, jeep: 500, sprinter: 800 });
  assert.equal(fares(quoteTransfer(id("kutaisi_airport"), id("tbilisi_airport"), { date: "2027-03-01" })).sedan, 350);
  const g = quoteTransfer(id("kutaisi_airport"), id("gudauri"), { date: "2027-07-01" });
  assert.equal(g?.kind, "fixed");
  assert.equal(fares(g).sprinter, 1000);
  assert.deepEqual(fares(quoteTransfer(id("tbilisi_city"), id("sighnaghi"))), { sedan: 300, minivan: 400, jeep: 400, sprinter: 700 });
});

test("quote: an unlisted route is estimated from the list, in line with nearby listed prices", () => {
  const q = quoteTransfer(id("kutaisi_airport"), id("kobuleti"));
  assert.equal(q?.kind, "estimate");
  // Near Batumi → Kutaisi Airport (sedan 250–300 ₾), a shorter drive.
  assert.ok((fares(q).sedan ?? 0) >= 100 && (fares(q).sedan ?? 0) <= 300, String(fares(q).sedan));
  const f = fares(q);
  for (const v of ["sedan", "minivan", "jeep", "sprinter"]) assert.equal((f[v] ?? 1) % 10, 0);
  assert.ok((f.sedan ?? 0) < (f.minivan ?? 0));
});

test("quote: Tusheti goes to a manager, Abkhazia is not served", () => {
  assert.equal(quoteTransfer(id("tbilisi_city"), { lat: 42.3709, lng: 45.6331 })?.kind, "operator");
  assert.equal(quoteTransfer(id("batumi_city"), { lat: 43.0, lng: 41.02 })?.kind, "not_served");
});

test("trip prices: places found in Georgian and Russian, with case endings", () => {
  assert.deepEqual(findPlaces("რა ღირს ტრანსფერი ბათუმიდან ვარძიამდე?").map((p: any) => p.name), ["Batumi", "Vardzia"]);
  assert.deepEqual(findPlaces("Сколько стоит трансфер из Батуми в Вардзию?").map((p: any) => p.name), ["Batumi", "Vardzia"]);
  assert.deepEqual(findPlaces("from Kutaisi airport to Gudauri").map((p: any) => p.name), ["Kutaisi Airport (KUT)", "Gudauri"]);
});

test("trip prices: the estimate's amounts are in the text the reply check reads", () => {
  const text = tripPricesText(["Batumi to Vardzia, how much?"]);
  assert.match(text, /not a listed route/);
  assert.match(text, /confirm this price yourself/);
  const q = quoteTransfer(id("batumi_city"), { lat: 41.3811, lng: 43.2841 });
  assert.ok(extractAmounts(text).includes(fares(q).minivan as number));
  assert.equal(tripPricesText(["Hello, do you have tours?"]), "");
});

test("quote: seasonal prices follow the trip date; routes added in the admin are fixed prices", async () => {
  const sp: any = await import("../../transfers/seasonalPrices.js");
  const table = sp.defaultTransferPrices();
  table.routes["tbilisi-airport-to-gudauri"].seasons.winter.sedan = 320;
  table.custom = [{ from: "kutaisi_airport", to: "sighnaghi", note: "", seasons: Object.fromEntries(sp.SEASON_KEYS.map((s: string) => [s, { sedan: 600, minivan: 700, jeep: 800, sprinter: 1000 }])) }];
  sp.setTransferPrices(table);
  try {
    assert.equal(fares(quoteTransfer(id("tbilisi_airport"), id("gudauri"), { date: "2027-01-15" })).sedan, 320);
    assert.equal(fares(quoteTransfer(id("gudauri"), id("tbilisi_airport"), { date: "2027-07-15" })).sedan, 270);
    assert.equal(quoteTransfer(id("tbilisi_airport"), id("gudauri"), { date: "2027-01-15" })?.season, "winter");
    const q = quoteTransfer(id("sighnaghi"), id("kutaisi_airport"));
    assert.equal(q?.kind, "fixed");
    assert.equal(fares(q).sedan, 600);
    assert.equal(sp.seasonOf("2027-04-01"), "spring");
    assert.equal(sp.seasonOf("2026-12-01"), "winter");
  } finally {
    sp.setTransferPrices(null);
  }
});

test("a hotel by its name, and an airport next to its own city", () => {
  const names = (t: string) => findPlaces(t).map((p: any) => p.name);
  const airportToCity = ["Batumi Airport (BUS)", "Batumi"];
  assert.deepEqual(names("from Batumi airport to Alliance Palace"), airportToCity);
  assert.deepEqual(names("ბათუმის აეროპორტიდან ალიანს პალასში"), airportToCity);
  assert.deepEqual(names("из аэропорта Батуми в отель Орби Сити"), airportToCity);
  assert.deepEqual(names("Batumi airport to Batumi"), airportToCity);
  assert.deepEqual(names("Kutaisi airport to Orbi City"), ["Kutaisi Airport (KUT)", "Batumi"]);
  for (const t of ["Good morning, do you have a private tour for a big group?", "We want to see the old town and black sea", "green house coffee, thank you very much"]) assert.deepEqual(names(t), []);
  assert.match(tripPricesText(["from Batumi airport to my hotel"]), /sedan \(up to 3 passengers\) 50/);
  assert.equal(tripPricesText(["from Kutaisi airport to my hotel"]), "");
});
