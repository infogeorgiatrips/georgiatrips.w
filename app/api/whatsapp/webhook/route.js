import { NextResponse, after } from "next/server";
import { alertNewMessages, processWebhook, verifySignature } from "../../../lib/server/whatsapp";
import { answerNewMessages, noteTeamMessages, sendDueOffers } from "../../../lib/server/inboxAi";
import { keepManagerWindowOpen } from "../../../lib/server/tourRequests";

// Meta's WhatsApp webhook (Meta app → WhatsApp → Configuration).
// GET answers the one-time verification; POST receives messages, echoes of
// replies sent from the phone, chat history and contacts.
export const dynamic = "force-dynamic";
// The inbox assistant answers after the webhook reply (inboxAi.js).
// Up to 24 s until the customer stops typing, then up to 40 s for the models.
export const maxDuration = 120;

export async function GET(request) {
  const params = request.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === expected) {
    return new Response(params.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  // Saved before answering: on an error Meta gets a 500 and retries, so no
  // message is lost. Only the Telegram alert waits until after the reply.
  try {
    const team = [];
    const alerts = await processWebhook(body, team);
    // The team told a customer that the booking is confirmed: it is stored.
    if (team.length) after(() => noteTeamMessages(team));
    if (alerts.length) {
      after(() => alertNewMessages(alerts));
      after(() => answerNewMessages(alerts.map((a) => ({ channel: "whatsapp", id: a.phone }))));
    }
  } catch (err) {
    console.error("[whatsapp webhook] failed:", err?.message || err);
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
  // Any webhook call is a chance to keep the manager's WhatsApp window open.
  after(() => keepManagerWindowOpen().catch((err) => console.error("[whatsapp webhook] manager ping:", err?.message || err)));
  // Prices the manager has not answered in time go to the customer.
  after(() => sendDueOffers().catch((err) => console.error("[whatsapp webhook] offers:", err?.message || err)));
  return NextResponse.json({ ok: true });
}
