import { test } from "node:test";
import assert from "node:assert/strict";

import { buildIndex, retrieve, stems, type Chunk } from "../retrieval.ts";
import { cleanEntryInput, entryText, EntryError, normalizeEntry } from "../knowledgeEntry.ts";

const chunks: Chunk[] = [
  { id: "core", kind: "core", always: true, text: "## Key facts\n- Batumi company." },
  { id: "catalog", kind: "catalog", always: true, text: "## Tours\n- Gonio fortress tour\n- Mestia tour" },
  { id: "tour:gonio", kind: "tour", text: "- Tour Gonio fortress: group ₾40 per person", keywords: "გონიო Гонио Gonio kalesi" },
  { id: "tour:mestia", kind: "tour", text: "- Tour Mestia and Ushguli: private ₾900", keywords: "მესტია Местиа" },
  { id: "transfer:batumi-kutaisi", kind: "transfer", text: "- Transfer Batumi → Kutaisi: sedan ₾270", keywords: "ბათუმი ქუთაისი Батуми Кутаиси transfer ტრანსფერ трансфер" },
  { id: "transfer:batumi-tbilisi", kind: "transfer", text: "- Transfer Batumi → Tbilisi: sedan ₾450", keywords: "ბათუმი თბილისი Батуми Тбилиси transfer ტრანსფერ трансфер" },
  { id: "kb:pay", kind: "knowledge", text: "- [policy] Payment: cash or card on the day", keywords: "გადახდა оплата ödeme payment" , boost: 1 },
];
const index = buildIndex(chunks);
const ids = (text: string, extra: { text: string; weight: number }[] = []) =>
  retrieve(index, [{ text, weight: 1 }, ...extra]).chunks.map((c) => c.id);

test("stems: inflected words share their first five letters", () => {
  assert.ok(stems("ბათუმიდან").has([..."ბათუმი"].slice(0, 5).join("")));
  assert.deepEqual([...stems("Batum'dan Batumi")], ["batum", "dan"]);
});

test("retrieval: always chunks first, then the matching ones", () => {
  const got = ids("Gonio fortress price?");
  assert.deepEqual(got.slice(0, 2), ["core", "catalog"]);
  assert.ok(got.includes("tour:gonio"));
  assert.ok(!got.includes("tour:mestia"));
});

test("retrieval: works across languages and inflections", () => {
  assert.ok(ids("რა ღირს ტრანსფერი ბათუმიდან ქუთაისამდე?").includes("transfer:batumi-kutaisi"));
  assert.ok(ids("Сколько стоит трансфер Батуми Тбилиси").includes("transfer:batumi-tbilisi"));
  assert.ok(ids("როგორ ხდება გადახდა?").includes("kb:pay"));
  assert.ok(ids("Mestia'ya tur var mı?").includes("tour:mestia"));
});

test("retrieval: a rare word (place) outweighs a common one (transfer)", () => {
  const got = ids("transfer to Kutaisi");
  assert.equal(got[2], "transfer:batumi-kutaisi");
});

test("retrieval: follow-up uses the earlier message", () => {
  const got = ids("how much is it?", [{ text: "Tell me about the Mestia tour", weight: 0.5 }]);
  assert.ok(got.includes("tour:mestia"));
});

test("retrieval: budget is respected", () => {
  const big = buildIndex([
    { id: "core", kind: "core", always: true, text: "x".repeat(100) },
    ...Array.from({ length: 20 }, (_, i): Chunk => ({ id: `p${i}`, kind: "place", text: `- Place Gonio ${i} ${"y".repeat(400)}` })),
  ]);
  const r = retrieve(big, [{ text: "Gonio", weight: 1 }], { budgetChars: 1500 });
  assert.ok(r.text.length <= 1500);
  assert.ok(r.chunks.length >= 2);
});

test("retrieval: nothing matched → only the always chunks", () => {
  assert.deepEqual(ids("hello"), ["core", "catalog"]);
});

test("knowledge entry: input is cleaned and checked", () => {
  const e = cleanEntryInput({ title: { ka: " გადახდა ", xx: "bad" }, content: { en: "Cash" }, category: "nope", pinned: "yes" });
  assert.equal(e.title.ka, "გადახდა");
  assert.equal(e.category, "general");
  assert.equal(e.pinned, false);
  assert.deepEqual(Object.keys(e.title), ["ka", "en", "ru", "tr", "ar"]);
  assert.throws(() => cleanEntryInput({ title: { ru: "x" }, content: { en: "y" } }), EntryError);
  assert.throws(() => cleanEntryInput({ title: { ka: "x" }, content: {} }), EntryError);
});

test("knowledge entry: stored docs normalize; text prefers English, matches other languages", () => {
  const e = normalizeEntry("abc123", { title: { ka: "გადახდა", en: "Payment" }, content: { ka: "ნაღდი", en: "Cash on the day" }, status: "weird", updatedAt: { toMillis: () => 5 } });
  assert.equal(e.status, "draft");
  assert.equal(e.updatedAt, 5);
  const t = entryText(e);
  assert.match(t.text, /Payment \(updated 1970-01-01\): Cash on the day/);
  assert.match(t.keywords, /გადახდა/);
  assert.match(t.keywords, /ნაღდი/);
});
