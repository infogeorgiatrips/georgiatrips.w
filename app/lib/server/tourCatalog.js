// The site's tours for the inbox assistant (ai/tourOffer.ts): titles, route
// and duration in every language of the site, and the prices.
import { getCachedPlaces, getCachedTours } from "./cachedData";
import { toTourViews } from "../tourView";
import { tourPath } from "../slugs";
import { getPrivateVehiclePrices, VEHICLE_KEYS, VEHICLES } from "../vehicles";
import { hasPrice } from "../ai/tourOffer.ts";

const LANGS = ["en", "ka", "ru", "tr", "ar"];

export async function tourCatalog() {
  const [raw, places] = await Promise.all([getCachedTours().catch(() => []), getCachedPlaces().catch(() => [])]);
  const tours = new Map();
  for (const lang of LANGS) {
    for (const v of toTourViews(raw, lang, places)) {
      const t = tours.get(v.id) || { id: v.id, titles: {}, durations: {}, stops: {} };
      if (lang === "en") {
        Object.assign(t, {
          path: tourPath(v),
          startTime: /(?<!\d)\d{1,2}[:.]\d{2}(?!\d)/.exec(v.startTime)?.[0].replace(".", ":") || "",
          multiDay: v.isMultiDay,
          groupPrice: v.groupPrice || 0,
          groupDates: v.departures.filter((d) => d.freeSeats !== 0).map((d) => d.date),
          privatePrice: v.privatePrice || 0,
          privateMax: v.privateMax || 0,
        });
      }
      t.titles[lang] = v.title;
      t.durations[lang] = v.duration || "";
      t.stops[lang] = v.stops || [];
      tours.set(v.id, t);
    }
  }
  const known = (places || []).flatMap((p) => (p?.title && typeof p.title === "object" ? Object.values(p.title) : [p?.title])).filter((x) => typeof x === "string" && x);
  for (const r of raw || []) {
    const t = tours.get(r.id);
    if (!t) continue;
    t.known = known;
    const prices = getPrivateVehiclePrices(r);
    // A tour may take fewer people than the car has seats.
    t.cars = VEHICLE_KEYS.filter((k) => prices[k]).map((k) => ({ vehicle: k, price: prices[k], seats: Math.min(VEHICLES[k].capacityPax, t.privateMax || Infinity) }));
  }
  return [...tours.values()].filter((t) => t.cars && t.path && hasPrice(t));
}
