import { NextResponse, after } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import { noteDraftModel } from "../../../lib/server/inboxStore";
import { noteTeamMessages } from "../../../lib/server/inboxAi";
import {
  WhatsAppError,
  connectWhatsApp,
  connectWithToken,
  getConnectionStatus,
  retrySync,
  sendPhoto,
  sendReaction,
  sendText,
} from "../../../lib/server/whatsapp";

// Admin panel → WhatsApp tab.
//   GET                                   connection status (never the token)
//   POST { action: "connect", code, redirectUri, wabaId? }   finish Embedded Signup
//   POST { action: "connect-token", token, wabaId, phoneNumberId }   own number, system-user token
//   POST { action: "sync" }              re-request contacts + chat history
//   POST { action: "send", to, text, replyTo? }     reply to a customer (replyTo: the message it quotes)
//   POST { action: "react", to, messageId, emoji }  react to a message ("" takes it back)
//   POST multipart: to, file, caption?, replyTo?    send a photo (JPG / PNG)
export const dynamic = "force-dynamic";
// A photo goes to Meta twice: the upload, then the message. After a text the
// assistant reads whether it confirms a booking (noteTeamMessages).
export const maxDuration = 90;

function fail(err) {
  if (!(err instanceof WhatsAppError)) console.error("[admin whatsapp]", err);
  return NextResponse.json({ error: err?.message || "error" }, { status: err?.status || 500 });
}

export async function GET(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });
  try {
    return NextResponse.json(await getConnectionStatus());
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });

  try {
    if ((request.headers.get("content-type") || "").startsWith("multipart/form-data")) {
      const form = await request.formData();
      return NextResponse.json(
        await sendPhoto({ to: form.get("to"), file: form.get("file"), caption: form.get("caption"), replyTo: form.get("replyTo") })
      );
    }
    const payload = await request.json().catch(() => ({}));
    if (payload.action === "connect") {
      return NextResponse.json(await connectWhatsApp(payload));
    }
    if (payload.action === "connect-token") {
      return NextResponse.json(await connectWithToken(payload));
    }
    if (payload.action === "sync") {
      return NextResponse.json(await retrySync());
    }
    if (payload.action === "send") {
      // An AI draft the admin sent unchanged stays marked "ai": it does not
      // pause the assistant in that chat, and it is not "learned" as the team's.
      const source = payload.fromAiDraft === true ? "ai" : "site";
      const sent = await sendText({ to: payload.to, text: payload.text, source, replyTo: payload.replyTo });
      if (source === "ai" && sent.id) await noteDraftModel("whatsapp", sent.id).catch(() => {});
      if (source === "site") after(() => noteTeamMessages([{ channel: "whatsapp", id: String(payload.to).replace(/\D/g, ""), text: sent.text, at: sent.timestamp }]));
      return NextResponse.json(sent);
    }
    if (payload.action === "react") {
      return NextResponse.json(await sendReaction({ to: payload.to, messageId: payload.messageId, emoji: payload.emoji }));
    }
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}
