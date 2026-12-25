// Transfer route pages: every route has its own content, and the service facts
// written there are the owner's rules.
import test from "node:test";
import assert from "node:assert/strict";
import DEV_PLACES from "../../app/lib/server/devPlaces.json";
import { getArticle } from "../../app/lib/blog/index.js";
import { TRANSFER_RULES } from "../../app/lib/transfers/priceList.js";
import { ROUTE_PAGES, locationName, quoteRoutePage } from "../../app/lib/transfers/routePages.js";
import { ROUTE_PLACES, routeTrip, tripCopy, tripFaqs } from "../../app/lib/transfers/routeDetails.js";

const LANGS = ["ka", "en", "ru", "tr", "ar"];
const place = (slug) => ({ id: slug, slug, title: { en: slug } });
const slugOf = (item) => item.slug;
const allPlaces = [...new Set(Object.values(ROUTE_PLACES).flatMap(({ along = [], there = [] }) => [...along, ...there]))].map(place);

function pageOf(route, lang) {
  const trip = routeTrip(route, allPlaces, slugOf);
  const copy = tripCopy(lang);
  const names = trip.along.map((p) => p.slug).join(", ");
  return { trip, included: copy.included(trip), faqs: tripFaqs(copy, locationName(route.from, lang), quoteRoutePage(route, lang), trip, names) };
}

test("places are listed for existing routes only, once per page, up to three in a row", () => {
  const slugs = new Set(ROUTE_PAGES.map((route) => route.slug));
  for (const [slug, { along = [], there = [] }] of Object.entries(ROUTE_PLACES)) {
    assert.ok(slugs.has(slug), slug);
    const listed = [...along, ...there];
    assert.equal(new Set(listed).size, listed.length, `${slug} repeats a place`);
    assert.ok(along.length <= 3 && there.length <= 3, slug);
  }
});

test("the place slugs exist in the site's sample of places", () => {
  // On the live site, but not in the sample used for local builds.
  const liveOnly = ["petra-fortress", "martvili-canyon"];
  const known = new Set([...DEV_PLACES.map((p) => p.slug || p.id), ...liveOnly]);
  assert.deepEqual(allPlaces.map((p) => p.slug).filter((slug) => !known.has(slug)), []);
});

test("a place that left the site is skipped, and no places at all still makes a page", () => {
  const route = ROUTE_PAGES.find((r) => r.slug === "batumi-to-tbilisi");
  assert.deepEqual(routeTrip(route, [place("uplistsikhe")], slugOf).along.map(slugOf), ["uplistsikhe"]);
  const empty = routeTrip(route, [], slugOf);
  assert.deepEqual([empty.along, empty.there], [[], []]);
  assert.doesNotMatch(tripCopy("en").stops("").a, /Close to this road|undefined/);
});

test("the driver waits in the arrivals hall at airports and at the door elsewhere", () => {
  for (const route of ROUTE_PAGES) {
    const { included, faqs, trip } = pageOf(route, "en");
    const text = [...included, ...faqs.map((f) => f.a)].join(" ");
    assert.equal(/arrivals hall/.test(text), route.from.endsWith("_airport"), route.slug);
    assert.equal(/45 minutes/.test(text), trip.fromAirport, route.slug);
    assert.equal(faqs.some((f) => /catch my flight/.test(f.q)), route.to.endsWith("_airport"), route.slug);
  }
});

test("every language has the same questions, without gaps", () => {
  for (const route of ROUTE_PAGES) {
    const count = pageOf(route, "en").faqs.length;
    for (const lang of LANGS) {
      const { included, faqs } = pageOf(route, lang);
      assert.equal(faqs.length, count, `${route.slug} ${lang}`);
      assert.equal(included.length, 5);
      for (const text of [...included, ...faqs.flatMap((f) => [f.q, f.a])]) {
        assert.ok(text.trim().length > 5 && !/undefined|\[object|NaN/.test(text), `${route.slug} ${lang}: ${text}`);
      }
      assert.equal(new Set(faqs.map((f) => f.q)).size, faqs.length);
    }
  }
});

test("the numbers are the owner's rules", () => {
  const rules = TRANSFER_RULES.join("\n");
  assert.match(rules, /45 minutes at the airport.*15 minutes at any other address/);
  assert.match(rules, /extra stop costs 25 ₾/);
  assert.match(rules, /less than 12 hours before pickup costs 30%/);
  for (const lang of LANGS) {
    const copy = tripCopy(lang);
    assert.match(copy.meetAirport("X").a, /45/);
    assert.match(copy.meetAddress("X").a, /15/);
    assert.match(copy.stops("").a, /25/);
    assert.match(copy.alongDesc, /25/);
    assert.match(copy.cancel.a, /12[\s\S]*30/);
  }
});

test("guides point at articles that exist", () => {
  for (const route of ROUTE_PAGES) {
    const { guide } = routeTrip(route, [], slugOf);
    if (guide) assert.ok(getArticle(guide), guide);
  }
});
