// The inbox tables are set up only when the schema has changed. Running
// "alter table" on every cold instance made parallel requests deadlock, and
// the photos of a chat came back as HTTP 500 (2026-12-22).
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL = "postgres://test";

let version, versionError, transactions, queries;
const sql = {
  query(text, params) {
    const run = async () => {
      queries.push(text);
      if (text.includes("key = 'schema'")) {
        if (versionError) throw versionError;
        return version ? [{ version }] : [];
      }
      return [];
    };
    // Like the Neon driver: a query runs only when it is awaited.
    return { text, params, then: (ok, no) => run().then(ok, no), catch: (no) => run().catch(no) };
  },
  async transaction(list) {
    transactions.push(list);
    version = list.at(-1).params[0];
    versionError = null;
  },
};
mock.module("@neondatabase/serverless", { exports: { neon: () => sql } });

let n = 0;
const coldInstance = () => import(`../../app/lib/server/inboxStore.js?instance=${++n}`);

beforeEach(() => {
  version = null;
  versionError = null;
  transactions = [];
  queries = [];
});

test("sets the tables up once, under a lock, and later instances skip it", async () => {
  await (await coldInstance()).getConfig("ai");
  assert.equal(transactions.length, 1);
  assert.match(transactions[0][0].text, /pg_advisory_xact_lock/);
  assert.ok(transactions[0].some((q) => /alter table/.test(q.text)));

  await Promise.all(Array.from({ length: 20 }, async () => (await coldInstance()).getConfig("ai")));
  assert.equal(transactions.length, 1);
});

test("a new database without tables is set up", async () => {
  versionError = Object.assign(new Error("relation does not exist"), { code: "42P01" });
  await (await coldInstance()).getConfig("ai");
  assert.equal(transactions.length, 1);
});

test("a changed schema is applied again", async () => {
  version = "older";
  await (await coldInstance()).getConfig("ai");
  assert.equal(transactions.length, 1);
  assert.notEqual(version, "older");
});

test("a failed check is reported and tried again by the next request", async () => {
  versionError = new Error("connection lost");
  const store = await coldInstance();
  await assert.rejects(store.getConfig("ai"), /connection lost/);
  assert.equal(transactions.length, 0);
  versionError = null;
  await store.getConfig("ai");
  assert.equal(transactions.length, 1);
});
