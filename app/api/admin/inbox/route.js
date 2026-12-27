import { NextResponse, after } from "next/server";
import { requireAdmin } from "../../../lib/server/adminAuth";
import {
  CHANNELS,
  InboxError,
  getConfig,
  getConversation,
  listContacts,
  listConversations,
  listMessages,
  markRead,
  setAiDraft,
  setAiOff,
  setConfig,
  setConfigEntry,
  setRequestDraft,
  unreadCounts,
} from "../../../lib/server/inboxStore";
import { importFromFirestore } from "../../../lib/server/inboxImport";
import { autoLearnChats, learnFromSelection } from "../../../lib/server/chatLearning";
import { checkKeys } from "../../../lib/ai/json.ts";
import { MAX_RULE_PART, RULE_PARTS } from "../../../lib/ai/ownerRules.ts";
import { chatOrders, noteChatBooking } from "../../../lib/server/chatBookings";
import { saveForwardSettings, submitTemplate, templateStatus } from "../../../lib/server/tourRequests";
import {
  AI_MODES,
  MAX_INSTRUCTIONS,
  PILOT,
  answerResumed,
  chatBookingForm,
  discardLearnedDraft,
  forwardRequestDraft,
  getAiSettings,
  learnPending,
  saveLearned,
  testAi,
} from "../../../lib/server/inboxAi";

// Admin panel → WhatsApp / Messenger chats (Neon). The tabs poll this.
//   GET ?counts=1                          chats with unread messages, per channel
//   GET [?channel=whatsapp]                conversation list, all channels by default (+ phone contact names)
//   GET ?channel=whatsapp&conversation=ID  one chat's latest messages
//   POST { action: "read", channel, id }   mark a chat read
//   POST { action: "import" }              copy the old chats over from Firestore
//   POST { action: "ai-settings", mode, channels, emailAuto? }   inbox assistant mode (off / suggest / auto);
//                                          emailAuto: e-mail replies go out by themselves
//   POST { action: "ai-chat", channel, id, off }     assistant on/off for one chat;
//                                          on also ends the pause after the team's own message
//   POST { action: "ai-draft-clear", channel, id }  drop a suggested reply
//   POST { action: "ai-test", question? }            one test request to Gemini
//   POST { action: "ai-rules", part, text }          one of the four parts of the owner's rules (null: the original text)
//   POST { action: "ai-instructions", text }         the earlier single rules box, until it is empty
//   POST { action: "ai-learn" }                      read the team's unread replies now (a few batches; .run says what is left)
//   POST { action: "forward-settings", enabled, phone, name }  where ready tour requests go
//   POST { action: "forward-status" | "forward-template" }    the WhatsApp template: status / submit
//   POST { action: "ai-learned", text }              save (= approve) the notes the assistant may use
//   POST { action: "ai-learned-discard" }            drop the notes it proposed since the last approval
//   POST { action: "request-forward", channel, id, summary }  pilot: send a ready request on to the manager
//   POST { action: "request-draft-clear", channel, id }       pilot: drop a ready request
//   POST { action: "booking-orders" }                         orders in the chats that are not booked yet
//   POST { action: "booking-form", channel, id }              the booking form's values, read from the chat
//   POST { action: "booking-saved", channel, id, bookingId, type, date, title }  that chat's booking was stored
export const dynamic = "force-dynamic";
// The AI test and a round of learning may wait on three Gemini models in turn.
export const maxDuration = 120;

function fail(err) {
  if (!(err instanceof InboxError)) console.error("[admin inbox]", err);
  return NextResponse.json({ error: err?.message || "error" }, { status: err?.status || 500 });
}

function channelOf(value) {
  if (!CHANNELS.has(value)) throw new InboxError("unknown_channel", 400);
  return value;
}

