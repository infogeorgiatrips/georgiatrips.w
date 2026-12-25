// Search titles, descriptions, share images and the corrected place texts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitTitle, placeTitle, toMetaDescription } from "../../app/lib/seo/titles.js";
import { curatedTourTitle } from "../../app/lib/seo/tourTitles.js";
import { shareImage } from "../../app/lib/siteConfig.js";
import { correctPlace, correctTour, textHash } from "../../app/lib/content/textFixes.js";
import INDEX from "../../app/lib/content/textFixIndex.json";
import en from "../../app/lib/content/placeTexts/en.js";
import ka from "../../app/lib/content/placeTexts/ka.js";
import ru from "../../app/lib/content/placeTexts/ru.js";
import tr from "../../app/lib/content/placeTexts/tr.js";
import ar from "../../app/lib/content/placeTexts/ar.js";
import tourTexts from "../../app/lib/content/tourTexts.js";
import { ROUTE_PAGES } from "../../app/lib/transfers/routePages.js";
import { transfersForPlace } from "../../app/lib/transfers/placeRoutes.js";
import howTo from "../../app/lib/blog/articles/how-to-get-to-batumi.js";
import bestTime from "../../app/lib/blog/articles/best-time-to-visit-batumi.js";

test("fitTitle drops the brand only from titles that would be cut", () => {
  assert.equal(fitTitle("Short | GeorgiaTrips"), "Short | GeorgiaTrips");
  const long = "x".repeat(55);
  assert.equal(fitTitle(`${long} | GeorgiaTrips`), long);
});

test("toMetaDescription never cuts a word and stays short", () => {
  const text = "One sentence that is quite long and says something useful about the place itself. Another one follows here with more words, and then a third clause that goes past the limit.";
  const out = toMetaDescription(text);
  assert.ok(out.length <= 158);
  assert.ok(text.startsWith(out.replace(/…$/, "")));
  const noStops = "word ".repeat(80);
  assert.match(toMetaDescription(noStops), /word…$/);
  assert.equal(toMetaDescription("  short \n text "), "short text");
});

test("placeTitle names the country, but not for places in Turkey", () => {
  assert.equal(placeTitle({ name: "Bodbe", region: "Kakheti", lang: "en", hasTours: true }), "Bodbe (Kakheti, Georgia) – Photos & Tours | GeorgiaTrips");
  assert.equal(placeTitle({ name: "Tbilisi", region: "Tbilisi", lang: "en", hasTours: false }), "Tbilisi (Georgia) – Photos & Info | GeorgiaTrips");
  assert.doesNotMatch(placeTitle({ name: "Uzungöl", region: "Turkey", lang: "en", hasTours: false, inGeorgia: false }), /\(.*Georgia\b/);
});

test("a renamed tour loses its curated title", () => {
  const tour = { id: "KpF0AvDOjvEKvcByIIJk", title: { ka: "მახუნცეთის ჩანჩქერი და თამარის ხიდი" } };
  assert.ok(curatedTourTitle(tour, "en"));
  assert.equal(curatedTourTitle({ ...tour, title: { ka: "სხვა" } }, "en"), "");
});

test("shareImage crops Cloudinary photos and claims no size for others", () => {
  const out = shareImage("https://res.cloudinary.com/demo/image/upload/v17/places/a.webp");
  assert.equal(out.url, "https://res.cloudinary.com/demo/image/upload/c_fill,w_1200,h_630,q_auto,f_jpg/v17/places/a.webp");
  assert.equal(out.width, 1200);
  assert.deepEqual(shareImage("https://www.georgiatrips.ge/hero.webp"), { url: "https://www.georgiatrips.ge/hero.webp" });
});

test("every correction in the index exists", () => {
  const places = { en, ka, ru, tr, ar };
  for (const [key, ref] of Object.entries(INDEX)) {
    const lang = key.split(":")[0];
    const [kind, name, field] = ref.split(".");
    const text = kind === "tour" ? tourTexts[name]?.[lang]?.[field] : places[lang][name]?.[field];
    assert.ok(text, `${key} → ${ref}`);
    assert.equal(INDEX[`${lang}:${textHash(text)}`], undefined, `${ref} would be corrected twice`);
  }
});

test("an owner's own text is never replaced", () => {
  const place = { id: "x", slug: "x", title: { en: "My title" }, desc: { en: "My own words", ka: "ჩემი ტექსტი" } };
  assert.equal(correctPlace(place), place);
  const tour = { id: "t", desc: { en: "Mine" }, itinerary: [{ title: { en: "Stop" }, desc: { en: "Mine too" } }] };
  assert.deepEqual(correctTour(tour), tour);
  assert.equal(correctPlace(null), null);
});

test("transfer links point at existing route pages", () => {
  const slugs = new Set(ROUTE_PAGES.map((r) => r.slug));
  for (const region of ["აჭარა", "გურია", "თბილისი", "იმერეთი", "კახეთი", "მცხეთა-მთიანეთი", "სამცხე-ჯავახეთი", "სამეგრელო-ზემო სვანეთი"]) {
    const links = transfersForPlace({ slug: "some-place", region: { ka: region } }, "en");
    assert.ok(links?.routes.length >= 2, region);
  }
  assert.equal(transfersForPlace({ slug: "uzungol", region: { ka: "თურქეთი" } }, "en"), null);
  for (const article of [howTo, bestTime]) {
    for (const [lang, copy] of Object.entries(article.i18n)) {
      assert.ok(copy.metaTitle.length <= 65, `${article.slug} ${lang} title`);
      assert.ok(copy.description.length <= 170, `${article.slug} ${lang} description ${copy.description.length}`);
      for (const section of copy.sections) for (const slug of section.routes || []) assert.ok(slugs.has(slug), slug);
    }
  }
});

test("no guide promises a year in its search title", async () => {
  const { BLOG_SLUGS, getArticle } = await import("../../app/lib/blog/index.js");
  for (const slug of BLOG_SLUGS) {
    assert.doesNotMatch(JSON.stringify(getArticle(slug), (key, value) => (key === "published" || key === "updated" ? undefined : value)).match(/"metaTitle":"[^"]*"/g)?.join(" ") || "", /20\d\d/, slug);
  }
});
