// Site content is read with the server's own credentials, so firestore.rules
// can be closed to visitors; and the stricter rules really are closed.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ts = (ms) => ({ toMillis: () => ms, toDate: () => new Date(ms) });
const data = {
  tours: { a: { title: "old", createdAt: ts(1) }, b: { title: "new", slug: "new", createdAt: ts(2) } },
  places: { p: { title: "plain" }, q: { title: "popular", isPopular: true } },
  posts: { x: { text: "hi", activity: "sea side trips", createdAt: ts(3) } },
  settings: { site_effects: { effect: "snow", density: "bad" } },
};
let reads = 0;
const snap = (id, d) => ({ id, exists: Boolean(d), data: () => d });
const list = (rows) => ({ docs: rows.map(([id, d]) => snap(id, d)) });
const collection = (name) => {
  const rows = Object.entries(data[name] || {});
  const q = (r) => ({ get: async () => (reads++, list(r)), limit: (m) => q(r.slice(0, m)), orderBy: () => q(r), where: (f, _op, v) => q(r.filter(([, d]) => d[f] === v)) });
  return { ...q(rows), doc: (id) => ({ get: async () => (reads++, snap(id, data[name]?.[id])) }) };
};
mock.module(new URL("../../app/lib/server/adminAuth.js", import.meta.url).href, { exports: { getAdminDb: () => ({ collection }) } });
const r = await import("../../app/lib/server/publicReads.js");

test("content comes from the Admin SDK, in the site's order", async () => {
  assert.deepEqual((await r.readTours()).map((t) => t.id), ["b", "a"]);
  assert.deepEqual((await r.readPlaces()).map((p) => p.id), ["q", "p"]);
  assert.equal((await r.findPublicDoc("tours", "slug", "new")).id, "b");
  assert.equal(await r.findPublicDoc("tours", "slug", "none"), null);
  assert.equal(await r.readPublicDoc("tours", "none"), null);
  assert.deepEqual(await r.readSiteEffects(), { effect: "snow", density: "rare", pages: "all" });
  assert.deepEqual(await r.readCustomTransferPlaces(), []);
  assert.equal((await r.readPostSummaries(5))[0].hashtags, "#seasidetrips");
  assert.ok(reads > 0);
});

test("the stricter rules leave nothing open to everyone", () => {
  const rules = readFileSync(new URL("../../firestore.closed.rules", import.meta.url), "utf8");
  assert.doesNotMatch(rules, /:\s*if true/);
  assert.equal(rules.split("{").length, rules.split("}").length);
});
