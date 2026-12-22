import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheable, normalize, quickReply, ReplyCache } from "../quick.ts";

test("quick: greetings and thanks in their language, no AI call", () => {
  assert.equal(quickReply("გამარჯობა!")?.language, "ka");
  assert.equal(quickReply("gamarjoba")?.language, "ka");
  assert.equal(quickReply("Здравствуйте")?.language, "ru");
  assert.equal(quickReply("Merhaba 👋")?.language, "tr");
  assert.equal(quickReply("السلام عليكم")?.language, "ar");
  assert.equal(quickReply("Thank you!")?.intent, "other");
  assert.equal(quickReply("Hi")?.intent, "greeting");
});

test("quick: a greeting with a question goes to the AI", () => {
  assert.equal(quickReply("Hi, how much is Batumi to Tbilisi?"), null);
  assert.equal(quickReply("გამარჯობა, ტური გაქვთ?"), null);
});

test("cache: first question only", () => {
  assert.equal(cacheable([{ role: "user", text: "Price Batumi Kutaisi?" }]), true);
  assert.equal(
    cacheable([
      { role: "user", text: "a" },
      { role: "assistant", text: "b" },
      { role: "user", text: "and tomorrow?" },
    ]),
    false
  );
});

test("cache: new company data means a new key; entries expire", () => {
  const c = new ReplyCache(2, 1000);
  const r = { language: "en", reply: "x", intent: "other" as const, needsOperator: false };
  const k1 = c.key("Price Batumi Kutaisi?", "data v1");
  assert.equal(k1, c.key("price  batumi kutaisi", "data v1"));
  assert.notEqual(k1, c.key("Price Batumi Kutaisi?", "data v2"));
  c.set(k1, r, 0);
  assert.equal(c.get(k1, 500), r);
  assert.equal(c.get(k1, 1500), null);
  assert.equal(normalize("  Hi!!  "), "hi");
});
