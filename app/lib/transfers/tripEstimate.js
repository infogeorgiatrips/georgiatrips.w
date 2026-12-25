/**
 * Transfer prices for the places a customer names in a chat, for the
 * assistants (website chat and inbox). Server only: it reads the ~8 MB OSM
 * place index.
 *
 * "How much from Batumi to Vardzia?" names a route that is not in the
 * owner's price list. This finds the places in the customer's words (any
 * script: "ბათუმიდან ვარძიამდე", "из Батуми в Вардзию"), prices each trip
 * with transferQuote.js — the fixed price when the route is listed, else an
 * estimate drawn from the price list — and writes it as company data, so the
 * assistant can quote it and the reply check lets the numbers through.
 */

import ROWS from "./data/osm-places.json";
import { looseLatin } from "./osmSearch";
import { TRANSFER_LOCATIONS } from "./routeCalculator";
import { quoteTransfer, snapToKnown } from "./transferQuote";
import { aiMayConfirm } from "./seasonalPrices";

const PLACE_TYPES = { city: 0, airport: 0, region: 50, village: 55, sight: 60 };
// Words that are also names of small places.
const STOP = new Set(
  // "prise" is how looseLatin() writes "price"; it is also the village Prisi.
  "transfer transferi price prise prises fasi tour turi hotel city airport aeroport center centri from what much how hello please tomorrow today rogor ramdeni girs gamarjoba madloba skolko stoit iz do hava fiyat nasil kadar".split(" ")
);
const AIRPORT_WORDS = ["airport", "aeroport", "havaliman", "matar"];
// Georgian and Russian endings after a place name: ბათუმიდან, თბილისამდე,
// ვარძიაში, Вардзию, Местии.
const SUFFIXES = ["idan", "dan", "amde", "mde", "shi", "ze", "is", "it", "ad", "s", "iu", "u", "e", "om", "oi", "i", "a"];
const MAX_WORDS = 3;

// Places tourists mean when they name them; several share a name with a
// village elsewhere ("Omalo" in Kakheti, "Vardzia" in Imereti). Add a line
// to teach a new one: names in any script, and its coordinates.
const TOURIST_PLACES = [
  { name: "Vardzia", names: ["Vardzia", "ვარძია", "Вардзия"], lat: 41.3811, lng: 43.2841 },
  { name: "Omalo (Tusheti)", names: ["Omalo", "ომალო", "Омало", "Tusheti", "თუშეთი", "Тушети"], lat: 42.3709, lng: 45.6331 },
  { name: "Shatili", names: ["Shatili", "შატილი", "Шатили", "Khevsureti", "ხევსურეთი"], lat: 42.6588, lng: 45.1575 },
  { name: "Goderdzi", names: ["Goderdzi", "გოდერძი", "Годердзи"], lat: 41.6346, lng: 42.5103 },
  { name: "Ushguli", names: ["Ushguli", "უშგული", "Ушгули"], lat: 42.9152, lng: 43.0115 },
  { name: "Khulo", names: ["Khulo", "ხულო", "Хуло"], lat: 41.6436, lng: 42.3097 },
  { name: "Sairme", names: ["Sairme", "საირმე", "Саирме"], lat: 41.9067, lng: 42.7481 },
  { name: "Abastumani", names: ["Abastumani", "აბასთუმანი", "Абастумани"], lat: 41.7547, lng: 42.8336 },
  { name: "Okatse Canyon", names: ["Okatse", "ოკაცე", "Окаце"], lat: 42.4545, lng: 42.5525 },
  { name: "Prometheus Cave", names: ["Prometheus", "პრომეთე", "Прометей"], lat: 42.3767, lng: 42.6008 },
  { name: "Uplistsikhe", names: ["Uplistsikhe", "უფლისციხე", "Уплисцихе"], lat: 41.9672, lng: 44.2072 },
];

