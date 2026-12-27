// What stops a bot with many addresses or made-up accounts: the site-wide
// budget for bookings that did not pass Turnstile, confirmed accounts for
// uploads and coupons, the coupon lookup, and server-side content reads.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "DATABASE_URL", "FIREBASE_ADMIN_CLIENT_EMAIL", "FIREBASE_ADMIN_PRIVATE_KEY"]) delete process.env[key];
Object.assign(process.env, { CLOUDINARY_CLOUD_NAME: "c", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s" });

const at = (path) => new URL(`../../${path}`, import.meta.url).href;
let docs, alerts, account, uploads;
mock.module(at("app/lib/server/serverStore.js"), {
  exports: {
    SERVER_TIME: Symbol("t"),
    readDoc: async (c, id) => docs.get(`${c}/${id}`) || null,
    writeDoc: async (c, id, data) => void docs.set(`${c}/${id}`, data),
    createDoc: async (c, id, data) => !docs.has(`${c}/${id}`) && Boolean(docs.set(`${c}/${id}`, data)),
    findOne: async () => null,
    countWhere: async () => 0,
  },
});
mock.module(at("app/lib/server/notifyBooking.js"), {
  exports: { notifyNewBooking: async () => true, sendTelegram: async (text) => void alerts.push(text) },
});
const { NextResponse } = await import("next/server");
mock.module("next/server", { exports: { NextResponse, after: (task) => void task() } });

// Google's token lookup, Turnstile and Cloudinary.
globalThis.fetch = async (url, init) => {
  const href = String(url);
  if (href.includes("accounts:lookup")) return Response.json({ users: [account] });
  if (href.includes("siteverify")) {
    const good = String(init.body.get("response")).startsWith("human");
    return Response.json(good
      ? { success: true, action: "booking", hostname: "www.georgiatrips.ge", challenge_ts: new Date().toISOString() }
      : { success: false, "error-codes": ["invalid-input-response"] });
  }
  if (href.includes("cloudinary")) return (uploads++, Response.json({ secure_url: "https://res.cloudinary.com/c/image/upload/v1/a.jpg" }));
  return new Response("{}", { status: 400 });
};

const { __resetLocalGuards } = await import("../../app/lib/server/distributedRateLimit.js");
const booking = await import("../../app/api/bookings/create/route.js");
const upload = await import("../../app/api/upload/route.js");
const check = await import("../../app/api/coupons/check/route.js");
const { isVerifiedUser } = await import("../../app/lib/server/adminAuth.js");

const SITE = "https://www.georgiatrips.ge";
let n = 0;
beforeEach(() => {
  docs = new Map([["tours/t1", { title: { ka: "ტური" }, priceGroupNum: 100 }]]);
  alerts = [];
  uploads = 0;
  account = { localId: "u1", email: "a@b.c", emailVerified: true };
  process.env.TURNSTILE_SECRET = "secret";
  process.env.TURNSTILE_MODE = "monitor";
  __resetLocalGuards();
});

async function book(extra = {}, headers = {}) {
  const res = await booking.POST(new Request(`${SITE}/api/bookings/create`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "www.georgiatrips.ge", "x-real-ip": `203.0.113.${++n % 250}`, ...headers },
    body: JSON.stringify({ type: "tour", tourId: "t1", tourType: "group", people: 1, phone: `+99559900${1000 + n}`, date: "2099-06-01", ...extra }),
  }));
  return { status: res.status, body: await res.json() };
}
const saved = () => [...docs.keys()].filter((k) => k.startsWith("bookings/")).length;

test("bookings: a flood from many addresses stops, people who pass Turnstile still book", async () => {
  const statuses = [];
  for (let i = 0; i < 25; i++) statuses.push((await book()).status);
  assert.deepEqual(statuses, [...Array(15).fill(200), ...Array(10).fill(403)]);
  assert.equal(saved(), 15);
  assert.equal(alerts.length, 1, "the team is told once");
  const human = await book({ turnstileToken: `human-${n}` });
  assert.equal(human.status, 200);
  assert.equal(saved(), 16);
});

test("bookings: people who pass Turnstile do not use up the budget", async () => {
  for (let i = 0; i < 20; i++) assert.equal((await book({ turnstileToken: `human-a${i}` })).status, 200);
  assert.equal((await book()).status, 200);
});

test("bookings: the budget also holds while Turnstile is not configured", async () => {
  delete process.env.TURNSTILE_SECRET;
  for (let i = 0; i < 15; i++) assert.equal((await book()).status, 200);
  assert.equal((await book()).status, 403);
});

test("coupon: only a confirmed account gets the discount", async () => {
  docs.set("coupons/TEN", { code: "TEN", active: true, usageType: "unlimited", discountPercent: 10 });
  const ask = (token) => book({ couponCode: "TEN" }, { authorization: `Bearer ${token}` });
  assert.equal((await ask("confirmed")).body.booking.totalPrice, 90);
  account = { localId: "u2", email: "made@up.example", emailVerified: false };
  assert.equal((await ask("made-up")).body.booking.totalPrice, 100);
});

function photo(token) {
  const form = new FormData();
  form.set("file", new File(["x"], "a.jpg", { type: "image/jpeg" }));
  return upload.POST(new Request(`${SITE}/api/upload`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form }));
}

test("upload: an unconfirmed account is refused, a confirmed one has a daily limit", async () => {
  account = { localId: "u3", email: "made@up.example", emailVerified: false };
  assert.equal((await photo("unconfirmed")).status, 403);
  assert.equal(uploads, 0);
  account = { localId: "u4", email: "a@b.c", emailVerified: true };
  for (let i = 0; i < 40; i++) assert.equal((await photo("member")).status, 200);
  assert.equal((await photo("member")).status, 429);
  assert.equal(uploads, 40);
});

test("upload: admins have no daily limit", async () => {
  account = { localId: "boss", emailVerified: true, customAttributes: '{"admin":true}' };
  for (let i = 0; i < 45; i++) assert.equal((await photo("admin")).status, 200);
});

test("confirmed account: e-mail, Facebook or admin", () => {
  assert.equal(isVerifiedUser({ email_verified: true }), true);
  assert.equal(isVerifiedUser({ email_verified: false, firebase: { sign_in_provider: "facebook.com" } }), true);
  assert.equal(isVerifiedUser({ admin: true }), true);
  assert.equal(isVerifiedUser({ email_verified: false, firebase: { sign_in_provider: "password" } }), false);
  assert.equal(isVerifiedUser({ firebase: { sign_in_provider: "anonymous" } }), false);
  assert.equal(isVerifiedUser(null), false);
});

test("coupon lookup: public fields only, expired is inactive, odd codes are not looked up", async () => {
  const look = async (code) => (await (await check.GET(new Request(`${SITE}/api/coupons/check?code=${encodeURIComponent(code)}`))).json()).coupon;
  docs.set("coupons/SPRING", { code: "SPRING", active: true, discountPercent: 15, usedCount: 7, maxUses: 9, note: "private" });
  docs.set("coupons/OLD", { code: "OLD", active: true, discountPercent: 15, expiresAt: "2020-01-01" });
  assert.deepEqual(await look("spring"), { code: "SPRING", title: "", discountPercent: 15, maxDiscountGEL: 0, usageType: "multiple", active: true });
  assert.equal((await look("OLD")).active, false);
  assert.equal(await look("NOPE"), null);
  assert.equal(await look("../users/x"), null);
});
