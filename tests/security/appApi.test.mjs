// /api/app/*: what the Android app reads, and its "delete account" call.
import { test } from "node:test";
import assert from "node:assert/strict";

for (const key of ["FIREBASE_ADMIN_CLIENT_EMAIL", "FIREBASE_ADMIN_PRIVATE_KEY"]) delete process.env[key];
globalThis.fetch = async () => new Response("{}", { status: 400 });

const { SAMPLES } = await import("../../app/lib/server/devSamples.js");
const { appLanguage, appPlaceCard, appTour, appTourCard, parsePoint } = await import("../../app/lib/server/appPayload.js");
const account = await import("../../app/api/app/delete-account/route.js");
const { tours, places } = SAMPLES;

test("app: a tour card is plain text in the asked language", () => {
  for (const lang of ["ka", "en", "ru", "ar"]) {
    const card = appTourCard(tours[0], lang, places, {});
    assert.equal(card.title, tours[0].title[lang]);
    assert.ok(card.img.startsWith("https://"));
    assert.ok(card.durationHours > 0);
    assert.equal("desc" in card, false);
  }
});

test("app: a tour carries its stops, photos and vehicle prices", () => {
  const tour = appTour({ ...tours[0], privateVehiclePrices: { sedan: 300, jeep: 0 }, img: "/hero.webp", gallery: [] }, "en", places, {});
  assert.equal(tour.itinerary.length, tours[0].itinerary.length);
  assert.deepEqual(tour.vehiclePrices, { sedan: 300 });
  assert.match(tour.gallery[0].url, /^https:\/\/.+\/hero\.webp$/);
});

test("app: places, languages and points", () => {
  assert.equal(appPlaceCard(places[0], "en").title, places[0].title.en);
  assert.equal(appLanguage("xx"), "en");
  assert.deepEqual(parsePoint("41.61,41.59"), { lat: 41.61, lng: 41.59 });
  for (const bad of ["", ",", "0,0", "41.6", "a,b", "41.6,41.5,1", null]) assert.equal(parsePoint(bad), null);
});

test("app: an account is not deleted without a valid token, nor from another site", async () => {
  const call = (headers) => account.POST(new Request("https://www.georgiatrips.ge/api/app/delete-account", { method: "POST", headers: { host: "www.georgiatrips.ge", ...headers } }));
  assert.equal((await call({})).status, 401);
  assert.equal((await call({ authorization: "Bearer forged" })).status, 401);
  assert.equal((await call({ origin: "https://evil.example", authorization: "Bearer x" })).status, 403);
});

const push = await import("../../app/lib/server/customerPush.js");
const notify = await import("../../app/api/app/notify/route.js");

test("app: a traveller is told about a confirmed or cancelled booking only", () => {
  const booking = { bookingId: "GT-270101-AB3K", status: "confirmed", tourTitle: "ვარძია", trip: { date: "2027-01-10" } };
  const phone = { token: "t", lang: "ka" };
  assert.match(push.customerNotice(booking, phone).notification.title, /დადასტურდა/);
  assert.match(push.customerNotice({ ...booking, status: "cancelled" }, { ...phone, lang: "xx" }).notification.title, /cancelled/);
  assert.equal(push.customerNotice({ ...booking, status: "pending" }, phone), null);
  assert.equal(JSON.stringify(push.customerNotice({ ...booking, accessToken: "sec_1", customer: { phone: "599" } }, phone)).includes("sec_1"), false);
});

test("app: notifications need a phone token and the booking's own access token", async () => {
  const call = (body, headers) => notify.POST(new Request("https://www.georgiatrips.ge/api/app/notify", { method: "POST", headers: { host: "www.georgiatrips.ge", ...headers }, body: JSON.stringify(body) }));
  const token = "a".repeat(100);
  assert.equal((await call({ token: "short" })).status, 400);
  assert.equal((await call({ token, bookings: [] })).status, 400);
  assert.equal((await call({ token, bookings: [{ id: "../x", accessToken: "y" }] })).status, 400);
  assert.equal((await call({ token }, { origin: "https://evil.example" })).status, 403);
  assert.equal(push.sameSecret("", ""), false);
  assert.equal(push.sameSecret("sec_a", "sec_b"), false);
  assert.equal(push.sameSecret("sec_a", "sec_a"), true);
});
