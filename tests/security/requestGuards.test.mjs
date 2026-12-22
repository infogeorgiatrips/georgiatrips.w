import { test } from "node:test";
import assert from "node:assert/strict";
import { readJsonBody, parseBookingRequest, RequestError } from "../../app/lib/server/requestGuards.js";

// A body sent in chunks without Content-Length, as a script could.
function chunked(chunks, type = "application/json") {
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  return new Request("https://www.georgiatrips.ge/api/x", { method: "POST", headers: { "content-type": type }, body: stream, duplex: "half" });
}

async function code(promise) {
  try {
    await promise;
    return "ok";
  } catch (err) {
    assert.ok(err instanceof RequestError);
    return `${err.status}:${err.code}`;
  }
}

test("readJsonBody: oversized body without Content-Length is cut off (413)", async () => {
  const big = chunked(['{"a":"', "x".repeat(10_000), "x".repeat(10_000), '"}']);
  assert.equal(await code(readJsonBody(big, 16 * 1024)), "413:payload_too_large");
});

test("readJsonBody: declared Content-Length over the limit is 413 before reading", async () => {
  const r = new Request("https://www.georgiatrips.ge/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "999999" },
    body: "{}",
  });
  assert.equal(await code(readJsonBody(r, 1024)), "413:payload_too_large");
});

test("readJsonBody: non-JSON content type is 415, broken JSON is 400", async () => {
  assert.equal(await code(readJsonBody(chunked(["{}"], "text/plain"), 1024)), "415:unsupported_media_type");
  assert.equal(await code(readJsonBody(chunked(["{not json"]), 1024)), "400:invalid_json");
  assert.deepEqual(await readJsonBody(chunked(['{"ok":', "true}"]), 1024), { ok: true });
});

test("parseBookingRequest: wrong types and oversized fields are refused", () => {
  assert.throws(() => parseBookingRequest([]), RequestError);
  assert.throws(() => parseBookingRequest({ name: { $gt: "" } }), (e) => e.field === "name");
  assert.throws(() => parseBookingRequest({ notes: "x".repeat(5001) }), (e) => e.field === "notes");
  assert.throws(() => parseBookingRequest({ source: { a: { nested: true } } }), (e) => e.field.startsWith("source"));
  const ok = parseBookingRequest({ name: "Nino", phone: "+995555123456", people: 2, notes: "ok" });
  assert.equal(ok.name, "Nino");
});
