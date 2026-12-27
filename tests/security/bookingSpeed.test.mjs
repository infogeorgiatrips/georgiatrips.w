// Sending a booking used to take up to 45 seconds: the bot check started only
// after the button was pressed, and Firebase was loaded for signed-in visitors
// who had no coupon. The browser, Turnstile and the server are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "site-key";
const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
let firebaseLoads = 0;
mock.module(at("firebase.js"), {
  exports: { auth: { authStateReady: async () => void firebaseLoads++, currentUser: { getIdToken: async () => "id-token" } } },
});

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
let widgets, sent, stuck;
globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, remove() {} }), body: { appendChild() {} } };
globalThis.window = globalThis;
globalThis.localStorage = store();
globalThis.sessionStorage = store();
globalThis.turnstile = {
  render: (_h, o) => {
    widgets.push(o);
    if (!stuck) setTimeout(() => o.callback(`token-${widgets.length}`), 20);
    return widgets.length;
  },
  remove() {},
};
globalThis.fetch = async (_url, init) => {
  sent.push({ headers: init.headers, body: JSON.parse(init.body) });
  return Response.json({ success: true, bookingId: "GT-1", accessToken: "a", booking: { bookingId: "GT-1", totalPrice: 5 } });
};
const { createBooking, warmBooking, rememberBooking, recallBooking } = await import("../../app/lib/createBooking.js");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
beforeEach(() => {
  [widgets, sent, stuck, firebaseLoads] = [[], [], false, 0];
  localStorage.setItem("gt_user_logged_in", "true");
});

test("the check runs while the form is filled in, once; its token is used once", async () => {
  await warmBooking();
  await warmBooking();
  await wait(40);
  assert.equal(widgets.length, 1);
  assert.equal((await createBooking({ phone: "1" })).bookingId, "GT-1");
  assert.equal(widgets.length, 1, "no new check after the button");
  assert.equal(sent[0].body.turnstileToken, "token-1");
  await createBooking({ phone: "1" });
  assert.equal(sent[1].body.turnstileToken, "token-2");
});

test("Firebase is loaded only for a coupon", async () => {
  await createBooking({ phone: "1", couponCode: null });
  assert.equal(firebaseLoads, 0);
  assert.equal(sent[0].headers.Authorization, undefined);
  await createBooking({ phone: "1", couponCode: "TEN" });
  assert.equal(sent[1].headers.Authorization, "Bearer id-token");
});

test("a check that never ends: sent without it after 8 seconds; longer when a click is asked for", async (t) => {
  stuck = true;
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  const first = createBooking({ phone: "1" });
  await settle();
  t.mock.timers.tick(7000);
  await settle();
  assert.equal(sent.length, 0);
  t.mock.timers.tick(1400);
  await first;
  assert.equal(sent[0].body.turnstileToken, undefined);

  const second = createBooking({ phone: "1" });
  await settle();
  widgets.at(-1)["before-interactive-callback"]();
  t.mock.timers.tick(30000);
  await settle();
  assert.equal(sent.length, 1);
  widgets.at(-1).callback("clicked");
  await second;
  assert.equal(sent[1].body.turnstileToken, "clicked");
});

test("the success page has the booking at once, in this tab only", () => {
  assert.equal(recallBooking("GT-9"), null);
  rememberBooking({ bookingId: "GT-9", totalPrice: 7 });
  assert.equal(recallBooking("GT-9").totalPrice, 7);
});
