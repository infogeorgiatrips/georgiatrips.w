// What is sent to Meta for a quoted reply, a photo and a reaction, and what
// the inbox keeps of it. Meta and the database are stand-ins.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
let calls, saved, metaError;
beforeEach(() => {
  calls = [];
  saved = [];
  metaError = null;
});
mock.module(at("server/adminAuth.js"), { exports: { getAdminDb: () => null, requireAdmin: async () => ({ user: {} }) } });
mock.module(at("server/notifyBooking.js"), { exports: { sendTelegram: async () => true } });
mock.module(at("server/inboxStore.js"), {
  exports: { noteDraftModel: async () => {},
    getConfig: async () => ({ token: "T", phoneNumberId: "111" }),
    setConfig: async () => {},
    saveContacts: async () => {},
    updateMessageStatus: async () => {},
    saveMessages: async (_c, items, options) => void saved.push({ ...items[0], options }),
  },
});
// The booking reader has tests of its own (confirm-flow.test.mjs).
const noted = [];
mock.module(at("server/inboxAi.js"), { exports: { noteTeamMessages: async (items) => void noted.push(...items) } });
globalThis.fetch = async (url, { body }) => {
  calls.push({ url: String(url), body: typeof body === "string" ? JSON.parse(body) : body });
  if (metaError) return Response.json({ error: metaError }, { status: 400 });
  return Response.json(String(url).endsWith("/media") ? { id: "MEDIA1" } : { messages: [{ id: "wamid.new" }] });
};

const { POST } = await import("../../app/api/admin/whatsapp/route.js");
const json = (body) => POST(new Request("https://x/api/admin/whatsapp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
const multipart = (fields) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return POST(new Request("https://x/api/admin/whatsapp", { method: "POST", body: form }));
};
const jpeg = () => new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" });

test("a reply quotes the message; a plain text does not", async () => {
  await json({ action: "send", to: "+995 555", text: "hi", replyTo: "wamid.old" });
  assert.deepEqual(calls[0].body.context, { message_id: "wamid.old" });
  assert.equal(saved[0].record.replyTo, "wamid.old");
  await json({ action: "send", to: "995555", text: "hi" });
  assert.equal("context" in calls[1].body, false);
  assert.equal("replyTo" in saved[1].record, false);
});

test("a photo is uploaded, then sent with its caption", async () => {
  const res = await multipart({ to: "995555", file: jpeg(), caption: "look", replyTo: "wamid.old" });
  assert.equal(res.status, 200);
  assert.match(calls[0].url, /\/111\/media$/);
  assert.equal(calls[0].body.get("messaging_product"), "whatsapp");
  assert.equal(calls[0].body.get("file").type, "image/jpeg");
  assert.deepEqual(calls[1].body.image, { id: "MEDIA1", caption: "look" });
  assert.deepEqual(calls[1].body.context, { message_id: "wamid.old" });
  assert.equal(saved[0].record.mediaId, "MEDIA1");
  assert.equal(saved[0].record.text, "📷 ფოტო · look");
});

test("a file WhatsApp does not take is refused before Meta is asked", async () => {
  const res = await multipart({ to: "995555", file: new File(["x"], "a.webp", { type: "image/webp" }) });
  assert.equal(res.status, 415);
  assert.equal(calls.length, 0);
});

test("a reaction is sent and taken back without touching the chat list", async () => {
  await json({ action: "react", to: "995555", messageId: "wamid.old", emoji: "❤️" });
  assert.deepEqual(calls[0].body.reaction, { message_id: "wamid.old", emoji: "❤️" });
  assert.equal(saved[0].record.text, "❤️ რეაქცია");
  assert.deepEqual(saved[0].options, { summary: false });
  await json({ action: "react", to: "995555", messageId: "wamid.old", emoji: "" });
  assert.equal(calls[1].body.reaction.emoji, "");
  assert.equal(saved[1].record.text, "რეაქცია მოიხსნა");
  assert.equal((await json({ action: "react", to: "995555", messageId: "wamid.old", emoji: "hello" })).status, 400);
});

test("outside the 24-hour window the admin is told to use the phone", async () => {
  metaError = { code: 131047, message: "Re-engagement message" };
  const res = await json({ action: "send", to: "995555", text: "hi" });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /24 საათზე/);
  assert.equal(saved.length, 0);
});
