// Trimmed copies of tours and places for client components. Pages used to pass
// whole documents (every language, every photo, every stop description), which
// made tour and place pages ~2 MB of HTML. Keep only what cards, filters and
// search actually read, in the page's own language: Vercel bills every read of
// a cached page by its size, so each extra language here is paid on every visit.
import { extractImageUrl, normalizeFirestoreTour } from "../toursShared";
import { getContentSlug } from "../slugs";
import { SUPPORTED_LANGUAGES } from "../i18n/locale";

const TOUR_CARD_FIELDS = [
  "id", "slug", "title", "img", "badge", "duration", "type", "isPopular", "isHotOffer", "hotOfferUntil", "isVip", "active", "hasGroup", "hasPrivate",
  "priceGroup", "pricePrivate", "groupMin", "groupMax", "privateGroupMin", "privateGroupMax", "departureDates",
  "destination", "destinations", "destinationLabel", "tourSection", "tourSectionLabel", "category", "tourNumber",
];

const hasText = (value) => typeof value === "string" && value.trim() !== "";

/** True for { ka: "…", en: "…" }: every key is one of the site's languages. */
function isLanguageMap(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => SUPPORTED_LANGUAGES.includes(key));
}

// Long texts, only ever shown: the page's language is enough. Short ones
// (names, regions, badges, durations) keep the Georgian text too, because
// filters and badges are matched by it.
const LONG_TEXTS = new Set(["desc", "description", "includedText", "excludedText", "meetingPoint"]);

/**
 * `value` without the languages the page does not show, at any depth. What
 * asLocalizedText(…, lang) returns stays the same: a missing translation keeps
 * the Georgian text, or whatever languages exist when there is no Georgian.
 */
export function inPageLanguage(value, lang, key = "") {
  if (Array.isArray(value)) return value.map((item) => inPageLanguage(item, lang, key));
  if (!value || typeof value !== "object") return value;
  if (isLanguageMap(value)) {
    const own = hasText(value[lang]);
    if (own && (lang === "ka" || LONG_TEXTS.has(key))) return { [lang]: value[lang] };
    if (!hasText(value.ka)) return value;
    return own ? { [lang]: value[lang], ka: value.ka } : { ka: value.ka };
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, inPageLanguage(v, lang, k)]));
}

function pick(source, fields) {
  const out = {};
  for (const key of fields) if (source?.[key] !== undefined) out[key] = source[key];
  return out;
}

/**
 * A tour as a card on a `lang` page needs it. `search` is for the catalog's
 * text search: it adds the description and keeps the title in every language,
 * so a tour is found by its name in any of them.
 */
export function tourCardPayload(tour, lang, { search = false } = {}) {
  return {
    ...inPageLanguage(pick(tour, TOUR_CARD_FIELDS), lang),
    // The URL of a tour without a stored slug comes from its English title.
    slug: getContentSlug(tour),
    ...(search ? { title: tour?.title, desc: inPageLanguage(tour?.desc, lang, "desc") } : {}),
    // A card shows one photo: the main one, or the first of the gallery.
    gallery: extractImageUrl(tour?.img) ? [] : (tour?.gallery || []).map(extractImageUrl).filter(Boolean).slice(0, 1),
    itinerary: (tour?.itinerary || []).map((stop) => ({ title: inPageLanguage(stop?.title, lang), placeId: stop?.placeId || "" })),
  };
}

/** The whole tour for its own page, in the page's language. */
export function tourPagePayload(tour, lang, places) {
  if (!tour) return tour;
  const { seoTitle, ...rest } = inPageLanguage(tour, lang);
  // A photo's caption can be stored in another language than the page's, and is
  // matched to a stop by name; so it is resolved here, with every language.
  const captions = normalizeFirestoreTour(tour, lang, places).galleryItems;
  let next = 0;
  const gallery = (Array.isArray(tour.gallery) ? tour.gallery : []).map((photo) => {
    if (!extractImageUrl(photo)) return photo;
    const caption = captions[next++]?.locationTitle;
    return typeof photo === "object" && caption ? { ...photo, locationTitle: caption } : photo;
  });
  return { ...rest, slug: getContentSlug(tour), gallery };
}

/** A place as a card on a `lang` page needs it; `search` as in tourCardPayload. */
export function placeCardPayload(place, lang, { search = false } = {}) {
  return {
    ...inPageLanguage(pick(place, ["id", "title", "img", "region", "isPopular"]), lang),
    slug: getContentSlug(place),
    ...(search ? { title: place?.title, desc: inPageLanguage(place?.desc, lang, "desc") } : {}),
  };
}

/** The place for its own page, in the page's language. */
export function placePagePayload(place, lang) {
  return {
    ...placeCardPayload(place, lang),
    desc: inPageLanguage(place?.desc, lang, "desc"),
    gallery: place?.gallery || [],
  };
}

/** A hotel in the page's language; its name in every one, for the text search. */
export function hotelCardPayload(hotel, lang) {
  return { ...inPageLanguage(hotel, lang), ...pick(hotel, ["name", "title"]) };
}

/** Places linked from these tours' stops and photos, with just their names. */
export function placesLinkedFrom(tours, places, lang) {
  const ids = new Set();
  for (const tour of tours || []) {
    for (const stop of tour?.itinerary || []) if (stop?.placeId) ids.add(stop.placeId);
    for (const photo of tour?.gallery || []) if (photo?.placeId) ids.add(photo.placeId);
  }
  return (places || []).filter((place) => ids.has(place.id))
    .map((place) => ({ id: place.id, slug: getContentSlug(place), title: inPageLanguage(place.title, lang) }));
}
