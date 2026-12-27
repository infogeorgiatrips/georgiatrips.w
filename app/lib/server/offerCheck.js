// Which price offers may go to the customer at once, without waiting for the
// manager. The model only reads the chat (from, to, vehicle, people, date);
// the price itself is worked out here from the owner's price list, for the
// season of the trip date.
//
//   verified  the price is certain: the customer gets it straight away;
//   unknown   it can't be checked in code (a return trip, several lines, a
//             place we can't resolve): the manager is asked first;
//   mismatch  the offer is wrong (the car is too small, no such price): it is
//             dropped, and the manager is asked for a price.

import { findPlaces } from "../transfers/tripEstimate";
import { quoteTransfer } from "../transfers/transferQuote";
import { aiMayConfirm } from "../transfers/seasonalPrices";
import { TRANSFER_LOCATIONS } from "../transfers/routeCalculator";
import { VEHICLES } from "../vehicles";

const TOUR_LABELS = { sedan: "sedan", jeep: "4x4 jeep", minivan: "minivan", sprinter: "Sprinter minibus" };
// A minivan takes 6 passengers, 7–8 at a price of its own (until 2026-12-27 it
// stopped at 5 here, and six people were offered the 19-seat Sprinter).
const SEATS = Object.fromEntries(Object.entries(VEHICLES).map(([k, v]) => [k, v.capacityPax]));
const MINIVAN_MOST = 8;

/**
 * The car for this group. The one named by the customer (`asked`) or chosen by
 * the model stands, unless they do not fit in it, or it is a minibus nobody
 * asked for when a smaller car seats them all.
 */
export function carFor(vehicle, people = 0, asked = []) {
  if (!people || !SEATS[vehicle]) return vehicle || "";
  const fits = people <= (vehicle === "minivan" ? MINIVAN_MOST : SEATS[vehicle]);
  if (fits && (vehicle !== "sprinter" || people > SEATS.minivan || asked.includes("sprinter"))) return vehicle;
  return people <= SEATS.sedan ? "sedan" : people <= MINIVAN_MOST ? "minivan" : "sprinter";
}

/** carFor() for one trip: 7–8 people take a Sprinter where the minivan has no price for them. */
export function carForTrip(out, asked = []) {
  const car = carFor(out.vehicle || (out.people > SEATS.jeep ? "sedan" : ""), out.people, asked);
  if (car !== "minivan" || out.people <= SEATS.minivan) return car;
  const quote = quoteFor(out);
  return quote && !(quote.minivan7 > 0) && quote.fares.sprinter > 0 ? "sprinter" : car;
}

function quoteFor(out) {
  const [from, to] = [onePlace(out.from), onePlace(out.to)];
  return from && to && from.name !== to.name ? quoteTransfer(from, to, { date: /^\d{4}-\d{2}-\d{2}$/.test(out.tripDate || "") ? out.tripDate : null }) : null;
}

/** "Tbilisi → Gudauri" in the customer's language; "" when a place has no name in it. */
export function routeIn(out, language) {
  const names = [out.from, out.to].map((p) => {
    const place = onePlace(p);
    const known = place && TRANSFER_LOCATIONS.find((l) => l.id === place.id);
    return (known?.names[language] || (["ka", "ru", "uk", "ar", "he"].includes(language) ? "" : place?.name) || "").replace(/\s*\([^)]*\)/g, "");
  });
  return names.every(Boolean) ? names.join(" → ") : "";
}

/** The cars that seat the group, with their prices, from a quote. People not known (0): the three usual cars. */
export function carsFor(quote, people = 0) {
  return ["sedan", "minivan", "jeep", "sprinter"].flatMap((vehicle) => {
    if (!people && vehicle === "sprinter") return [];
    let price = quote.fares[vehicle];
    if (people > SEATS[vehicle]) price = vehicle === "minivan" && people <= MINIVAN_MOST ? quote.minivan7 : null;
    // A small group is not offered a minibus.
    if (vehicle === "sprinter" && people <= SEATS.minivan) price = null;
    return price > 0 ? [{ vehicle, price }] : [];
  });
}

const onePlace = (text) => {
  const names = new Map(findPlaces(String(text || "")).map((p) => [p.name, p]));
  return names.size === 1 ? [...names.values()][0] : null;
};

function checkTransfer(out, offer, people) {
  if (offer.items.length !== 1 || offer.items[0].qty !== 1 || out.oneWay !== true) return { status: "unknown" };
  const vehicle = String(out.vehicle || "");
  const date = String(out.tripDate || "");
  if (!VEHICLES[vehicle] || !people || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: "unknown" };
  const from = onePlace(out.from);
  const to = onePlace(out.to);
  if (!from || !to || from.name === to.name) return { status: "unknown" };
  const quote = quoteTransfer(from, to, { date });
  if (!quote) return { status: "unknown" };
  if (quote.kind === "operator" || quote.kind === "not_served") return { status: "mismatch" };
  let price = quote.fares[vehicle];
  if (people > SEATS[vehicle]) {
    if (vehicle !== "minivan" || people > MINIVAN_MOST) return { status: "mismatch" };
    price = quote.minivan7;
  }
  if (!(price > 0)) return { status: "mismatch" };
  if (quote.kind === "estimate" && !aiMayConfirm(price)) return { status: "unknown" };
  // The price list decides, whatever number the model picked.
  return { status: "verified", offer: { ...offer, total: price, items: [{ ...offer.items[0], unitPrice: price }] } };
}

// A tour: its own line in the brief must state this price, for this vehicle
// or per person ("- [title](url): group ₾60 per person; ... sedan ₾250").
function checkTour(out, offer, people, brief) {
  if (offer.items.length !== 1 || !people) return { status: "unknown" };
  const title = String(out.tourTitle || "").trim().toLowerCase();
  if (!title) return { status: "unknown" };
  const line = brief.split("\n").find((l) => l.toLowerCase().startsWith(`- [${title}](`));
  if (!line) return { status: "unknown" };
  const { unitPrice, qty } = offer.items[0];
  const vehicle = String(out.vehicle || "");
  if (VEHICLES[vehicle]) {
    const listed = new RegExp(`(?:[:,] )${TOUR_LABELS[vehicle]} ₾${unitPrice}(?![\\d.])`).test(line);
    if (!listed || people > VEHICLES[vehicle].capacityPax * qty) return { status: "mismatch" };
    return qty === 1 ? { status: "verified", offer } : { status: "unknown" };
  }
  const perPerson = new RegExp(`group ₾${unitPrice} per person`).test(line);
  return perPerson && qty === people ? { status: "verified", offer } : { status: "mismatch" };
}

/** { status, offer? } for an offer buildOffer() accepted. */
export function checkOffer(out, offer, brief) {
  if (!offer) return { status: "mismatch" };
  const people = Number.isInteger(out.people) && out.people > 0 ? out.people : 0;
  if (out.tripKind === "transfer") return checkTransfer(out, offer, people);
  if (out.tripKind === "tour") return checkTour(out, offer, people, brief);
  return { status: "unknown" };
}