export async function GET(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });

  const params = request.nextUrl.searchParams;
  try {
    if (params.get("counts")) return NextResponse.json(await unreadCounts());
    // Only the assistant settings (admin → "AI ასისტენტი").
    if (params.get("ai")) return NextResponse.json({ ai: await getAiSettings() });
    const conversation = params.get("conversation");
    if (conversation) {
      return NextResponse.json({ messages: await listMessages(channelOf(params.get("channel")), conversation) });
    }
    // Without a channel: every channel's chats, newest first (the shared inbox).
    const channel = params.get("channel") ? channelOf(params.get("channel")) : "";
    const [conversations, contacts, imported, ai] = await Promise.all([
      listConversations(channel),
      !channel || channel === "whatsapp" ? listContacts() : {},
      getConfig("import"),
      getAiSettings(),
    ]);
    return NextResponse.json({ conversations, contacts, imported: Boolean(imported), ai });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request) {
  const admin = await requireAdmin(request);
  if (admin.error) return NextResponse.json({ error: admin.error }, { status: admin.status });

  const payload = await request.json().catch(() => ({}));
  try {
    if (payload.action === "read") {
      await markRead(channelOf(payload.channel), String(payload.id || ""));
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "ai-settings") {
      if (!AI_MODES.includes(payload.mode)) throw new InboxError("unknown_mode", 400);
      if (PILOT && payload.mode === "auto") {
        throw new InboxError("სატესტო (პილოტ) რეჟიმში ავტომატური პასუხები გამორთულია: AI მხოლოდ მონახაზს წერს.", 400);
      }
      const channels = Object.fromEntries([...CHANNELS].map((c) => [c, payload.channels?.[c] !== false]));
      await setConfig("ai", { mode: payload.mode, channels, ...(typeof payload.emailAuto === "boolean" ? { emailAuto: payload.emailAuto } : {}) });
      return NextResponse.json(await getAiSettings());
    }
    if (payload.action === "ai-test") {
      try {
        return NextResponse.json(await testAi(payload.question));
      } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 502 });
      }
    }
    if (payload.action === "ai-rules") {
      if (!RULE_PARTS.includes(payload.part)) throw new InboxError("ასეთი ნაწილი არ არის.", 400);
      const text = payload.text === null ? null : String(payload.text ?? "");
      if (text && text.length > MAX_RULE_PART) throw new InboxError(`ტექსტი ძალიან გრძელია (მაქს. ${MAX_RULE_PART} სიმბოლო).`, 400);
      await setConfigEntry("ai", "ruleParts", payload.part, text);
      return NextResponse.json(await getAiSettings());
    }
    if (payload.action === "ai-instructions") {
      const text = String(payload.text || "");
      if (text.length > MAX_INSTRUCTIONS) throw new InboxError(`ტექსტი ძალიან გრძელია (მაქს. ${MAX_INSTRUCTIONS} სიმბოლო).`, 400);
      await setConfig("ai", { instructions: text });
      return NextResponse.json(await getAiSettings());
    }
    if (payload.action === "forward-settings" || payload.action === "forward-status" || payload.action === "forward-template") {
      try {
        if (payload.action === "forward-settings") return NextResponse.json(await saveForwardSettings(payload));
        if (payload.action === "forward-template") return NextResponse.json({ template: await submitTemplate() });
        return NextResponse.json({ template: await templateStatus() });
      } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    if (payload.action === "ai-learn" || payload.action === "ai-learned" || payload.action === "ai-learned-discard") {
      try {
        if (payload.action === "ai-learned-discard") return NextResponse.json(await discardLearnedDraft());
        return NextResponse.json(payload.action === "ai-learn" ? await learnPending() : await saveLearned(payload.text));
      } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    // Text the admin selected in a chat → one knowledge-base entry.
    if (payload.action === "ai-learn-chat") {
      try {
        const actor = admin.user?.email || "admin";
        return NextResponse.json(await learnFromSelection({ channel: channelOf(payload.channel), id: String(payload.id || ""), text: payload.text, actor }));
      } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    // Automatic learning from the team's replies: on/off, or one run now.
    if (payload.action === "ai-chat-learn-settings") {
      await setConfig("ai", { chatLearn: payload.on !== false });
      return NextResponse.json(await getAiSettings());
    }
    if (payload.action === "ai-chat-learn-now") {
      try {
        const run = await autoLearnChats();
        return NextResponse.json({ ...(await getAiSettings()), run });
      } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    // Is every key accepted? (no quota is spent)
    if (payload.action === "ai-keys-check") {
      return NextResponse.json({ keys: await checkKeys() });
    }
    if (payload.action === "booking-orders") return NextResponse.json({ orders: await chatOrders() });
    if (payload.action === "booking-form") {
      const channel = channelOf(payload.channel);
      try {
        return NextResponse.json(await chatBookingForm(channel, String(payload.id || "")));
      } catch (err) {
        return NextResponse.json({ error: `ჩატი ვერ წავიკითხე: ${err.message}` }, { status: err.status || 502 });
      }
    }
    if (payload.action === "booking-saved") {
      const channel = channelOf(payload.channel);
      const id = String(payload.id || "");
      if (!payload.bookingId || !(await getConversation(channel, id))) throw new InboxError("not_found", 404);
      await noteChatBooking(channel, id, payload);
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "ai-chat") {
      const channel = channelOf(payload.channel);
      const id = String(payload.id || "");
      await setAiOff(channel, id, payload.off);
      if (!payload.off) after(() => answerResumed(channel, id).catch((err) => console.error("[admin/inbox] resumed chat not answered:", err?.message || err)));
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "request-forward") {
      try {
        const summary = payload.summary == null ? undefined : String(payload.summary);
        return NextResponse.json(await forwardRequestDraft(channelOf(payload.channel), String(payload.id || ""), summary));
      } catch (err) {
        if (err instanceof InboxError) throw err;
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    if (payload.action === "request-draft-clear") {
      await setRequestDraft(channelOf(payload.channel), String(payload.id || ""), null);
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "ai-draft-clear") {
      await setAiDraft(channelOf(payload.channel), String(payload.id || ""), "");
      return NextResponse.json({ ok: true });
    }
    if (payload.action === "import") {
      return NextResponse.json(await importFromFirestore());
    }
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}
