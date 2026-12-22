// proxy.js: the first filter every API call and legacy URL goes through.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy.js";

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
let ipCounter = 1;
const freshIp = () => `203.0.113.${ipCounter++}`;

function req(path, { method = "GET", ua = BROWSER, ip = freshIp(), headers = {}, body } = {}) {
  return new NextRequest(`https://www.georgiatrips.ge${path}`, {
    method,
    headers: { "user-agent": ua, "x-real-ip": ip, ...headers },
    body,
  });
}

test("proxy: known scraper bots get 403, on pages and APIs", async () => {
  const page = await proxy(req("/about", { ua: "Mozilla/5.0 (compatible; AhrefsBot/7.0)" }));
  assert.equal(page.status, 403);
  const api = await proxy(req("/api/transfers/places?q=ba", { ua: "Bytespider" }));
  assert.equal(api.status, 403);
});

test("proxy: search engines are not blocked or rate limited", async () => {
  const ip = freshIp();
  for (let i = 0; i < 350; i++) {
    const res = await proxy(req("/about", { ua: GOOGLEBOT, ip }));
    assert.notEqual(res.status, 429, `Googlebot limited at request ${i + 1}`);
    assert.notEqual(res.status, 403);
  }
});

test("proxy: a browser flooding page URLs is rate limited (300/min)", async () => {
  const ip = freshIp();
  let limitedAt = 0;
  for (let i = 1; i <= 305 && !limitedAt; i++) {
    const res = await proxy(req("/about", { ip }));
    if (res.status === 429) limitedAt = i;
  }
  assert.equal(limitedAt, 301);
});

test("proxy: script user agents cannot call the API", async () => {
  for (const ua of ["curl/8.4.0", "python-requests/2.31", "axios/1.6", "Scrapy/2.11"]) {
    const res = await proxy(req("/api/bookings/status?bookingId=GT-1", { ua }));
    assert.equal(res.status, 403, ua);
  }
});

test("proxy: wrong HTTP method is 405 with Allow", async () => {
  const res = await proxy(req("/api/bookings/create"));
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST");
  const chat = await proxy(req("/api/assistant/chat", { method: "PUT" }));
  assert.equal(chat.status, 405);
});

test("proxy: JSON endpoints refuse other content types and oversized bodies", async () => {
  const plain = await proxy(req("/api/bookings/create", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" }));
  assert.equal(plain.status, 415);
  const form = await proxy(req("/api/assistant/chat", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "a=1" }));
  assert.equal(form.status, 415);
  const big = await proxy(
    req("/api/assistant/chat", { method: "POST", headers: { "content-type": "application/json", "content-length": String(17 * 1024) }, body: "{}" })
  );
  assert.equal(big.status, 413);
  const upload = await proxy(req("/api/upload", { method: "POST", headers: { "content-length": String(6 * 1024 * 1024) }, body: "x" }));
  assert.equal(upload.status, 413);
});

test("proxy: AI chat allows 10 messages a minute per IP, then 429 with Retry-After", async () => {
  const ip = freshIp();
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await proxy(req("/api/assistant/chat", { method: "POST", ip, headers: { "content-type": "application/json" }, body: "{}" }));
    statuses.push(res.status);
    if (res.status === 429) assert.ok(Number(res.headers.get("retry-after")) > 0);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(200));
  assert.equal(statuses[10], 429);
});

test("proxy: an Authorization header does not double a public route's limit", async () => {
  const ip = freshIp();
  let limitedAt = 0;
  for (let i = 1; i <= 12 && !limitedAt; i++) {
    const res = await proxy(
      req("/api/bookings/create", { method: "POST", ip, headers: { "content-type": "application/json", authorization: "Bearer fake" }, body: "{}" })
    );
    if (res.status === 429) limitedAt = i;
  }
  assert.equal(limitedAt, 11);
});

test("proxy: booking creation is limited to 10 a minute per IP", async () => {
  const ip = freshIp();
  let limitedAt = 0;
  for (let i = 1; i <= 12 && !limitedAt; i++) {
    const res = await proxy(req("/api/bookings/create", { method: "POST", ip, headers: { "content-type": "application/json" }, body: "{}" }));
    if (res.status === 429) limitedAt = i;
  }
  assert.equal(limitedAt, 11);
});

test("proxy: client-sent cf-connecting-ip is ignored (no limit bypass by header spoofing)", async () => {
  const ip = freshIp();
  let limitedAt = 0;
  for (let i = 1; i <= 12 && !limitedAt; i++) {
    const res = await proxy(
      req("/api/bookings/create", {
        method: "POST",
        ip,
        headers: { "content-type": "application/json", "cf-connecting-ip": `198.51.100.${i}` },
        body: "{}",
      })
    );
    if (res.status === 429) limitedAt = i;
  }
  assert.equal(limitedAt, 11);
});
