// What pages send to the browser. Vercel bills every read of a cached page by
// its size (ISR reads, 8 KB units), so pages carry one language only. These
// tests check that a visitor still sees exactly the same texts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ka } from "../../app/lib/i18n/locales/ka.js";
import { en } from "../../app/lib/i18n/locales/en.js";
import { ru } from "../../app/lib/i18n/locales/ru.js";
import { tr } from "../../app/lib/i18n/locales/tr.js";
import { ar } from "../../app/lib/i18n/locales/ar.js";
import { SUPPORTED_LANGUAGES } from "../../app/lib/i18n/locale.js";
import { SAMPLES } from "../../app/lib/server/devSamples.js";
import {
  hotelCardPayload,
  inPageLanguage,
  placeCardPayload,
  placePagePayload,
  placesLinkedFrom,
  tourCardPayload,
  tourPagePayload,
} from "../../app/lib/server/clientPayload.js";
import { asLocalizedText, normalizeFirestoreTour } from "../../app/lib/toursShared.js";
import { getContentSlug } from "../../app/lib/slugs.js";
import { toTourView } from "../../app/lib/tourView.js";

const text = (name) => ({ ka: `${name} ქა`, en: `${name} en`, ru: `${name} ру`, tr: `${name} tr`, ar: `${name} عر` });

// Awkward on purpose: no stored slug, a missing and a blank translation, and
// photo captions written in another language than the stop they belong to.
const TOUR = {
  id: "abc123",
  title: text("Ridge Walk"),
  seoTitle: text("SEO"),
  desc: { ka: "აღწერა", en: "Description", ru: "  " },
  includedText: text("Water"),
  excludedText: { ka: "სადილი" },
  meetingPoint: text("Square"),
  duration: { ka: "2 დღე", en: "2 days" },
  destination: "აჭარა",
  destinations: ["აჭარა", text("Coast")],
  badge: { ka: "ახალი ტური", en: "New tour" },
  img: "https://example.com/main.jpg",
  hasGroup: true,
  hasPrivate: true,
  priceGroup: 80,
  pricePrivate: 400,
  privateVehiclePrices: { jeep: 600 },
  departureDates: [{ date: "2099-01-02", freeSeats: 5 }],
  itinerary: [
    { placeId: "p1", title: text("First Stop"), desc: text("Walk"), img: "https://example.com/1.jpg" },
    { title: text("Second Stop"), desc: { en: "Only English" }, img: "https://example.com/2.jpg" },
  ],
  gallery: [
    "https://example.com/plain.jpg",
    "",
    { url: "https://example.com/a.jpg", placeId: "p1", locationTitle: "First Stop ру" },
    { url: "https://example.com/b.jpg", locationTitle: "Second Stop ру" },
    { url: "https://example.com/c.jpg", locationTitle: "Hidden Lake tr" },
    { url: "https://example.com/d.jpg", locationTitle: text("Free Caption") },
  ],
};
const PLACES = [
  { id: "p1", slug: "first-stop", title: text("First Stop"), desc: text("Long"), region: "აჭარა", img: "https://example.com/p1.jpg" },
  { id: "p2", title: text("Hidden Lake"), desc: { ka: "ტბა" }, region: "გურია", img: "https://example.com/p2.jpg", gallery: ["https://example.com/p2.jpg"] },
];
const TOURS = [TOUR, ...SAMPLES.tours];
const ALL_PLACES = [...PLACES, ...SAMPLES.places];

const keyPaths = (node, path = "") =>
  Object.entries(node).flatMap(([key, value]) =>
    value && typeof value === "object" && !Array.isArray(value) ? keyPaths(value, `${path}${key}.`) : [`${path}${key}`]
  );

test("every language has every message: a page loads only its own file", () => {
  const expected = keyPaths(ka).sort();
  for (const [lang, messages] of Object.entries({ en, ru, tr, ar })) {
    assert.deepEqual(keyPaths(messages).sort(), expected, `${lang}.js and ka.js have different keys`);
  }
});

