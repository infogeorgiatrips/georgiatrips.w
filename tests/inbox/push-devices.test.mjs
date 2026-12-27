// Instant notifications of the team's Android app: who gets them, and what is
// forgotten. Firebase and the database are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
const T = (c) => c.repeat(100);
let list, admins, sent, results, signedIn;
beforeEach(() => {
  list = {};
  admins = new Set(["boss"]);
  sent = [];
  results = () => ({ success: true });
  signedIn = { user: { uid: "boss", email: "boss@x.ge" } };
});
process.env.DATABASE_URL = "postgres://stand-in";

mock.module("firebase-admin/messaging", {
  exports: {
    getMessaging: () => ({
      sendEachForMulticast: async (m) => {
        sent.push(m);
        const responses = m.tokens.map(results);
        return { responses, successCount: responses.filter((r) => r.success).length };
      },
    }),
  },
});
mock.module(at("server/adminAuth.js"), {
  exports: {
    requireAdmin: async () => signedIn,
    getAdminApp: () => ({}),
    getAdminDb: () => ({
      collection: () => ({ doc: (id) => id }),
      getAll: async (...ids) => ids.map((id) => ({ id, exists: true, data: () => ({ isAdmin: admins.has(id) }) })),
    }),
  },
});
mock.module(at("server/inboxStore.js"), {
  exports: {
    getConfig: async () => ({ list }),
    setConfig: async (_k, patch) => void (list = patch.list),
    setConfigEntry: async (_k, _f, id, entry) => void (list = { ...list, [id]: entry }),
  },
});

const { pushChats, pushConfirmedBooking, pushNewBooking } = await import("../../app/lib/server/pushDevices.js");
const { POST } = await import("../../app/api/admin/devices/route.js");
const call = (body) => POST(new Request("https://x/api/admin/devices", { method: "POST", body: JSON.stringify(body) }));

test("a phone is registered and forgotten by its admin only", async () => {
  assert.equal((await call({ action: "register", token: T("a") })).status, 200);
  assert.equal(list[T("a")].uid, "boss");
  assert.equal((await call({ action: "register", token: "short" })).status, 400);
  signedIn = { error: "Admin access required", status: 403 };
  assert.equal((await call({ action: "unregister", token: T("a") })).status, 403);
  signedIn = { user: { uid: "boss" } };
  await call({ action: "unregister", token: T("a") });
  assert.deepEqual(list, {});
});

test("nobody who is no longer an admin is told about customers", async () => {
  list = { [T("a")]: { uid: "boss" }, [T("b")]: { uid: "former" } };
  assert.equal(await pushChats([{ channel: "whatsapp", id: "995555", text: "hi", at: 5 }]), 1);
  assert.deepEqual(sent[0].tokens, [T("a")]);
  assert.deepEqual(sent[0].data, { kind: "chat", channel: "whatsapp", id: "995555", title: "+995555", body: "hi", at: "5" });
  assert.equal("notification" in sent[0], false);
});

test("a phone that removed the app is dropped; another error keeps it", async () => {
  list = { [T("c")]: { uid: "boss" }, [T("d")]: { uid: "boss" } };
  results = (token) => ({ success: false, error: { code: token === T("c") ? "messaging/registration-token-not-registered" : "messaging/internal-error" } });
  await pushChats([{ channel: "email", id: "a@b.c", text: "x" }]);
  assert.deepEqual(Object.keys(list), [T("d")]);
});

test("a booking's push holds strings only, and says who typed it in", async () => {
  list = { [T("e")]: { uid: "boss" } };
  await pushNewBooking({ bookingId: "GT-1", type: "transfer", tourTitle: "Transfer", trip: { date: "by_agreement", pickup: "A", dropoff: "B", totalPeople: 3 }, customer: { fullName: "Anna" }, admin: { createdBy: "boss@x.ge" } });
  const { data } = sent[0];
  assert.ok(Object.values(data).every((v) => typeof v === "string"));
  assert.equal(data.title, "ახალი ტრანსფერი: A → B");
  assert.equal(data.body, "თარიღი შესათანხმებელია · Anna · 3 მგზავრი");
  assert.equal(data.by, "boss@x.ge");
});

test("a confirmed booking's push carries the moment it was confirmed", async () => {
  list = { [T("g")]: { uid: "boss" } };
  await pushConfirmedBooking("GT-2", { type: "tour", tourTitle: "Martvili", trip: { date: "2027-01-10", time: "10:00", totalPeople: 2 }, customer: { fullName: "Anna" }, admin: { confirmedAt: { toMillis: () => 1234 } } });
  assert.deepEqual(sent[0].data, { kind: "confirmed", id: "GT-2", at: "1234", title: "დადასტურდა ჯავშანი: Martvili", body: "2027-01-10 · 10:00 · Anna · 2 მგზავრი" });
});

test("a failure at Firebase does not reach the caller", async () => {
  list = { [T("f")]: { uid: "boss" } };
  results = () => { throw new Error("down"); };
  assert.equal(await pushChats([{ channel: "whatsapp", id: "1", text: "x" }]), 0);
});
