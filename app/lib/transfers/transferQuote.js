/**
 * Transfer prices for any two points, from the owner's price list
 * (./priceList.js) — the one pricing used by the calculator, the route
 * pages, the booking check and the assistants.
 *
 *   1. A route in the price list (either direction): its fixed price.
 *      Both ends are "snapped" to the list's places, so a hotel in Batumi
 *      counts as Batumi.
 *   2. Inside Batumi: the city price.
 *   3. An airport counts as its city, as in the owner's answers ("Tbilisi:
 *      the same as Tbilisi Airport"): Batumi Airport → Mestia costs the same
 *      as Batumi → Mestia.
 *   4. Areas the assistant never prices (Tusheti, Khevsureti…) or does not
 *      serve (Abkhazia, Tskhinvali): no price, the team answers.
 *   5. Anything else: an ESTIMATE anchored to the listed routes nearest to
 *      it (estimateFares below): the listed price, scaled by the difference
 *      in distance. The nearer the listed route, the more it decides. It
 *      never costs more than a listed route that covers the whole trip, nor
 *      less than a listed route it covers itself.
 *
 * Prices are by season (./seasonalPrices.js): the season of the trip date,
 * or of today. The owner edits them in the admin panel; the estimates follow.
 */

import { pricesForSeason, seasonOf, hasAnyFare, cityRadiusKmFor } from "./seasonalPrices";
import { LOCATION_BY_ID, estimateRouteDistance, formatDuration } from "./routeCalculator";
import { ROUTE_PAGES } from "./routePages";

export const QUOTE_VEHICLE_KEYS = ["sedan", "minivan", "jeep", "sprinter"];

// How far from a listed place a point still counts as that place (km).
const SNAP_KM = {
  batumi_city: 8,
  tbilisi_city: 12,
  kutaisi_city: 7,
  batumi_airport: 2.5,
  tbilisi_airport: 2.5,
  kutaisi_airport: 2.5,
  sarpi: 3,
};
const DEFAULT_SNAP_KM = 5;
const BATUMI_ZONE_KM = 15;

// Mountain roads: a km there costs more. How much more comes from the price
// list itself: its mountain routes (Mestia) against the others (priceCurves).
const TERRAIN = [
  { name: "Svaneti", box: [42.78, 41.95, 43.3, 43.3] },
  { name: "Racha", box: [42.45, 43.1, 42.8, 43.95] },
  { name: "Upper Adjara (Khulo, Goderdzi)", box: [41.52, 42.2, 41.78, 42.62] },
  { name: "Javakheti (Vardzia)", box: [41.15, 43.1, 41.5, 44.0] },
];
// [minLat, minLng, maxLat, maxLng]
const OPERATOR_ONLY = [
  { name: "Tusheti", box: [42.2, 45.25, 42.65, 46.1] },
  { name: "Pshav-Khevsureti, Shatili", box: [42.25, 44.75, 42.75, 45.25] },
];
const NOT_SERVED = [
  { name: "Abkhazia", box: [42.42, 39.9, 43.6, 41.75] },
  { name: "Abkhazia", box: [42.6, 41.75, 43.6, 42.15] },
  { name: "Tskhinvali region", box: [42.12, 43.6, 42.6, 44.45] },
];

const inBox = (p, [a, b, c, d]) => p && p.lat >= a && p.lat <= c && p.lng >= b && p.lng <= d;