let dict = null;
function dictionary() {
  if (dict) return dict;
  dict = new Map();
  const put = (name, entry) => {
    const key = looseLatin(name);
    if (key.replace(/ /g, "").length < 4 || STOP.has(key)) return;
    const old = dict.get(key);
    if (!old || entry.rank > old.rank) dict.set(key, entry);
  };
  for (const r of ROWS) {
    const min = PLACE_TYPES[r[4]];
    if (min === undefined || r[9] < min) continue;
    const entry = { name: r[1] || r[0], lat: r[5], lng: r[6], rank: r[9] };
    for (const n of [r[0], r[1], r[2], ...String(r[3] || "").split(";")]) if (n) put(n, entry);
  }
  for (const p of TOURIST_PLACES) {
    const entry = { name: p.name, lat: p.lat, lng: p.lng, rank: 900 };
    for (const n of p.names) put(n, entry);
  }
  // The calculator's places win: their routes have fixed prices.
  for (const loc of TRANSFER_LOCATIONS) {
    const entry = { id: loc.id, name: loc.names.en, lat: loc.lat, lng: loc.lng, rank: 1000 };
    for (const n of Object.values(loc.names)) {
      put(n, entry);
      put(n.replace(/\s*\(.*\)\s*/g, " "), entry);
      for (const inner of n.match(/\(([^)]+)\)/g) || []) put(inner.slice(1, -1), entry);
    }
  }
  return dict;
}

// Hotels and apartment houses by name ("Alliance Palace Hotel"): the customer
// rarely adds the town. Only names of two words or more that exist in one town
// and hold no town's name; most count only next to the word "hotel", because
// many are ordinary words too.
const HOTEL_WORDS = ["hotel", "otel", "sastumro", "gostini", "hostel", "apart", "guesthouse", "fndk"];
const isHotelWord = (w) => Boolean(w) && HOTEL_WORDS.some((h) => w.startsWith(h));
// The big apartment-hotels of Batumi, known without the word "hotel".
const KNOWN_HOTELS = new Set(
  ["Alliance Palace", "Alliance Privilege", "Alliance Centropolis", "Orbi City", "Orbi Residence", "Orbi Plaza", "Orbi Beach Tower", "Orbi Sea Towers", "Colosseum Marina"].map(looseLatin)
);
const SAME_TOWN_KM = 15;

let hotels = null;
function hotelIndex() {
  if (hotels) return hotels;
  const d = dictionary();
  hotels = new Map();
  for (const r of ROWS) {
    if (r[4] !== "hotel" && r[4] !== "address") continue;
    for (const n of [r[0], r[1], r[2], ...String(r[3] || "").split(";")]) {
      const parts = looseLatin(n).split(" ").filter((w) => w && !isHotelWord(w));
      const key = parts.join(" ");
      if (parts.length < 2 || parts.length > MAX_WORDS || key.length < 8 || parts.some((w) => d.has(w))) continue;
      const old = hotels.get(key);
      if (old === null) continue;
      // The same name in two towns: it can't be told which one is meant.
      if (old && Math.hypot((old.lat - r[5]) * 111, (old.lng - r[6]) * 83) > SAME_TOWN_KM) hotels.set(key, null);
      else if (!old) hotels.set(key, { name: `${r[1] || r[0]}${r[8] ? ` (${r[8]})` : ""}`, lat: r[5], lng: r[6] });
    }
  }
  for (const [name, lat, lng] of [["Orbi City", 41.63916, 41.61377], ["Orbi Sea Towers", 41.63749, 41.61004], ["ორბი სითი", 41.63916, 41.61377], ["Орби Сити", 41.63916, 41.61377]]) {
    hotels.set(looseLatin(name), { name: `${name} (Batumi)`, lat, lng, known: true });
  }
  // Every spelling of a known hotel counts as known.
  const known = [...KNOWN_HOTELS].map((k) => hotels.get(k)).filter(Boolean);
  for (const h of hotels.values()) if (h && known.some((k) => k.lat === h.lat && k.lng === h.lng)) h.known = true;
  return hotels;
}

