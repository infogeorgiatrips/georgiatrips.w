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
import { VEHICLES } from "../vehicles";

const TOUR_LABELS = { sedan: "sedan", jeep: "4x4 jeep", minivan: "minivan", sprinter: "Sprinter minibus" };
// A minivan for transfers: up to 5 passengers, 7–8 at its own price.
const TRANSFER_SEATS = { ...Object.fromEntries(Object.entries(VEHICLES).map(([k, v]) => [k, v.capacityPax])), minivan: 5 };

/** The cars that seat the group, with their prices, from a quote. People not known (0): the three usual cars. */
export function carsFor(quote, people = 0) {
  return ["sedan", "minivan", "jeep", "sprinter"].flatMap((vehicle) => {
    if (!people && vehicle === "sprinter") return [];
    let price = quote.fares[vehicle];
    if (people > TRANSFER_SEATS[vehicle]) price = vehicle === "minivan" && (people === 7 || people === 8) ? quote.minivan7 : null;
    // A small group is not offered a minibus.
    if (vehicle === "sprinter" && people <= TRANSFER_SEATS.minivan) price = null;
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
  if (people > TRANSFER_SEATS[vehicle]) {
    if (vehicle !== "minivan") return { status: "mismatch" };
    if (people > 8) return { status: "mismatch" };
    price = people >= 7 ? quote.minivan7 : null;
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
