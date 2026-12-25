// Cookie consent: no tracker starts, stores or sends anything before "Accept",
// and "Decline" stops them and deletes their cookies.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_GA_ID = "G-TEST";

class FakeStorage {
  #data = new Map();
  getItem(key) { return this.#data.has(key) ? this.#data.get(key) : null; }
  setItem(key, value) { this.#data.set(key, String(value)); }
  removeItem(key) { this.#data.delete(key); }
  keys() { return [...this.#data.keys()]; }
}

let cookies;
function freshBrowser(url = "https://www.georgiatrips.ge/en/tours/x?fbclid=abc&utm_source=meta") {
  cookies = new Map();
  const events = new EventTarget();
  const { pathname, search, hostname, href } = new URL(url);
  globalThis.window = Object.assign(events, {
    localStorage: new FakeStorage(),
    sessionStorage: new FakeStorage(),
    location: { pathname, search, hostname, href },
  });
  globalThis.localStorage = window.localStorage;
  globalThis.sessionStorage = window.sessionStorage;
  globalThis.document = {
    referrer: "",
    get cookie() { return [...cookies].map(([k, v]) => `${k}=${v}`).join("; "); },
    set cookie(text) {
      const [pair, ...rest] = text.split("; ");
      const [name, value] = pair.split("=");
      if (rest.includes("max-age=0")) cookies.delete(name);
      else cookies.set(name, value);
    },
  };
}

// Modules keep the page's state, so every test loads its own copy.
let copy = 0;
const load = (file) => import(`../../app/lib/${file}?copy=${copy}`);

beforeEach(() => {
  copy += 1;
  freshBrowser();
  saveConsent(null); // The answer kept in memory by the previous test.
  freshBrowser();
});

const { CONSENT_KEY, readConsent, saveConsent } = await import("../../app/lib/consent.js");

test("an old \"accepted\" and anything unknown count as not answered", () => {
  assert.equal(readConsent(), null);
  for (const value of ["accepted", "true", ""]) {
    window.localStorage.setItem(CONSENT_KEY, value);
    assert.equal(readConsent(), null);
  }
  saveConsent("declined");
  assert.equal(readConsent(), "declined");
  saveConsent("granted");
  assert.equal(readConsent(), "granted");
});

test("without an answer nothing is started or stored", async () => {
  const { trackEvent, trackPageView, mayTrack } = await load("analytics.js");
  trackPageView();
  await trackEvent("view_tour_detail", { tourId: "1" });
  assert.equal(mayTrack(), false);
  assert.equal(window.fbq, undefined);
  assert.equal(window.gtag, undefined);
  assert.equal(window.dataLayer, undefined);
  assert.deepEqual(window.localStorage.keys(), []);
});

test("\"Accept\" sends the page view and the events of this page", async () => {
  const { trackEvent, trackPageView } = await load("analytics.js");
  await trackEvent("view_tour_detail", { tourId: "1", tourTitle: "T", price: 100 });
  saveConsent("granted");
  trackPageView();
  const calls = window.fbq.queue.map((args) => args[1]);
  assert.deepEqual(calls, ["4302985556633819", "PageView", "ViewContent"]);
  const ga = window.dataLayer.map((args) => [...args].slice(0, 2).join(" "));
  assert.ok(ga.includes("config G-TEST") && ga.includes("event view_item"), ga.join("|"));
  trackPageView();
  assert.equal(window.fbq.queue.length, 3, "the same address is counted once");
});

test("\"Decline\" sends nothing, also after an earlier \"Accept\"", async () => {
  const { trackEvent, trackPageView, stopTrackers } = await load("analytics.js");
  saveConsent("granted");
  trackPageView();
  for (const name of ["_ga", "_ga_TEST", "_fbp", "_gcl_au", "session"]) cookies.set(name, "1");
  window.localStorage.setItem("lastExternalReferrer", "empty"); // Written by the Meta Pixel.
  saveConsent("declined");
  stopTrackers();
  assert.deepEqual([...cookies.keys()], ["session"]);
  assert.deepEqual(window.localStorage.keys(), [CONSENT_KEY]);
  assert.equal(window["ga-disable-G-TEST"], true);
  const sent = window.dataLayer.length;
  await trackEvent("click_whatsapp", {});
  trackPageView();
  assert.equal(window.fbq.queue.length, 0);
  assert.equal(window.dataLayer.length, sent);
});

test("the team's devices are never counted", async () => {
  const { trackEvent, trackPageView, setTrackingDisabled } = await load("analytics.js");
  setTrackingDisabled(true);
  saveConsent("granted");
  trackPageView();
  await trackEvent("click_call", {});
  assert.equal(window.fbq, undefined);
});

test("a booking request is a lead for Meta and Google, never a purchase", async () => {
  const { toMetaEvent, toGa4Event } = await load("analytics.js");
  for (const name of ["book_tour_success", "book_transfer_success"]) {
    const [, metaName, data, options] = toMetaEvent(name, { eventId: "B1", price: 250, vehicle: "V", pickup: "A", dropoff: "B" });
    assert.equal(metaName, "Lead");
    assert.deepEqual([data.value, data.currency, options.eventID], [250, "GEL", "B1"]);
    assert.equal(toGa4Event(name, { eventId: "B1", price: 250 })[0], "generate_lead");
  }
});

test("ad click ids are kept only after \"Accept\"", async () => {
  const { captureMarketingParams, getStoredMarketingAttribution, clearStoredAttribution } = await load("utmTracker.js");
  captureMarketingParams();
  assert.deepEqual(window.localStorage.keys(), []);
  assert.doesNotMatch(JSON.stringify(getStoredMarketingAttribution() ?? {}), /abc/);
  saveConsent("granted");
  captureMarketingParams();
  assert.match(JSON.stringify(getStoredMarketingAttribution()), /abc/);
  clearStoredAttribution();
  assert.deepEqual(window.localStorage.keys().filter((key) => key !== CONSENT_KEY), []);
});

test("Firebase is only needed where a session may exist", async () => {
  const { mayBeSignedIn } = await load("authSession.js");
  assert.equal(mayBeSignedIn(), false);
  // Object.keys() of the real localStorage lists the stored keys.
  globalThis.localStorage = { getItem: () => null, "firebase:authUser:key:[DEFAULT]": "{}" };
  assert.equal(mayBeSignedIn(), true);
  globalThis.localStorage = { getItem: () => "true" };
  assert.equal(mayBeSignedIn(), true);
});
