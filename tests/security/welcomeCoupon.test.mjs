// /api/coupons/welcome: one record per IP the server sees, and only while the
// admin's "one coupon per IP" switch is on.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "TRUST_CLOUDFLARE_IP"]) delete process.env[key];

let docs, writes, down;
mock.module(new URL("../../app/lib/server/serverStore.js", import.meta.url).href, {
  exports: {
    SERVER_TIME: Symbol("t"),
    readDoc: async (c, id) => {
      if (down) throw new Error("down");
      return docs.get(`${c}/${id}`) || null;
    },
    writeDoc: async (c, id, data) => {
      writes.push(id);
      docs.set(`${c}/${id}`, data);
    },
    countWhere: async () => 0,
  },
});
const { __resetLocalGuards } = await import("../../app/lib/server/distributedRateLimit.js");

let route, n = 0;
beforeEach(async () => {
  docs = new Map([["settings/coupon_settings", { limitOnePerIp: true }]]);
  writes = [];
  down = false;
  __resetLocalGuards();
});
const fresh = async () => (route = await import(`../../app/api/coupons/welcome/route.js?i=${++n}`));

const req = (method, ip, headers = {}) =>
  new Request("https://www.georgiatrips.ge/api/coupons/welcome", { method, headers: { host: "www.georgiatrips.ge", "x-real-ip": ip, ...headers } });
const claimed = async (ip) => (await (await route.GET(req("GET", ip))).json()).claimed;

test("one record per IP, and only that IP is told the coupon is taken", async () => {
  await fresh();
  assert.equal(await claimed("203.0.113.5"), false);
  for (let i = 0; i < 5; i++) await route.POST(req("POST", "203.0.113.5"));
  assert.deepEqual(writes, ["203_0_113_5"]);
  assert.equal(await claimed("203.0.113.5"), true);
  assert.equal(await claimed("203.0.113.6"), false);
});

test("a header sent by the browser does not choose the IP; other sites are refused", async () => {
  await fresh();
  await route.POST(req("POST", "203.0.113.7", { "cf-connecting-ip": "198.51.100.1" }));
  assert.deepEqual(writes, ["203_0_113_7"]);
  assert.equal((await route.POST(req("POST", "203.0.113.8", { origin: "https://evil.example" }))).status, 403);
  assert.equal(writes.length, 1);
});

test("many addresses cannot write without end", async () => {
  await fresh();
  for (let i = 0; i < 400; i++) await route.POST(req("POST", `2001:db8::${i.toString(16)}`));
  assert.equal(writes.length, 300);
});

test("the popup still works when the database does not answer", async () => {
  await fresh();
  down = true;
  assert.equal(await claimed("203.0.113.9"), false);
  assert.equal((await route.POST(req("POST", "203.0.113.9"))).status, 200);
});
