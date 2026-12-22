import { getContentSlug } from "../toursShared";
import { getRoutePage } from "./routePages";

// Which transfer pages help a reader of a place page get to that area.
const SETS = {
  batumi: ["batumi-airport-to-batumi", "kutaisi-airport-to-batumi", "tbilisi-airport-to-batumi"],
  kobuleti: ["batumi-to-kobuleti", "batumi-airport-to-batumi", "kutaisi-airport-to-batumi"],
  sarpi: ["batumi-to-sarpi-border", "batumi-airport-to-batumi", "kutaisi-airport-to-batumi"],
  guria: ["batumi-to-ureki-shekvetili", "batumi-to-kobuleti", "kutaisi-airport-to-batumi"],
  borjomi: ["batumi-to-borjomi", "tbilisi-to-borjomi", "kutaisi-airport-to-borjomi"],
  tbilisi: ["tbilisi-airport-to-tbilisi", "batumi-to-tbilisi", "kutaisi-airport-to-tbilisi"],
  martvili: ["batumi-to-martvili", "kutaisi-airport-to-kutaisi", "batumi-to-kutaisi"],
  kutaisi: ["kutaisi-airport-to-kutaisi", "batumi-to-kutaisi", "tbilisi-to-kutaisi"],
  gudauri: ["tbilisi-to-gudauri", "tbilisi-airport-to-gudauri", "batumi-to-gudauri"],
  kazbegi: ["tbilisi-to-kazbegi", "tbilisi-airport-to-kazbegi", "batumi-to-kazbegi"],
  kakheti: ["tbilisi-to-sighnaghi", "tbilisi-to-telavi"],
};

const BY_REGION = {
  "აჭარა": "batumi",
  "გურია": "guria",
  "სამცხე-ჯავახეთი": "borjomi",
  "თბილისი": "tbilisi",
  "სამეგრელო-ზემო სვანეთი": "martvili",
  "იმერეთი": "kutaisi",
  "მცხეთა-მთიანეთი": "kazbegi",
  "კახეთი": "kakheti",
};

// Places nearer to another route than the rest of their region.
const BY_SLUG = {
  kobuleti: "kobuleti",
  chakvi: "kobuleti",
  "kobuleti-trout-farm": "kobuleti",
  "petra-fortress": "kobuleti",
  "petra-fortress-lemonarium": "kobuleti",
  "banana-grove": "kobuleti",
  "the-fabulous-beach-of-tsikhisdziri": "kobuleti",
  sarpi: "sarpi",
  "sarpi-convent": "sarpi",
  kvariati: "sarpi",
  "gonio-cross": "sarpi",
  "gonio-apsaros-fortress": "sarpi",
  "green-lake-goderdzi": "batumi",
  "cave-of-prometheus": "kutaisi",
  mtskheta: "tbilisi",
  "monastery-of-the-cross": "tbilisi",
  "svetitskhovli-cathedral": "tbilisi",
  "panorama-of-gudauri": "gudauri",
  "ananur-castle": "gudauri",
  "zhinvali-reservoir": "gudauri",
  item: "gudauri", // Pasanauri; the slug is a leftover of its first title
};

const TITLE = {
  ka: "კერძო ტრანსფერი ამ მიმართულებით",
  en: "Private transfers in this area",
  ru: "Индивидуальные трансферы в этом направлении",
  tr: "Bu bölgeye özel transferler",
  ar: "توصيل خاص في هذه المنطقة",
};

/** { title, routes } for a place page, or null where no route page is near. */
export function transfersForPlace(place, lang) {
  const region = typeof place?.region === "string" ? place.region : place?.region?.ka;
  const set = SETS[BY_SLUG[getContentSlug(place)] || BY_REGION[region]];
  const routes = (set || []).map(getRoutePage).filter(Boolean);
  return routes.length ? { title: TITLE[lang] || TITLE.en, routes } : null;
}