test("the message files are not written into the pages", () => {
  const document = readFileSync(new URL("../../app/components/site/SiteDocument.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(document, /messages=|locales\/|i18n\/translate"/);
});

test("inPageLanguage keeps what asLocalizedText shows", () => {
  const values = [text("X"), { ka: "მხოლოდ" }, { en: "only en" }, { ka: "ქა", ru: " " }, { ru: "ру", ar: "عر" }, "plain", "", null, 7];
  for (const lang of SUPPORTED_LANGUAGES) {
    for (const value of values) {
      for (const key of ["title", "desc"]) {
        assert.equal(asLocalizedText(inPageLanguage(value, lang, key), lang), asLocalizedText(value, lang));
      }
    }
  }
  assert.deepEqual(inPageLanguage(text("X"), "en", "desc"), { en: "X en" });
  assert.deepEqual(inPageLanguage(text("X"), "en", "title"), { en: "X en", ka: "X ქა" });
  assert.deepEqual(inPageLanguage({ jeep: 600, nested: [{ title: text("X") }] }, "ka"), { jeep: 600, nested: [{ title: { ka: "X ქა" } }] });
});

test("a tour page shows the same tour from the trimmed data", () => {
  // Raw copies kept beside the shown text; the page does not print them.
  const shown = (view) => ({
    ...view,
    seoTitle: undefined,
    itinerary: view.itinerary.map(({ rawTitle, ...stop }) => stop),
    galleryItems: view.galleryItems.map(({ rawLocationTitle, ...photo }) => photo),
  });
  const texts = ["includedText", "excludedText", "meetingPoint", "badge", "destinations", "tourSectionLabel"];
  const inLanguage = (view, lang) => ({
    ...shown(view),
    ...Object.fromEntries(texts.map((key) => [key, [].concat(view[key] ?? []).map((value) => asLocalizedText(value, lang))])),
  });
  for (const lang of SUPPORTED_LANGUAGES) {
    for (const tour of TOURS) {
      const full = normalizeFirestoreTour(tour, lang, ALL_PLACES);
      const page = normalizeFirestoreTour(tourPagePayload(tour, lang, ALL_PLACES), lang, placesLinkedFrom([tour], ALL_PLACES, lang));
      assert.deepEqual(inLanguage(page, lang), inLanguage(full, lang), `${tour.id} (${lang})`);
    }
  }
});

test("a tour card is the same, and links to the same page", () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    for (const tour of TOURS) {
      for (const options of [{}, { search: true }]) {
        const card = tourCardPayload(tour, lang, options);
        const { desc, startTime, ...expected } = toTourView(tour, lang, ALL_PLACES);
        const { desc: cardDesc, startTime: cardStart, ...actual } = toTourView(card, lang, ALL_PLACES);
        assert.deepEqual(actual, expected, `${tour.id} (${lang})`);
        if (options.search) assert.equal(cardDesc, desc);
      }
    }
  }
});

test("a place without a stored slug keeps its URL when its English title is not sent", () => {
  const place = PLACES[1];
  assert.equal(getContentSlug(place), "hidden-lake-en");
  for (const lang of SUPPORTED_LANGUAGES) {
    const page = placePagePayload(place, lang);
    assert.equal(placeCardPayload(place, lang).slug, "hidden-lake-en");
    assert.equal(page.slug, "hidden-lake-en");
    assert.equal(asLocalizedText(page.title, lang), asLocalizedText(place.title, lang));
    assert.equal(asLocalizedText(page.desc, lang), asLocalizedText(place.desc, lang));
    assert.deepEqual(page.gallery, place.gallery);
    assert.equal(placesLinkedFrom([{ itinerary: [{ placeId: "p2" }] }], PLACES, lang)[0].slug, "hidden-lake-en");
  }
});

test("catalog search still finds a name in any language", () => {
  assert.deepEqual(tourCardPayload(TOUR, "en", { search: true }).title, TOUR.title);
  assert.deepEqual(placeCardPayload(PLACES[0], "en", { search: true }).title, PLACES[0].title);
  assert.deepEqual(hotelCardPayload({ id: "h", name: text("Hotel"), desc: text("Stay") }, "ru"), {
    id: "h",
    name: text("Hotel"),
    desc: { ru: "Stay ру" },
  });
});

test("every logo the pages point to exists in the shared icon file", () => {
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const icons = read("app/components/Icons.js");
  const file = icons.match(/BRAND_ICONS = "([^"]+)"/)[1];
  const drawn = [...read(`public${file}`).matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
  const used = [
    ...[...icons.matchAll(/\$\{BRAND_ICONS\}#([a-z-]+)/g)].map((m) => m[1]),
    ...[...read("app/components/SocialIcons.js").matchAll(/<Glyph id="([^"]+)"/g)].map((m) => m[1]),
  ];
  assert.equal(used.length, 8);
  assert.deepEqual([...used].sort(), [...drawn].sort());
});
