import { test } from "node:test";
import assert from "node:assert/strict";

import { quoteTransfer } from "../../transfers/transferQuote.js";
import { TRANSFER_LOCATIONS } from "../../transfers/routeCalculator.js";
import { SEASON_KEYS } from "../../transfers/seasonalPrices.js";

// The prices must make sense next to each other, on every pair of places.
const IDS = TRANSFER_LOCATIONS.map((l) => l.id);
const VEHICLES = ["sedan", "minivan", "jeep", "sprinter"];
const quote = (a: any, b: any, season: string): any => quoteTransfer(typeof a === "string" ? { id: a } : a, typeof b === "string" ? { id: b } : b, { season });
const TWINS = [["batumi_airport", "batumi_city"], ["tbilisi_airport", "tbilisi_city"], ["kutaisi_airport", "kutaisi_city"]];

test("logic: Batumi Airport → Mestia costs the same as Batumi → Mestia, both ways", () => {
  for (const s of SEASON_KEYS) {
    const listed = { sedan: 600, minivan: 700, jeep: 800, sprinter: 1000 };
    assert.deepEqual(quote("batumi_airport", "mestia", s).fares, listed);
    assert.deepEqual(quote("mestia", "batumi_airport", s).fares, listed);
    assert.deepEqual(quote("mestia", "batumi_city", s).fares, listed);
  }
});

test("logic: every pair has all prices, the same both ways; a bigger vehicle never costs less in an estimate", () => {
  for (const s of SEASON_KEYS) {
    for (const a of IDS) {
      for (const b of IDS) {
        if (a === b) continue;
        const q = quote(a, b, s);
        const name = `${a} → ${b}, ${s}`;
        for (const v of VEHICLES) assert.ok(q.fares[v] > 0, name);
        assert.deepEqual(q.fares, quote(b, a, s).fares, name);
        if (q.kind === "estimate") for (let i = 1; i < 4; i++) assert.ok(q.fares[VEHICLES[i]] >= q.fares[VEHICLES[i - 1]], name);
      }
    }
  }
});

test("logic: an airport costs the same as its city, unless the owner listed both", () => {
  for (const s of SEASON_KEYS) {
    for (const [air, city] of TWINS) {
      for (const b of IDS) {
        if (b === air || b === city || b === "sarpi") continue;
        const qa = quote(air, b, s);
        const qc = quote(city, b, s);
        if (qa.kind === "fixed" && qc.kind === "fixed" && qa.slug !== qc.slug) continue;
        if (Math.min(qa.distanceKm ?? 99, qc.distanceKm ?? 99) < 40) continue;
        for (const v of VEHICLES) assert.equal(qa.fares[v], qc.fares[v], `${air}/${city} → ${b}, ${s}, ${v}`);
      }
    }
  }
});

test("logic: a place next to a listed one costs about the same; further on never less", () => {
  for (const s of SEASON_KEYS) {
    for (const v of VEHICLES) {
      // 9 km north of Batumi, outside the city radius.
      const near = quote({ lat: 41.7, lng: 41.7 }, "mestia", s).fares[v];
      const batumi = quote("batumi_city", "mestia", s).fares[v];
      assert.ok(Math.abs(near - batumi) <= batumi * 0.1, `${v} ${near} ${batumi}`);
      // Ushguli is past Mestia; Kobuleti is on the way from Batumi to Tbilisi.
      assert.ok(quote("batumi_city", { lat: 42.9152, lng: 43.0115 }, s).fares[v] >= batumi);
      assert.ok(quote("kobuleti", "tbilisi_city", s).fares[v] <= quote("batumi_city", "tbilisi_city", s).fares[v]);
    }
  }
});
