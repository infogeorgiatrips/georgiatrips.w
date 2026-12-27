// A booking must not be lost when Firestore cannot save it (daily quota used
// up): it goes to the Neon backup, the team is told, and it is moved to
// Firestore later. Firestore, Neon and Telegram are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "TURNSTILE_SECRET"]) delete process.env[key];
process.env.DATABASE_URL = "postgres://test";

const quota = () => Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8 });
let docs, firestoreMode, neonDown, backup, alerts, afterTasks, commits;

const act = async (fn) => {
  if (firestoreMode === "quota") throw quota();
  if (firestoreMode === "hangs") return new Promise(() => {});
  return fn();
};
const fakeDb = {
  collection: (c) => ({
    doc: (id) => ({
      get: () => act(() => ({ id, exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) })),
      set: (data) => act(() => void (commits++, docs.set(`${c}/${id}`, data))),
      create: (data) => act(() => {
        if (docs.has(`${c}/${id}`)) throw Object.assign(new Error("exists"), { code: 6 });
        docs.set(`${c}/${id}`, data);
      }),
    }),
    where: () => ({ limit: () => ({ get: () => act(() => ({ empty: true, docs: [] })) }) }),
  }),
};

const at = (path) => new URL(`../../${path}`, import.meta.url).href;
mock.module(at("app/lib/server/adminAuth.js"), {
  exports: { getAdminDb: () => fakeDb, requireVerifiedUser: async () => ({ user: { uid: "u1" } }), requireAdmin: async () => ({ error: "no", status: 401 }) },
});
const neonCall = (fn) => async (...args) => {
  if (neonDown) throw new Error("neon down");
  return fn(...args);
};
mock.module(at("app/lib/server/inboxStore.js"), {
  exports: {
    putBookingBackup: neonCall((id, data) => void backup.set(id, JSON.parse(JSON.stringify(data)))),
    getBookingBackup: neonCall((id) => backup.get(id) || null),
    listBookingBackups: neonCall(() => [...backup].map(([id, data]) => ({ id, data }))),
    deleteBookingBackup: neonCall((id) => void backup.delete(id)),
  },
});
mock.module(at("app/lib/server/notifyBooking.js"), {
  exports: { notifyNewBooking: async (booking, note = "") => void alerts.push({ id: booking.bookingId, note }), sendTelegram: async () => true },
});
mock.module(at("app/lib/server/pushDevices.js"), { exports: { pushNewBooking: async () => 0 } });
mock.module(at("app/lib/server/tourRequests.js"), { exports: { sendBookingToManager: async () => { throw new Error("WhatsApp is down"); } } });
const { NextResponse } = await import("next/server");
mock.module("next/server", { exports: { NextResponse, after: (task) => void afterTasks.push(task) } });

const store = await import("../../app/lib/server/serverStore.js");
const { restoreBackups } = await import("../../app/lib/server/bookingBackup.js");
const { POST } = await import("../../app/api/bookings/create/route.js");
const { GET } = await import("../../app/api/bookings/status/route.js");

beforeEach(() => {
  docs = new Map([["tours/t1", { title: { ka: "ტური" }, priceGroupNum: 100 }]]);
  firestoreMode = "ok";
  neonDown = false;
  backup = new Map();
  alerts = [];
  afterTasks = [];
  commits = 0;
  store.__resetStoreHealth();
});

const SITE = "https://www.georgiatrips.ge";
let n = 0;
async function book(extra = {}) {
  const res = await POST(new Request(`${SITE}/api/bookings/create`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "www.georgiatrips.ge" },
    body: JSON.stringify({ type: "tour", tourId: "t1", tourType: "group", people: 2, phone: `+99559900${String(1000 + ++n)}`, date: "2099-06-01", price: 1, ...extra }),
  }));
  await Promise.all(afterTasks.map((task) => task()));
  return { status: res.status, body: await res.json() };
}
const status = async ({ bookingId, accessToken }) =>
  (await GET(new Request(`${SITE}/api/bookings/status?bookingId=${bookingId}&token=${accessToken}`))).status;

test("normally the booking is saved in Firestore only, with the server's price", async () => {
  const { status: code, body } = await book();
  assert.equal(code, 200);
  assert.equal(docs.get(`bookings/${body.bookingId}`).pricing.totalPrice, 200);
  assert.equal(backup.size, 0);
  assert.deepEqual(alerts, [{ id: body.bookingId, note: "" }]);
});

test("quota used up: the booking is kept in Neon, the team is told, the customer sees it", async () => {
  firestoreMode = "quota";
  const { status: code, body } = await book();
  assert.equal(code, 200);
  assert.equal(body.success, true);
  assert.ok(backup.has(body.bookingId));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].note, /მოგვიანებით/);
  assert.equal(await status(body), 200);
  assert.equal(await status({ ...body, accessToken: "sec_wrong" }), 404);
});

test("Firestore that never answers does not keep the customer waiting", { timeout: 20000 }, async () => {
  firestoreMode = "hangs";
  const started = Date.now();
  const { body } = await book();
  assert.equal(body.success, true);
  assert.ok(backup.has(body.bookingId));
  assert.ok(Date.now() - started < 8500);
  // The next customer does not wait at all.
  const again = Date.now();
  assert.equal((await book()).body.success, true);
  assert.ok(Date.now() - again < 1000);
});

test("an ID that is taken gets a new one, nobody's booking is overwritten", async () => {
  const real = fakeDb.collection;
  let taken = "";
  fakeDb.collection = (c) => ({
    ...real(c),
    doc: (id) => {
      if (c === "bookings" && !taken) docs.set(`bookings/${(taken = id)}`, { accessToken: "theirs" });
      return real(c).doc(id);
    },
  });
  const { body } = await book();
  fakeDb.collection = real;
  assert.notEqual(body.bookingId, taken);
  assert.equal(docs.get(`bookings/${taken}`).accessToken, "theirs");
  const mine = docs.get(`bookings/${body.bookingId}`);
  assert.deepEqual([mine.bookingId, mine.meta.eventId, mine.accessToken], [body.bookingId, body.bookingId, body.accessToken]);
});

test("saved nowhere: the team is still told and the customer gets an error", async () => {
  firestoreMode = "quota";
  neonDown = true;
  const { status: code, body } = await book();
  assert.equal(code, 500);
  assert.equal(body.success, false);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].note, /ვერ შეინახა/);
});

test("waiting bookings move to Firestore once it works, exactly once", async () => {
  firestoreMode = "quota";
  const { body } = await book();
  assert.deepEqual(await restoreBackups(), { restored: 0, waiting: 1 });
  assert.equal(backup.size, 1);

  firestoreMode = "ok";
  store.__resetStoreHealth();
  assert.deepEqual(await restoreBackups(), { restored: 1, waiting: 0 });
  const saved = docs.get(`bookings/${body.bookingId}`);
  assert.equal(saved.status, "pending");
  assert.ok(saved.createdAt instanceof Date);
  assert.deepEqual(await restoreBackups(), { restored: 0, waiting: 0 });
});

test("a booking already in Firestore is not overwritten by its backup", async () => {
  firestoreMode = "quota";
  const { body } = await book();
  firestoreMode = "ok";
  store.__resetStoreHealth();
  docs.set(`bookings/${body.bookingId}`, { status: "confirmed" });
  await restoreBackups();
  assert.equal(docs.get(`bookings/${body.bookingId}`).status, "confirmed");
  assert.equal(backup.size, 0);
});
