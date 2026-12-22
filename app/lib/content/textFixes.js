// Corrected texts for places and tours whose stored translations were
// machine-made ("B.C." had become "British Columbia"), or described another
// place. Server only: pages read places and tours through cachedData.js, which
// passes them through here.
//
// A correction replaces a text only while Firestore still holds exactly the old
// one (matched by hash, textFixIndex.json). As soon as the owner edits that
// text in the admin panel, the hash no longer matches and the edit is shown.
import INDEX from "./textFixIndex.json";
import { getContentSlug } from "../toursShared";
import en from "./placeTexts/en";
import ka from "./placeTexts/ka";
import ru from "./placeTexts/ru";
import tr from "./placeTexts/tr";
import ar from "./placeTexts/ar";
import tourTexts from "./tourTexts";

const PLACE_TEXTS = { en, ka, ru, tr, ar };

/** 53-bit string hash (cyrb53), written in base 36. */
export function textHash(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// "@<id>" entries win: two places can hold the same wrong text.
function correctedText(lang, text, id) {
  if (typeof text !== "string" || !text) return text;
  const textKey = `${lang}:${textHash(text)}`;
  const ref = INDEX[`${textKey}@${id}`] || INDEX[textKey];
  if (!ref) return text;
  const [kind, key, field] = ref.split(".");
  const found = kind === "tour" ? tourTexts[key]?.[lang]?.[field] : PLACE_TEXTS[lang]?.[key]?.[field];
  return found || text;
}

function correctedField(value, id) {
  if (!value || typeof value !== "object") return value;
  let changed = false;
  const out = {};
  for (const [lang, text] of Object.entries(value)) {
    out[lang] = correctedText(lang, text, id);
    if (out[lang] !== text) changed = true;
  }
  return changed ? out : value;
}

function correctTitleAndDesc(item, id) {
  const title = correctedField(item.title, id);
  const desc = correctedField(item.desc, id);
  return title === item.title && desc === item.desc ? item : { ...item, title, desc };
}

/** A place with its corrected title and description; the URL never changes. */
export function correctPlace(place) {
  if (!place) return place;
  const fixed = correctTitleAndDesc(place, place.id);
  // A place without a stored slug gets it from the English title, so the slug
  // of the original title is kept when that title is corrected.
  return fixed.title === place.title ? fixed : { ...fixed, slug: getContentSlug(place) };
}

/** A tour with its corrected description and stops; title and URL stay as they are. */
export function correctTour(tour) {
  if (!tour) return tour;
  const desc = correctedField(tour.desc);
  const itinerary = Array.isArray(tour.itinerary)
    ? tour.itinerary.map((stop) => (stop && typeof stop === "object" ? correctTitleAndDesc(stop, stop.placeId) : stop))
    : tour.itinerary;
  return { ...tour, desc, itinerary };
}
