// Data for the GeorgiaTrips Android app (ge.georgiatrips.app), already in one
// language and ready to show. The app cannot read Firestore itself, and it must
// not repeat the site's own rules (titles, regions, badges, prices), so it asks
// /api/app/* and gets the same view model the site's cards use.
import { toTourView } from "../tourView";
import { asLocalizedText, normalizeFirestoreTour } from "../toursShared";
import { formatRegionName } from "../placesMeta";
import { getContentSlug } from "../slugs";
import { getPrivateVehiclePrices } from "../vehicles";
import { SITE_URL } from "../siteConfig";

export const APP_LANGUAGES = ["ka", "en", "ru", "tr", "ar"];

// Repeated requests are answered by the CDN and rarely start a function. A price
// changed in the admin panel reaches the phones within minutes; the booking
// endpoint works the price out again anyway.
export const APP_CACHE = { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" };

// The app also shows roubles, which the site does not (currency/rates.js).
// Roubles per 1 GEL, National Bank of Georgia rate of 1 January 2027.
export const RUB_RATE = 32.4;

export function appLanguage(value) {
  return APP_LANGUAGES.includes(value) ? value : "en";
}

const absolute = (url) => (typeof url === "string" && url.startsWith("/") ? `${SITE_URL}${url}` : url || "");
const text = (value, lang) => asLocalizedText(value, lang) || asLocalizedText(value, "ka") || "";

export function appTourCard(raw, lang, places, badges) {
  const view = toTourView(raw, lang, places, badges);
  if (!view) return null;
  const { desc, startTime, nextDeparture, hotOfferUntil, ...card } = view;
  return {
    ...card,
    img: absolute(view.img),
    section: typeof raw.tourSection === "string" ? raw.tourSection : raw.category || "",
    durationHours: Number(raw.durationHours) || Number(String(text(raw.duration, "ka")).match(/\d+(?:\.\d+)?/)?.[0]) || 0,
    placeIds: (raw.itinerary || []).map((stop) => stop?.placeId).filter(Boolean),
  };
}

export function appTour(raw, lang, places, badges) {
  const card = appTourCard(raw, lang, places, badges);
  if (!card) return null;
  const full = normalizeFirestoreTour(raw, lang, places);
  return {
    ...card,
    desc: full.desc,
    startTime: typeof raw.startTime === "string" ? raw.startTime.trim() : "",
    departure: text(raw.departure, lang),
    meetingPoint: text(raw.meetingPoint, lang),
    included: text(raw.includedText, lang),
    excluded: text(raw.excludedText, lang),
    groupMin: full.groupMin,
    privateMin: full.privateGroupMin,
    vehiclePrices: getPrivateVehiclePrices(raw),
    gallery: full.galleryItems.map((photo) => ({ url: absolute(photo.url), caption: photo.locationTitle })),
    itinerary: full.itinerary.map((stop) => ({
      title: stop.title,
      desc: stop.desc,
      img: absolute(stop.img),
      placeId: stop.placeId,
    })),
  };
}

export function appPlaceCard(place, lang) {
  return {
    id: place.id,
    slug: getContentSlug(place),
    title: text(place.title, lang),
    region: typeof place.region === "string" ? formatRegionName(place.region, lang) : text(place.region, lang),
    img: absolute(place.img),
    isPopular: Boolean(place.isPopular),
  };
}

export function appPlace(place, lang) {
  return { ...appPlaceCard(place, lang), desc: text(place.desc, lang), gallery: (place.gallery || []).map(absolute) };
}

export function appHotel(hotel, lang) {
  return {
    id: hotel.id,
    name: text(hotel.name, lang),
    desc: text(hotel.desc, lang),
    city: text(hotel.city, lang),
    priceFrom: hotel.priceFrom,
    rating: hotel.rating,
    bookingUrl: hotel.bookingUrl,
    img: absolute(hotel.img),
    isFeatured: hotel.isFeatured,
  };
}

/** "41.61,41.59" → { lat, lng } in and around Georgia, or null. */
export function parsePoint(value) {
  const parts = String(value || "").split(",");
  if (parts.length !== 2 || parts.some((part) => !part.trim())) return null;
  const [lat, lng] = parts.map(Number);
  if (!(lat >= 40.8 && lat <= 43.8 && lng >= 39.8 && lng <= 46.9)) return null;
  return { lat, lng };
}
