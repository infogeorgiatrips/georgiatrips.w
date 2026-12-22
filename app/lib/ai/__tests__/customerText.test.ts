import { test } from "node:test";
import assert from "node:assert/strict";
import { customerWords } from "../customerText.ts";
import { chatLanguage } from "../language.ts";
import { hasPlaceholder, offerMessage, offerTextFor } from "../offer.ts";
import { findPlaces } from "../../transfers/tripEstimate.js";

test("our Georgian labels are not the customer's words", () => {
  assert.equal(customerWords({ type: "reaction", text: "🙏 რეაქცია" }), "");
  assert.equal(customerWords({ type: "image", text: "📷 ფოტო · our hotel" }), "our hotel");
  assert.equal(customerWords({ type: "text", text: "👍 ok · yes" }), "👍 ok · yes");
  const chat = [{ type: "text", text: "Hi, what is the price?" }, { type: "reaction", text: "🙏 რეაქცია" }];
  assert.equal(chatLanguage(chat.map(customerWords)), "en");
});

test("price placeholders: every form is filled, others are caught", () => {
  for (const f of ["{PRICE}", "{{price}}", "[PRICE]", "{ფასი}", "{ Price }"]) assert.equal(offerMessage(`It is ${f}.`, 700), "It is 700 ₾.");
  assert.ok(hasPlaceholder("on {DATE}"));
  assert.ok(!hasPlaceholder("It is 700 ₾ (one way)."));
  assert.match(offerTextFor("On {DATE} it is {PRICE}", "en"), /^For your request/);
  assert.match(offerTextFor("It is 500 ₾, total {PRICE}", "en"), /^For your request/);
});

test("the word 'price' is not the village Prisi", () => {
  assert.deepEqual(findPlaces("total price from Tbilisi Airport to Gudauri, price?").map((p: any) => p.name), ["Tbilisi Airport (TBS)", "Gudauri"]);
});
