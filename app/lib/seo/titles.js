// Search-result titles and descriptions, shared by every page.

export const BRAND_SUFFIX = " | GeorgiaTrips";

// Google cuts titles by pixel width, at roughly 60–65 Latin characters.
const MAX_TITLE = 65;

/**
 * Drops the brand from a title that would be cut off with it: the words people
 * search for matter more, and Google prints the site name above every result.
 */
export function fitTitle(title) {
  const text = String(title || "");
  return text.length > MAX_TITLE && text.endsWith(BRAND_SUFFIX) ? text.slice(0, -BRAND_SUFFIX.length) : text;
}

/** Meta description: whole sentences when they fit, else cut at a word with "…". */
export function toMetaDescription(text, max = 158, min = 90) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  let end = 0;
  // "14. yüzyılda" is an ordinal in Turkish, not the end of a sentence.
  for (const match of clean.matchAll(/(?<!\d)[.!?؟](?=\s)/g)) {
    if (match.index + 1 > max) break;
    end = match.index + 1;
  }
  if (end >= min) return clean.slice(0, end);
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 25)).replace(/[\s,.;:–—-]+$/, "")}…`;
}

const PLACE_TITLE = {
  ka: (name, region, tours) => `${name}${region} — ${tours ? "ფოტოები და ტურები" : "ფოტოები და აღწერა"}`,
  en: (name, region, tours) => `${name}${region} – ${tours ? "Photos & Tours" : "Photos & Info"}`,
  ru: (name, region, tours) => `${name}${region} — ${tours ? "фото и туры" : "фото и описание"}`,
  tr: (name, region, tours) => `${name}${region} – ${tours ? "Fotoğraflar ve Turlar" : "Fotoğraflar ve Bilgiler"}`,
  ar: (name, region, tours) => `${name}${region} – ${tours ? "صور وجولات" : "صور ومعلومات"}`,
};

const COUNTRY = { ka: "", en: "Georgia", ru: "Грузия", tr: "Gürcistan", ar: "جورجيا" };

/**
 * "Martvili Canyon (Samegrelo-Zemo Svaneti, Georgia) – Photos & Tours".
 * The country tells the reader (and Google) which Georgia is meant.
 */
export function placeTitle({ name, region, lang, hasTours, inGeorgia = true }) {
  const country = inGeorgia ? COUNTRY[lang] ?? COUNTRY.en : "";
  // "Tbilisi (Tbilisi, Georgia)" says nothing twice.
  const where = [name.includes(region) ? "" : region, country].filter(Boolean).join(lang === "ar" ? "، " : ", ");
  const build = PLACE_TITLE[lang] || PLACE_TITLE.en;
  const full = build(name, where ? ` (${where})` : "", hasTours);
  // Longer names keep the country and give up the region, then the ending.
  const short = country ? `${name}, ${country}` : name;
  const title = [full, build(short, "", hasTours)].find((text) => text.length <= MAX_TITLE) || short;
  return `${title}${BRAND_SUFFIX}`;
}
