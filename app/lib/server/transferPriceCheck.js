// Server-side check of a transfer booking's price.
//
// The transfer form computes its quote in the browser and sends it with the
// booking, so the number can be changed by hand. Here the server prices the
// same request again with the current tariffs (the same public rates the form
// uses) and tells the team when the two differ. The customer's total stays
// the one they saw; the team checks it before confirming.
//
// The road distance also comes from the browser. When both places carry map
// coordinates (pickup/dropoff "… — https://maps.google.com/?q=lat,lng"), a
// distance shorter than the straight line between them cannot be right.

import { QUOTE_VEHICLE_KEYS as TRANSFER_VEHICLE_KEYS, quoteTransfer } from "../transfers/transferQuote";
import { findLocation } from "../transfers/routeCalculator";
import { loadTransferPrices } from "./cachedData";

const COORDS = /[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/;

export function pointFrom(text) {
  const m = COORDS.exec(String(text || ""));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function straightKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * { status, clientPrice, serverPrice, distanceKm, straightKm, reasons[] }
 *   status "match"      the server's fare equals the one sent
 *          "mismatch"   it differs, or the distance cannot be right
 *          "unverified" not enough data to price it again
 * Prices come from the owner's price list (transferQuote.js), as in the form.
 */
export async function checkTransferPrice({ vehicle, distanceKm, clientPrice, pickup, dropoff, date = null }) {
  const reasons = [];
  const km = Number(distanceKm);
  const sent = Number(clientPrice) || 0;
  const a = pointFrom(pickup);
  const b = pointFrom(dropoff);
  const straight = a && b ? Math.round(straightKm(a, b)) : null;
  const base = { clientPrice: sent, serverPrice: null, distanceKm: Number.isFinite(km) ? km : null, straightKm: straight };

  if (!TRANSFER_VEHICLE_KEYS.includes(vehicle)) return { ...base, status: "unverified", reasons: ["unknown_vehicle"] };
  if (!(km > 0)) return { ...base, status: "unverified", reasons: ["no_distance"] };

  // A road is never shorter than the straight line (5% for rounding and pins).
  if (straight != null && km < straight * 0.95) reasons.push("distance_shorter_than_straight_line");

  // Like the form: a map place by its coordinates, a listed place by its name.
  const place = (text, point) => point || findLocation(String(text || "").split(" — http")[0]);
  // The admin's seasonal prices, for the season of the trip date.
  await loadTransferPrices();
  const quote = quoteTransfer(place(pickup, a), place(dropoff, b), { distanceKm: km, date });
  const serverPrice = quote?.fares[vehicle] ?? null;
  if (serverPrice == null) return { ...base, status: "unverified", reasons: [...reasons, "no_tariff"] };
  if (serverPrice !== sent) reasons.push("price_differs");

  return { ...base, serverPrice, status: reasons.length ? "mismatch" : "match", reasons };
}