function km(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// Estimates are rounded the way the owner writes prices: 10s up to 200, then 50s.
const roundPrice = (n) => (n < 200 ? Math.round(n / 10) * 10 : Math.round(n / 50) * 50);
const round10 = (n) => Math.round(n / 10) * 10;

// The listed route between two places in one season's prices (either
// direction): { slug, fares } or null. Route pages first, then the routes
// added in the admin panel; a route without any price does not count.
function routeForPair(P, idA, idB) {
  for (const r of ROUTE_PAGES) {
    const fares = P.routes[r.slug];
    if (!hasAnyFare(fares)) continue;
    if ((r.from === idA && r.to === idB) || (r.from === idB && r.to === idA)) return { slug: r.slug, fares };
  }
  for (const r of P.custom) {
    if (!hasAnyFare(r.fares)) continue;
    if ((r.from === idA && r.to === idB) || (r.from === idB && r.to === idA)) return { slug: null, fares: { ...r.fares, note: r.note } };
  }
  return null;
}

const CITY_OF_AIRPORT = { batumi_airport: "batumi_city", tbilisi_airport: "tbilisi_city", kutaisi_airport: "kutaisi_city" };
const AIRPORT_OF_CITY = Object.fromEntries(Object.entries(CITY_OF_AIRPORT).map(([a, c]) => [c, a]));
const twinOf = (id) => CITY_OF_AIRPORT[id] || AIRPORT_OF_CITY[id] || null;

// The listed route of a pair where an airport and its city are one place.
function routeForTwins(P, idA, idB) {
  const ta = twinOf(idA);
  const tb = twinOf(idB);
  if (ta === idB) return null; // the airport ↔ its own city
  return (ta && routeForPair(P, ta, idB)) || (tb && routeForPair(P, idA, tb)) || (ta && tb && routeForPair(P, ta, tb)) || null;
}

/** The listed place a point counts as, or null. */
// The owner's city radius (rule R01) replaces the built-in one for the cities.
const snapKm = (id, rules) => cityRadiusKmFor(rules, id) ?? SNAP_KM[id] ?? DEFAULT_SNAP_KM;

export function snapToKnown(point, rules = null) {
  if (!point) return null;
  if (point.id && LOCATION_BY_ID[point.id]) return point.id;
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  let best = null;
  for (const loc of Object.values(LOCATION_BY_ID)) {
    const d = km(point, loc);
    if (d <= snapKm(loc.id, rules) && (!best || d < best.d)) best = { id: loc.id, d };
  }
  return best?.id || null;
}

// Rule R02: a point outside a listed place counts as that place plus the
// road km beyond its edge (straight line × 1.3). Only up to 60 km away.
const OUTSIDE_MAX_KM = 60;
const ROAD_FACTOR = 1.3;
function nearestOutside(point, rules) {
  let best = null;
  for (const loc of Object.values(LOCATION_BY_ID)) {
    const d = km(point, loc);
    if (d <= OUTSIDE_MAX_KM && (!best || d < best.d)) best = { id: loc.id, d };
  }
  if (!best) return null;
  return { id: best.id, extraKm: Math.max(0, best.d * ROAD_FACTOR - snapKm(best.id, rules)) };
}

// Rule R03: no trip below the owner's minimum.
function withMinimum(fares, rules) {
  if (!rules?.minFare) return fares;
  const out = {};
  for (const [v, f] of Object.entries(fares)) out[v] = f != null && rules.minFare[v] != null ? Math.max(f, rules.minFare[v]) : f;
  return out;
}

// Every listed route of a season with its road distance.
const listedCache = new WeakMap();
function listedRoutes(P) {
  if (listedCache.has(P)) return listedCache.get(P);
  const out = [];
  for (const r of [...ROUTE_PAGES.map((x) => ({ from: x.from, to: x.to, fares: P.routes[x.slug] })), ...P.custom]) {
    const a = LOCATION_BY_ID[r.from];
    const b = LOCATION_BY_ID[r.to];
    const km = a && b ? estimateRouteDistance(a, b)?.distanceKm : null;
    if (km > 0 && hasAnyFare(r.fares)) out.push({ a, b, km, fares: r.fares, mountain: terrainFor(a, b).length > 0 });
  }
  listedCache.set(P, out);
  return out;
}

// How the price grows with distance: price ≈ a × km^b per vehicle, fitted
// (least squares on logs) to the listed routes of a season. The mountain
// routes are left out of the fit; `mountain` is how much above it they are.
const curvesCache = new WeakMap();
export function priceCurves(P = pricesForSeason(seasonOf())) {
  if (curvesCache.has(P)) return curvesCache.get(P);
  const curves = {};
  for (const v of QUOTE_VEHICLE_KEYS) {
    const priced = listedRoutes(P).filter((r) => r.fares[v] > 0);
    const pts = priced.filter((r) => !r.mountain).map((r) => [Math.log(r.km), Math.log(r.fares[v])]);
    const n = pts.length;
    if (n < 2) {
      curves[v] = null;
      continue;
    }
    const mx = pts.reduce((s, p) => s + p[0], 0) / n;
    const my = pts.reduce((s, p) => s + p[1], 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (const [x, y] of pts) {
      sxy += (x - mx) * (y - my);
      sxx += (x - mx) ** 2;
    }
    const b = sxx ? sxy / sxx : 1;
    const a = Math.exp(my - b * mx);
    const over = priced.filter((r) => r.mountain).map((r) => Math.log(r.fares[v] / (a * r.km ** b)));
    const mountain = over.length ? Math.exp(over.reduce((s, x) => s + x, 0) / over.length) : 1;
    curves[v] = { a, b, mountain: Math.min(1.5, Math.max(1, mountain)) };
  }
  curvesCache.set(P, curves);
  return curves;
}

// How far (relative to the trip) the plain distance curve stands as an
// anchor: listed routes further off than this hardly count.
const AIRPORT_AS_CITY_KM = 40;
const CURVE_FARNESS = 0.6;
// Slack for "this trip is a part of that route" (road distances are rough).
const PART_SLACK = 1.05;

/**
 * The price of a trip that is not listed, from the listed routes near it.
 *
 * Each listed route X → Y offers its price × curve(trip) / curve(X → Y). Its
 * weight falls with the detour between the two trips (A–X plus B–Y, relative
 * to their length). Then the bounds: at most the price of a listed route
 * that contains the trip, at least the price of one the trip contains.
 */
function estimateFares(P, a, b, km) {
  const curves = priceCurves(P);
  const mountain = terrainFor(a, b).length > 0;
  const legCache = new Map();
  const leg = (p, tag, loc) => {
    if (p.id === loc.id) return 0;
    const key = `${tag}|${loc.id}`;
    if (!legCache.has(key)) legCache.set(key, twinOf(p.id) === loc.id ? 0 : estimateRouteDistance(p, loc).distanceKm);
    return legCache.get(key);
  };
  const near = listedRoutes(P).map((r) => {
    const straight = leg(a, "a", r.a) + leg(b, "b", r.b);
    const crossed = leg(a, "a", r.b) + leg(b, "b", r.a);
    const detour = Math.min(straight, crossed);
    const far = detour / Math.max(km, r.km);
    return {
      ...r,
      weight: 1 / (0.03 + far) ** 3,
      contains: detour + km <= r.km * PART_SLACK,
      contained: detour + r.km <= km * PART_SLACK,
    };
  });
  const fares = {};
  for (const v of QUOTE_VEHICLE_KEYS) {
    const c = curves[v];
    if (!c) {
      fares[v] = null;
      continue;
    }
    const curve = (d, m) => c.a * d ** c.b * (m ? c.mountain : 1);
    const here = curve(km, mountain);
    let w = 1 / (0.03 + CURVE_FARNESS) ** 3;
    let sum = w * Math.log(here);
    let lo = P.city[v] || 0;
    let hi = Infinity;
    for (const r of near) {
      const f = r.fares[v];
      if (!(f > 0)) continue;
      sum += r.weight * Math.log((f * here) / curve(r.km, r.mountain));
      w += r.weight;
      if (r.contains) hi = Math.min(hi, f);
      if (r.contained) lo = Math.max(lo, f);
    }
    fares[v] = roundPrice(Math.max(lo, Math.min(hi, Math.exp(sum / w))));
  }
  // A bigger vehicle never costs less.
  const max = (x, y) => (x == null ? null : Math.max(x, y ?? 0));
  fares.minivan = max(fares.minivan, fares.sedan);
  fares.jeep = max(fares.jeep, fares.minivan);
  fares.sprinter = max(fares.sprinter, fares.jeep);
  return fares;
}

// The mountain areas a trip starts or ends in.
const terrainFor = (a, b) => TERRAIN.filter((t) => inBox(a, t.box) || inBox(b, t.box)).map((t) => t.name);

const areaOf = (list, a, b) => list.find((z) => inBox(a, z.box) || inBox(b, z.box))?.name || null;

const pointOf = (p) => {
  if (!p) return null;
  if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) return p;
  const loc = p.id ? LOCATION_BY_ID[p.id] : null;
  return loc ? { ...loc, ...p, lat: loc.lat, lng: loc.lng } : null;
};

/**
 * Prices for every vehicle between two points ({ id?, lat, lng }).
 * distanceKm: the road distance when known (map route); otherwise estimated.
 * date: the trip date ("YYYY-MM-DD") picks the season; season: or name it
 * directly. Neither: today's season.
 *
 * Returns { kind, fares: { sedan, minivan, jeep, sprinter }, minivan7,
 * slug, area, terrain, distanceKm } where kind is
 *   "fixed"      — the owner's listed price (or its airport's / city's),
 *   "estimate"   — drawn from the list, approximate, the team confirms,
 *   "operator"   — the team gives the price (area in `area`),
 *   "not_served" — no transfers there.
 * A fare is null when the list has no reliable price for that vehicle.
 *
 * @param {any} from
 * @param {any} to
 * @param {{ distanceKm?: number | null, date?: string | Date | null, season?: string | null }} [options]
 */
export function quoteTransfer(from, to, { distanceKm = null, date = null, season = null } = {}) {
  const P = pricesForSeason(season || seasonOf(date));
  const q = quoteWith(P, from, to, distanceKm);
  return q ? { ...q, season: P.season } : q;
}

function quoteWith(P, from, to, distanceKm) {
  const a = pointOf(from);
  const b = pointOf(to);
  const empty = { sedan: null, minivan: null, jeep: null, sprinter: null };
  if (!a || !b) return null;

  const notServed = areaOf(NOT_SERVED, a, b);
  if (notServed) return { kind: "not_served", fares: empty, minivan7: null, slug: null, area: notServed, terrain: [], distanceKm };
  const operatorOnly = areaOf(OPERATOR_ONLY, a, b);
  if (operatorOnly) return { kind: "operator", fares: empty, minivan7: null, slug: null, area: operatorOnly, terrain: [], distanceKm };

  const idA = snapToKnown(a, P.rules);
  const idB = snapToKnown(b, P.rules);
  const batumi = LOCATION_BY_ID.batumi_city;
  // The Batumi zone: the owner's Batumi city radius (R01) when set.
  const zoneKm = cityRadiusKmFor(P.rules, "batumi_city") ?? BATUMI_ZONE_KM;
  const inZone = (p) => km(p, batumi) <= zoneKm;

  if (idA && idB && idA !== idB) {
    const route = routeForPair(P, idA, idB) || routeForTwins(P, idA, idB);
    if (route) {
      const p = route.fares;
      const fares = {};
      for (const v of QUOTE_VEHICLE_KEYS) fares[v] = p[v] ?? null;
      return { kind: "fixed", fares, minivan7: p.minivan7 ?? null, slug: route.slug, area: null, terrain: [], distanceKm, note: p.note || "" };
    }
  }

  // Inside Batumi.
  const cityA = idA === "batumi_city" || (!idA && inZone(a));
  const cityB = idB === "batumi_city" || (!idB && inZone(b));
  if (cityA && cityB && hasAnyFare(P.city)) {
    const fares = {};
    for (const v of QUOTE_VEHICLE_KEYS) fares[v] = P.city[v] ?? null;
    return { kind: "fixed", fares, minivan7: null, slug: null, area: "Batumi", terrain: [], distanceKm };
  }
  // Outside a listed place: its route price + the km beyond the edge (R02).
  const rate = P.rules?.outsideKmRate;
  if (rate && (!idA || !idB)) {
    const endA = idA ? { id: idA, extraKm: 0 } : nearestOutside(a, P.rules);
    const endB = idB ? { id: idB, extraKm: 0 } : nearestOutside(b, P.rules);
    const route = endA && endB && endA.id !== endB.id ? routeForPair(P, endA.id, endB.id) : null;
    if (route) {
      const extra = Math.round(endA.extraKm + endB.extraKm);
      const fares = {};
      for (const v of QUOTE_VEHICLE_KEYS) {
        const base = route.fares[v];
        fares[v] = base == null ? null : rate[v] == null ? null : round10(base + extra * rate[v]);
      }
      return { kind: "fixed", fares: withMinimum(fares, P.rules), minivan7: null, slug: route.slug, area: `outside the city, +${extra} km`, terrain: [], distanceKm };
    }
  }

  // Points off the list get their own ids: estimateRouteDistance reads two
  // equal ids as "the same place".
  const asLoc = (id, p) => (id ? LOCATION_BY_ID[id] : { ...p, id: `pt:${p.lat},${p.lng}` });
  let locA = asLoc(idA, a);
  let locB = asLoc(idB, b);
  const dist = distanceKm ?? estimateRouteDistance(locA, locB)?.distanceKm;
  if (!(dist > 0)) return null;
  // An airport counts as its city here too, except on short local trips.
  let pricedKm = dist;
  if (dist > AIRPORT_AS_CITY_KM) {
    const cityA = LOCATION_BY_ID[CITY_OF_AIRPORT[idA]] || locA;
    const cityB = LOCATION_BY_ID[CITY_OF_AIRPORT[idB]] || locB;
    pricedKm += estimateRouteDistance(cityA, cityB).distanceKm - estimateRouteDistance(locA, locB).distanceKm;
    locA = cityA;
    locB = cityB;
  }
  const terrain = terrainFor(a, b);
  const fares = estimateFares(P, locA, locB, pricedKm);
  return { kind: "estimate", fares: withMinimum(fares, P.rules), minivan7: null, slug: null, area: null, terrain, distanceKm: dist };
}

/**
 * The calculator's quote: route { distanceKm, durationMinutes } between two
 * points, priced with quoteTransfer.
 */
export function quoteForCalculator(from, to, route, { vehicleKey = "sedan", lang = "ka", date = null } = {}) {
  if (!route) return null;
  const q = quoteTransfer(from, to, { distanceKm: route.distanceKm, date });
  if (!q) return null;
  return {
    distanceKm: route.distanceKm,
    durationMinutes: route.durationMinutes,
    formattedDuration: formatDuration(route.durationMinutes, lang),
    kind: q.kind,
    area: q.area,
    priceGEL: q.fares[vehicleKey] ?? null,
    allVehiclePrices: q.fares,
    minivan7: q.minivan7,
    season: q.season,
    vehicleKey,
  };
}