// The hotel named at word i: { place, len } or null.
function hotelAt(words, i) {
  const index = hotelIndex();
  for (let n = Math.min(MAX_WORDS, words.length - i); n >= 2; n--) {
    const part = words.slice(i, i + n);
    const last = part[n - 1];
    const stems = [last, ...SUFFIXES.filter((x) => last.endsWith(x) && last.length - x.length >= 3).flatMap((x) => [last.slice(0, -x.length), `${last.slice(0, -x.length)}i`])];
    // პალასი + ში: the double s has become one.
    if (last.endsWith("shi")) stems.push(`${last.slice(0, -3)}s`, `${last.slice(0, -3)}si`);
    for (const stem of stems) {
      const hit = index.get([...part.slice(0, -1), stem].join(" "));
      if (!hit) continue;
      if (!hit.known && ![words[i - 1], words[i - 2], words[i + n], words[i + n + 1]].some(isHotelWord)) continue;
      // In a town of the price list it counts as that town.
      const id = snapToKnown(hit);
      const town = id && BY_ID[CITY_OF_AIRPORT[id] || id];
      return { len: n, place: town ? { id: town.id, name: town.names.en, lat: town.lat, lng: town.lng, rank: 1000 } : { name: hit.name, lat: hit.lat, lng: hit.lng, rank: 100 } };
    }
  }
  return null;
}

const CITY_AIRPORT = { batumi_city: "batumi_airport", tbilisi_city: "tbilisi_airport", kutaisi_city: "kutaisi_airport" };
const CITY_OF_AIRPORT = Object.fromEntries(Object.entries(CITY_AIRPORT).map(([city, airport]) => [airport, city]));
const BY_ID = Object.fromEntries(TRANSFER_LOCATIONS.map((l) => [l.id, l]));

function lookup(words) {
  if (words.length === 1 && STOP.has(words[0])) return null;
  const d = dictionary();
  const joined = words.join(" ");
  if (d.has(joined)) return d.get(joined);
  const last = words[words.length - 1];
  const head = words.slice(0, -1);
  for (const suf of SUFFIXES) {
    if (!last.endsWith(suf) || last.length - suf.length < 4) continue;
    const stem = last.slice(0, -suf.length);
    for (const tail of ["", "i", "a"]) {
      const key = [...head, stem + tail].join(" ");
      if (d.has(key)) return d.get(key);
    }
  }
  return null;
}

/** The places named in a text, in the order they appear. */
export function findPlaces(text) {
  const words = looseLatin(text).split(" ").filter(Boolean);
  const found = [];
  const isAirportWord = (w) => AIRPORT_WORDS.some((a) => w.startsWith(a));
  // An airport word belongs to one city: "Batumi airport to Batumi" is two places.
  const taken = new Set();
  const add = (place) => {
    if (!found.length || found[found.length - 1].name !== place.name) found.push(place);
  };
  for (let i = 0; i < words.length; ) {
    // "the airport" alone names no place.
    if (isAirportWord(words[i])) {
      i++;
      continue;
    }
    const hotel = hotelAt(words, i);
    if (hotel) {
      add(hotel.place);
      i += hotel.len;
      continue;
    }
    let hit = null;
    let len = 0;
    for (let n = Math.min(MAX_WORDS, words.length - i); n >= 1 && !hit; n--) {
      if (n === 1 && words[i].length < 4) break;
      hit = lookup(words.slice(i, i + n));
      len = n;
    }
    if (!hit) {
      i++;
      continue;
    }
    for (let n = i; n < i + len; n++) if (isAirportWord(words[n])) taken.add(n);
    let place = hit;
    // "Batumi airport", "аэропорт Тбилиси".
    const near = [i + len, i - 1, i + len + 1, i - 2].find((n) => words[n] && isAirportWord(words[n]) && !taken.has(n));
    if (hit.id && CITY_AIRPORT[hit.id] && near !== undefined) {
      taken.add(near);
      const ap = BY_ID[CITY_AIRPORT[hit.id]];
      place = { id: ap.id, name: ap.names.en, lat: ap.lat, lng: ap.lng, rank: 1000 };
    }
    add(place);
    i += len;
  }
  return found;
}

const VEHICLE_LABELS = { sedan: "sedan (up to 3 passengers)", minivan: "minivan (up to 5 passengers)", jeep: "4x4 SUV", sprinter: "Sprinter minibus" };

