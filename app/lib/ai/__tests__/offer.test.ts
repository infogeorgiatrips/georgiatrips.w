import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOffer, offerMessage, priceFrom } from "../offer.ts";

const brief = "Batumi – Tbilisi transfer: sedan 350 ₾, minivan 450 ₾. Gonio tour: ₾60 per person.";

test("offer: total added up in code from the site's prices", () => {
  const { offer } = buildOffer(
    { offerItems: [{ label: "გონიოს ტური", unitPrice: 60, qty: 4 }, { label: "ტრანსფერი მინივენით", unitPrice: 450, qty: 1 }], offerText: "Price: {PRICE}." },
    brief
  );
  assert.equal(offer?.total, 690);
  assert.equal(offerMessage(offer!.text, offer!.total), "Price: 690 ₾.");
});

test("offer: a price the site does not state is refused", () => {
  assert.equal(buildOffer({ offerItems: [{ label: "x", unitPrice: 300, qty: 1 }], offerText: "{PRICE}" }, brief).problem, "price_not_in_data");
  assert.equal(buildOffer({ offerItems: [{ label: "x", unitPrice: 60, qty: 0 }], offerText: "{PRICE}" }, brief).problem, "bad_quantity");
  assert.equal(buildOffer({ offerItems: [], offerText: "" }, brief).problem, "no_items");
  assert.equal(buildOffer({ offerItems: [{ label: "x", unitPrice: 350, qty: 1 }], offerText: "" }, brief).problem, "no_text");
});

test("offer: the manager's price is read from their message", () => {
  assert.equal(priceFrom("250"), 250);
  assert.equal(priceFrom("280 ლარი იყოს"), 280);
  assert.equal(priceFrom("კარგი"), null);
});
