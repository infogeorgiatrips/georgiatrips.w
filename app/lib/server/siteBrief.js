import { getCachedTours, getCachedPlaces, loadTransferPrices } from "./cachedData";
import { toTourViews } from "../tourView";
import { tourPath } from "../slugs";
import { SITE_URL } from "../siteConfig";
import { EMAIL, PHONE_DISPLAY, SOCIAL_PROFILES, WA_LINK } from "../shared";
import { COMPANY_PROFILE } from "../companyProfile";
import { getPrivateVehiclePrices, VEHICLE_KEYS, VEHICLES } from "../vehicles";
import { listedRoutes, locationName, routePagePath } from "../transfers/routePages";
import { routeFaresText, transferRulesText } from "../transfers/priceList";
import { ownerRulesText, pricesForSeason, seasonalFaresText, seasonOf, seasonRulesText } from "../transfers/seasonalPrices";
import { articleCards, articlePath } from "../blog";

// Plain-text brief of the company: tours, prices, transfer routes, guides.
// /llms.txt serves it to AI search assistants, and the inbox assistant
// (inboxAi.js) answers customers from it. Built from the same cached data
// the site renders, so it states the current tours and prices.

const en = (path) => `${SITE_URL}/en${path}`;

const VEHICLE_LABELS = { sedan: "sedan", jeep: "4x4 jeep", minivan: "minivan", sprinter: "Sprinter minibus" };
const getVehicleLabel = (key) => VEHICLE_LABELS[key] || key;

// vehiclePrices: every vehicle's price (the inbox assistant builds offers
// from them); otherwise the cheapest one ("from"), as /llms.txt shows it.
function tourLine(view, raw, vehiclePrices = false) {
  const parts = [];
  if (view.duration) parts.push(view.duration);
  if (view.groupPrice) parts.push(`group ₾${view.groupPrice} per person`);
  const prices = getPrivateVehiclePrices(raw);
  const priced = VEHICLE_KEYS.filter((key) => prices[key] != null);
  if (priced.length && vehiclePrices) {
    parts.push(`private, price per vehicle: ${priced.map((key) => `${getVehicleLabel(key)} ₾${prices[key]}`).join(", ")}`);
  } else if (priced.length) {
    parts.push(`private from ₾${Math.min(...priced.map((key) => prices[key]))} per vehicle`);
  } else if (view.privatePrice) {
    parts.push(`private ₾${view.privatePrice} per group`);
  }
  if (view.nextDeparture?.date) parts.push(`next group date ${view.nextDeparture.date}`);
  const stops = view.stops.slice(0, 6).join(", ");
  return `- [${view.title}](${en(tourPath(view))}): ${parts.join("; ")}${stops ? `. Stops: ${stops}` : ""}`;
}

export async function buildSiteBrief({ vehiclePrices = false, transferRules = false } = {}) {
  const [rawTours, places] = await Promise.all([
    getCachedTours().catch(() => []),
    getCachedPlaces().catch(() => []),
    // The admin's seasonal transfer prices, for the transfer list below.
    loadTransferPrices().catch(() => null),
  ]);
  const rawById = new Map((rawTours || []).map((t) => [t.id, t]));
  const views = toTourViews(rawTours, "en", places);
  const dayTours = views.filter((v) => !v.isMultiDay);
  const multiDay = views.filter((v) => v.isMultiDay);
  const founded = COMPANY_PROFILE.foundedYear ? ` Operating since ${COMPANY_PROFILE.foundedYear}.` : "";

  const lines = [
    "# Georgia Trips",
    "",
    "> Batumi-based tour and transfer company in Georgia (the country): group and private day tours from Batumi across Adjara and West Georgia, multi-day trips on request, and private transfers with fixed per-vehicle prices. Booking is a free request confirmed by WhatsApp or phone; guests pay on the day of the tour or transfer.",
    "",
    `Georgia Trips (${SITE_URL}) is run by a local team at 27 Kutaisi Street, Batumi, Adjara, Georgia.${founded} The team works in Georgian, English, Russian, Turkish and Arabic, and the website is available in all five languages (/ka, /en, /ru, /tr, /ar).`,
    "",
    "## Key facts",
    "- Base: Batumi, Georgia. Pickup from hotels and addresses in Batumi, Gonio, Kvariati, Makhinjauri and Kobuleti; private tours can start from any other city, address, airport or station in Georgia on request.",
    "- Booking: free request on the website or WhatsApp; the team confirms by WhatsApp or phone. No prepayment — payment on the day.",
    "- Tours (group and private) must be booked at least 8 hours before they start.",
    "- Prices are in Georgian lari (₾, GEL). Group tours are priced per person; private tours and transfers per vehicle.",
    `- Vehicles (all with a professional driver): ${VEHICLE_KEYS.map((key) => `${getVehicleLabel(key)} (up to ${VEHICLES[key].capacityPax} passengers)`).join(", ")}.`,
    `- Contact: WhatsApp / phone ${PHONE_DISPLAY} (${WA_LINK}), email ${EMAIL}.`,
    "",
    `## Day tours from Batumi (${dayTours.length})`,
    ...dayTours.map((view) => tourLine(view, rawById.get(view.id), vehiclePrices)),
    "",
  ];

  if (multiDay.length) {
    lines.push(`## Multi-day tours (${multiDay.length})`, ...multiDay.map((view) => tourLine(view, rawById.get(view.id), vehiclePrices)), "");
  }

  lines.push(
    "## Private transfers (fixed price per vehicle, same price in both directions)",
    ...listedRoutes().map((route) => {
      const name = `${locationName(route.from, "en")} → ${locationName(route.to, "en")}`;
      const title = route.page ? `[${name}](${en(routePagePath(route.page))})` : name;
      return `- ${title}: ${seasonalFaresText(route.seasons, (f) => routeFaresText(f))}${route.note ? `. ${route.note}` : ""}`;
    }),
    "- Any other route in Georgia: also possible; the price depends on the distance and the road.",
    "",
    ...(transferRules ? [...[transferRulesText(pricesForSeason(seasonOf()).city), seasonRulesText(), ownerRulesText()].filter(Boolean), ""] : []),
    "## Guides",
    `- [Tours from Batumi](${en("/tours-from-batumi")}): day trips with hotel pickup`,
    `- [Private tours from Batumi](${en("/private-tours-batumi")}): own car and driver-guide, price per vehicle`,
    `- [Things to do in Batumi](${en("/things-to-do-in-batumi")}): sights, tips and places in Adjara`,
    `- [Waterfalls near Batumi](${en("/waterfalls-near-batumi")}): Makhuntseti and the waterfalls of mountain Adjara`,
    `- [Batumi Airport transfer](${en("/batumi-airport-transfer")}): prices from Batumi Airport (BUS)`,
    `- [Places](${en("/places")}): ${(places || []).length} places on our routes, with photos`,
    "",
    "## Travel blog",
    ...articleCards("en").map((card) => `- [${card.title}](${en(articlePath(card.slug))}): ${card.excerpt}`),
    "",
    "## About and contact",
    `- [About Georgia Trips](${en("/about")})`,
    `- [Contact](${en("/contact")})`,
    `- [Google reviews](${COMPANY_PROFILE.googleMapsUrl})`,
    ...SOCIAL_PROFILES.map((url) => `- ${url}`),
    ""
  );

  return lines.join("\n");
}