function faresText(q, approx) {
  return Object.entries(VEHICLE_LABELS)
    .map(([k, label]) => (q.fares[k] != null ? `${label} ${approx}${q.fares[k]} ₾` : `${label}: price from a manager`))
    .join(", ");
}

// Batumi Airport and "my hotel" / "the centre", with no other place named: the
// ride into Batumi. Not for the other airports: from Kutaisi and Tbilisi most
// customers go on to another town.
const TOWN_WORDS = /hotel|otel|sastumro|gostini|apart|sentr|senter|dountoun|kalak|\bsiti\b|gorod|sehir/;
function tripPlaces(texts) {
  const text = texts.filter(Boolean).join("\n");
  const places = findPlaces(text);
  if (places.length === 1 && places[0].id === "batumi_airport" && TOWN_WORDS.test(looseLatin(text))) {
    const { id, names, lat, lng } = BY_ID.batumi_city;
    return [places[0], { id, name: names.en, lat, lng, rank: 1000 }];
  }
  return places;
}

/**
 * The one transfer a chat is about, when its price is certain (listed, or an
 * estimate the owner lets the assistant confirm): { from, to, quote }, else
 * null. `from` / `to` are the places; their `names` are there when listed.
 */
export function certainTrip(texts, { date = null } = {}) {
  const places = tripPlaces(texts);
  if (places.length !== 2) return null;
  const quote = quoteTransfer(places[0], places[1], { date });
  if (!quote) return null;
  const highest = Math.max(...Object.values(quote.fares).filter((f) => f != null));
  if (quote.kind !== "fixed" && !(quote.kind === "estimate" && aiMayConfirm(highest))) return null;
  const named = (p) => ({ ...p, names: BY_ID[p.id]?.names || null });
  return { from: named(places[0]), to: named(places[1]), quote };
}

/**
 * Prices for the trips in a chat: the places in the customer's recent
 * messages (oldest first), each one to the next, at most three trips.
 * "" when fewer than two places are named.
 */
export function tripPricesText(texts) {
  const places = tripPlaces(texts);
  const recent = places.slice(-4);
  if (recent.length < 2) return "";
  const lines = [];
  for (let i = 0; i + 1 < recent.length && lines.length < 3; i++) {
    const a = recent[i];
    const b = recent[i + 1];
    const q = quoteTransfer(a, b);
    if (!q) continue;
    const trip = `${a.name} → ${b.name}`;
    if (q.kind === "fixed") {
      lines.push(`- ${trip}: listed price per vehicle, one way${q.season ? ` (${q.season} season; another season can differ)` : ""}: ${faresText(q, "")}${q.minivan7 ? ` (minivan 7–8 passengers ${q.minivan7} ₾)` : ""}${q.area ? ` [${q.area}]` : ""}.`);
    } else if (q.kind === "estimate" && aiMayConfirm(Math.max(...Object.values(q.fares).filter((f) => f != null)))) {
      lines.push(
        `- ${trip}: not a listed route; priced by the owner's rules, about ${Math.round(q.distanceKm)} km${q.terrain.length ? `, mountain roads (${q.terrain.join(", ")})` : ""}, per vehicle, one way: ${faresText(q, "")}. The owner lets you confirm this price yourself: give it as the price, needsOperator false.`
      );
    } else if (q.kind === "estimate") {
      lines.push(
        `- ${trip}: NOT in the price list. Estimate from the owner's price list, about ${Math.round(q.distanceKm)} km${q.terrain.length ? `, mountain roads (${q.terrain.join(", ")})` : ""}, per vehicle, one way: ${faresText(q, "~")}. Quote it as an approximate price ("about"), say the team confirms the final price, needsOperator true.`
      );
    } else if (q.kind === "operator") {
      lines.push(`- ${trip}: ${q.area} — never quote a price; a manager sends it (needsOperator true).`);
    } else {
      lines.push(`- ${trip}: ${q.area} — we do not run transfers there.`);
    }
  }
  if (!lines.length) return "";
  return [
    "## Transfer prices for the places named in this chat (computed from the owner's price list)",
    "Use these only if the customer asks about a transfer between these places. A place name may be misread: if a place looks wrong, ask.",
    ...lines,
  ].join("\n");
}
