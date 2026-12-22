// Shared guards without Upstash configured (the per-instance fallback).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  acquireLock,
  releaseLock,
  firstSeen,
  countAndCheck,
  __resetLocalGuards,
} from "../../app/lib/server/distributedRateLimit.js";
import { hasCronSecret, openCronRunAllowed, __resetCronGuard } from "../../app/lib/server/cronGuard.js";

beforeEach(() => {
  __resetLocalGuards();
  __resetCronGuard();
});

test("lock: a second holder is refused until release", async () => {
  assert.equal(await acquireLock("t:a", 30), true);
  assert.equal(await acquireLock("t:a", 30), false);
  await releaseLock("t:a");
  assert.equal(await acquireLock("t:a", 30), true);
});

test("firstSeen: repeats inside the window are refused", async () => {
  assert.equal(await firstSeen("t:msg", 20), true);
  assert.equal(await firstSeen("t:msg", 20), false);
  assert.equal(await firstSeen("t:other", 20), true);
});

test("countAndCheck: limited after max, with a Retry-After", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await countAndCheck("t:c", 3, 60)).limited, false);
  const over = await countAndCheck("t:c", 3, 60);
  assert.equal(over.limited, true);
  assert.ok(over.retryAfter > 0 && over.retryAfter <= 60);
});

test("cron: open callers do real work at most once per window", async () => {
  assert.equal(await openCronRunAllowed("offers", 60), true);
  assert.equal(await openCronRunAllowed("offers", 60), false);
  assert.equal(await openCronRunAllowed("manager-window", 60), true);
});

test("cron: CRON_SECRET must match exactly", () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "s3cret-value";
  const r = (auth) => new Request("https://x/api/cron/offers", { headers: auth ? { authorization: auth } : {} });
  assert.equal(hasCronSecret(r("Bearer s3cret-value")), true);
  assert.equal(hasCronSecret(r("Bearer s3cret-valuX")), false);
  assert.equal(hasCronSecret(r("Bearer s3cret")), false);
  assert.equal(hasCronSecret(r()), false);
  delete process.env.CRON_SECRET;
  assert.equal(hasCronSecret(r("Bearer ")), false);
  if (prev !== undefined) process.env.CRON_SECRET = prev;
});
