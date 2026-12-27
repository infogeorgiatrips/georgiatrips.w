"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import { preparePhotoForChat } from "../lib/imageUpload";
import { REPLY_WINDOW_MS, WA_CONNECT_STATE } from "../lib/whatsappConfig";
import { listAllBookingsAdmin } from "../lib/bookingsFirestore";
import { STATUS_CONFIG } from "../lib/bookingModel";
import { InstagramIcon, MailIcon, MessengerIcon, WhatsAppIcon } from "../components/Icons";
import { MessageMedia, chatKey, importOldChats, inboxAction, messageCaption, useInbox } from "./useInbox";
import ManualBookingForm from "./ManualBookingForm";
import WhatsAppConnection from "./WhatsAppConnection";
import PageConnection from "./PageConnection";

// One inbox for WhatsApp, Facebook Messenger, Instagram Direct and customers'
// e-mails (picked out of Gmail by the mail reader): every chat
// is marked with the channel it came from, and replies go back the same way.
// Connection settings sit in a collapsed section below, loaded only when
// opened, so the chats themselves show up first.

const CHANNELS = {
  whatsapp: {
    label: "WhatsApp",
    Icon: WhatsAppIcon,
    sendUrl: "/api/admin/whatsapp",
    unnamed: "",
    sources: { site: "საიტიდან", phone: "ტელეფონიდან", ai: "🤖 AI" },
    lateReply: "უპასუხეთ ტელეფონის WhatsApp-იდან",
  },
  messenger: {
    label: "Messenger",
    Icon: MessengerIcon,
    sendUrl: "/api/admin/messenger",
    unnamed: "Facebook მომხმარებელი",
    sources: { site: "საიტიდან", page: "Facebook-იდან", ai: "🤖 AI" },
    lateReply: "უპასუხეთ Messenger-იდან ან Business Suite-იდან",
  },
  instagram: {
    label: "Instagram",
    Icon: InstagramIcon,
    sendUrl: "/api/admin/messenger",
    unnamed: "Instagram მომხმარებელი",
    sources: { site: "საიტიდან", page: "Instagram-იდან", ai: "🤖 AI" },
    lateReply: "უპასუხეთ Instagram-იდან ან Business Suite-იდან",
  },
  // One chat per sender address; replies go into their Gmail thread.
  email: {
    label: "E-mail",
    Icon: MailIcon,
    sendUrl: "/api/admin/mail",
    unnamed: "",
    sources: { site: "საიტიდან", gmail: "Gmail-იდან", ai: "🤖 AI" },
    lateReply: "",
    noWindow: true,
  },
};
// Who wrote the assistant's message (inboxAi.js authorOf): "gemini-helium", or
// "fixed:gemini-helium" when our code replaced the model's words with its own.
const aiAuthor = (by) => {
  if (!by) return "";
  if (!by.startsWith("fixed")) return by;
  const model = by.slice("fixed:".length);
  return model ? `საიტის მზა ტექსტი (პასუხობდა ${model})` : "საიტის მზა ტექსტი";
};

const FILTERS = [["", "ყველა"], ...Object.entries(CHANNELS).map(([key, c]) => [key, c.label])];

const AI_MODES = [
  ["off", "გამორთული"],
  ["suggest", "მონახაზი"],
  ["auto", "ავტომატური"],
];

const AI_PAUSE_MS = 4 * 60 * 60 * 1000;

const STATUS_TICKS = { sent: "✓", delivered: "✓✓", read: "✓✓", failed: "⚠" };

// Bookings store phones as typed ("+995 555…", "555…"); the last 9 digits
// identify a Georgian or most foreign mobile numbers well enough to match.
const phoneKey = (value) => String(value || "").replace(/\D/g, "").slice(-9);

const formatTime = (ms) =>
  ms
    ? new Date(ms).toLocaleString("ka-GE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "";

const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const MAX_PHOTOS = 10;

// The emoji of a stored reaction ("👍 რეაქცია"); "" when it was taken back.
const reactionEmoji = (m) => (m.text.startsWith("რეაქცია") ? "" : m.text.replace(/ რეაქცია$/, ""));

// Reactions belong on the message they are about. One whose message is not
// loaded (too old) stays in the thread as a line of its own.
function withReactions(messages) {
  const ids = new Set(messages.map((m) => m.id));
  const reactions = {};
  const thread = messages.filter((m) => {
    if (m.type !== "reaction" || !ids.has(m.replyTo)) return true;
    (reactions[m.replyTo] ||= {})[m.direction] = reactionEmoji(m);
    return false;
  });
  return { thread, reactions };
}

const tourName = (title) => (title && typeof title === "object" ? title.ka || title.en || "" : title || "");

function ChannelBadge({ channel }) {
  const info = CHANNELS[channel];
  if (!info) return null;
  const { Icon } = info;
  return (
    <span className={`inbox-channel is-${channel}`}>
      <Icon size={14} />
      {info.label}
    </span>
  );
}

export default function InboxManager({ tours = [] }) {
  const [selected, setSelected] = useState(null);
  const [channelFilter, setChannelFilter] = useState("");
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null);
  const [importing, setImporting] = useState(false);
  const [bookingsByPhone, setBookingsByPhone] = useState(null);
  // Back from Meta's WhatsApp signup page, the settings open to finish it.
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The chat a booking is being added from.
  const [bookingChat, setBookingChat] = useState(null);
  const threadEnd = useRef(null);

  const { loaded, conversations, contacts, imported, ai, messages, error, markRead, refresh } = useInbox(selected);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("state") === WA_CONNECT_STATE) setSettingsOpen(true);
  }, []);

  // WhatsApp: the message being answered, photos waiting to be sent
  // ({ file, url }), and the message whose emoji row is open.
  const [replyTo, setReplyTo] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [emojiFor, setEmojiFor] = useState("");
  const fileInput = useRef(null);
  const replyBox = useRef(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const clearPhotos = () => {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
  };
  // They belong to one chat: opening another drops them.
  useEffect(() => {
    setReplyTo(null);
    setEmojiFor("");
    return clearPhotos;
  }, [selected?.channel, selected?.id]);

  const { thread, reactions } = useMemo(() => withReactions(messages), [messages]);

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 8000);
  };

  const current = conversations.find((c) => chatKey(c) === chatKey(selected)) || null;
  const info = current ? CHANNELS[current.channel] : null;

  // Opening a chat marks it read.
  useEffect(() => {
    if (current?.unread > 0) markRead(current);
  }, [current?.channel, current?.id, current?.unread, markRead]);

  // The thread scrolls inside its own box (never the page): to the bottom when
  // a chat opens, and on a new message only if the admin is already near the
  // bottom, so reading older messages is not interrupted by the 3 s poll.
  const lastMessageId = messages[messages.length - 1]?.id;
  const scrolledChat = useRef("");
  const atBottom = useRef(true);
  const onThreadScroll = (e) => {
    const box = e.currentTarget;
    atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  };
  // A photo gets its height only once it has loaded: stay at the bottom then too.
  const onMediaLoad = (e) => {
    if (atBottom.current) e.currentTarget.scrollTop = e.currentTarget.scrollHeight;
  };
  useEffect(() => {
    const box = threadEnd.current?.parentElement;
    if (!box || !lastMessageId) return;
    const key = chatKey(selected);
    if (scrolledChat.current !== key || atBottom.current) {
      box.scrollTop = box.scrollHeight;
      atBottom.current = true;
    }
    scrolledChat.current = key;
  }, [lastMessageId, selected]);

  // Bookings are matched to WhatsApp numbers, read from Firestore only once a
  // WhatsApp chat is opened (not on every visit to the inbox).
  const whatsappOpen = current?.channel === "whatsapp";
  useEffect(() => {
    if (!whatsappOpen || bookingsByPhone) return;
    setBookingsByPhone({});
    listAllBookingsAdmin()
      .then((list) => {
        const map = {};
        for (const b of list) {
          const key = phoneKey(b.customer?.phone || b.customer?.whatsapp);
          if (key) (map[key] ||= []).push(b);
        }
        setBookingsByPhone(map);
      })
      .catch(() => {});
  }, [whatsappOpen, bookingsByPhone]);

  const displayName = (c) =>
    (c.channel === "whatsapp" && contacts[c.id]) || c.profileName || CHANNELS[c.channel]?.unnamed || (c.channel === "email" ? c.id : `+${c.id}`);

  const shown = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return conversations.filter(
      (c) =>
        (!channelFilter || c.channel === channelFilter) &&
        (!term ||
          `${contacts[c.id] || ""} ${c.profileName || ""} ${c.channel === "whatsapp" || c.channel === "email" ? c.id : ""} ${c.lastText || ""}`
            .toLowerCase()
            .includes(term))
    );
  }, [conversations, contacts, filter, channelFilter]);

  const unreadBy = useMemo(() => {
    // "" is the "all" filter.
    const counts = {};
    for (const c of conversations) {
      if (c.unread > 0) for (const key of [c.channel, ""]) counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [conversations]);

  const runImport = async () => {
    setImporting(true);
    try {
      await importOldChats();
      showMsg("success", "✓ ძველი მიმოწერა გადმოვიდა.");
      await refresh();
    } catch (err) {
      showMsg("error", err.message);
    } finally {
      setImporting(false);
    }
  };

  // Meta allows replies for 24 hours after the customer's last message; e-mail has no such window.
  const canReply = Boolean(info?.noWindow) || (current?.lastIncomingAt && Date.now() - current.lastIncomingAt < REPLY_WINDOW_MS);

  // Text selected in the open chat, for "🧠 ასწავლე AI-ს" (chatLearning.js).
  const [selection, setSelection] = useState("");
  const [learning, setLearning] = useState(false);
  const [aiSwitching, setAiSwitching] = useState(false);
  useEffect(() => setSelection(""), [selected?.channel, selected?.id]);
  const readSelection = () => {
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    const text = sel ? sel.toString().trim() : "";
    setSelection(text.length >= 3 ? text.slice(0, 4000) : "");
  };
  const teachAi = async () => {
    if (!current || !selection) return;
    setLearning(true);
    try {
      const { entry } = await inboxAction({ action: "ai-learn-chat", channel: current.channel, id: current.id, text: selection });
      showMsg("success", `🧠 AI-მ ისწავლა და შეინახა „AI ასისტენტი“ → ცოდნის ბაზაში: „${entry.title.ka || entry.title.en}“ — ${entry.content.ka || entry.content.en}`);
      setSelection("");
      window.getSelection()?.removeAllRanges();
    } catch (err) {
      showMsg("error", err.message);
    } finally {
      setLearning(false);
    }
  };

  const runAction = async (body) => {
    try {
      await inboxAction(body);
    } catch (err) {
      showMsg("error", err.message);
    }
  };

  // A suggested reply is shown until anything newer is written in the chat.
  // The assistant pauses for 4 hours after the team writes in a chat, unless it
  // was switched on again since (inboxAi.js teamActive).
  const lastTeamAt = Math.max(0, ...messages.filter((m) => m.direction === "out" && m.source !== "ai" && m.type !== "reaction" && m.timestamp > (current?.aiResumedAt || 0)).map((m) => m.timestamp));
  const aiPausedUntil = lastTeamAt + AI_PAUSE_MS > Date.now() ? lastTeamAt + AI_PAUSE_MS : 0;

  // One button: running → off; off or pausing → running again at once.
  const aiAnswers = Boolean(current) && !current.aiOff && !aiPausedUntil;
  const switchAi = async () => {
    setAiSwitching(true);
    await runAction({ action: "ai-chat", channel: current.channel, id: current.id, off: aiAnswers });
    setAiSwitching(false);
  };

  const aiDraft = current?.aiDraft && current.aiDraftAt >= current.lastMessageAt ? current.aiDraft : "";

  const addPhotos = (files) => {
    const images = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (!images.length) return;
    const room = MAX_PHOTOS - photos.length;
    if (images.length > room) showMsg("error", `ერთად მაქსიმუმ ${MAX_PHOTOS} ფოტო იგზავნება.`);
    setPhotos((prev) => [...prev, ...images.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };
  const removePhoto = (photo) => {
    URL.revokeObjectURL(photo.url);
    setPhotos((prev) => prev.filter((p) => p !== photo));
  };

  // One by one, the text as the first photo's caption. A photo leaves the list
  // once it is sent, so after an error only the rest are sent again.
  const sendPhotos = async (caption) => {
    for (const [i, photo] of photos.entries()) {
      const form = new FormData();
      form.set("to", current.id);
      form.set("file", await preparePhotoForChat(photo.file));
      if (i === 0 && caption) form.set("caption", caption);
      if (i === 0 && replyTo) form.set("replyTo", replyTo.id);
      const res = await adminFetch(info.sendUrl, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "ფოტო ვერ გაიგზავნა.");
      if (i === 0) {
        setDraft("");
        setReplyTo(null);
      }
      removePhoto(photo);
    }
  };

  const react = async (m, emoji) => {
    setEmojiFor("");
    try {
      const res = await adminFetch(info.sendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "react", to: current.id, messageId: m.id, emoji: reactions[m.id]?.out === emoji ? "" : emoji }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "რეაქცია ვერ გაიგზავნა.");
      await refresh();
    } catch (err) {
      showMsg("error", err.message);
    }
  };

  // `fromAiDraft`: the AI's draft sent as it is (stays marked "AI", so it
  // does not pause the assistant in this chat).
  const handleSend = async (e, override, { fromAiDraft = false } = {}) => {
    e.preventDefault();
    const text = (override ?? draft).trim();
    const withPhotos = override === undefined && photos.length > 0;
    if (sending || (!text && !withPhotos) || !current) return;
    setSending(true);
    atBottom.current = true; // what was just sent must be visible
    try {
      if (withPhotos) {
        await sendPhotos(text);
        await refresh();
        return;
      }
      const res = await adminFetch(info.sendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", channel: current.channel, to: current.id, text, fromAiDraft, ...(override === undefined && replyTo ? { replyTo: replyTo.id } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (override === undefined) {
        setDraft("");
        setReplyTo(null);
      }
      await refresh();
    } catch (err) {
      showMsg("error", err.message);
    } finally {
      setSending(false);
    }
  };

  const canAct = whatsappOpen && canReply;
  const quoteOf = (m) => (
    <span className="wa-quote">
      <strong>{m.direction === "out" ? "ჩვენ" : displayName(current)}</strong>
      {m.text.length > 160 ? `${m.text.slice(0, 160)}…` : m.text}
    </span>
  );

  const matchedBookings = whatsappOpen ? bookingsByPhone?.[phoneKey(current.id)] || [] : [];

  return (
    <div className="tp-wrap">
      {message && (
        <div className={`admin-alert ${message.type}`} role="status">
          {message.text}
        </div>
      )}

      {error && <p className="admin-hint wa-warn">მიმოწერა ვერ ჩაიტვირთა: {error}</p>}

      {!imported && (
        <p className="admin-hint">
          ძველი მიმოწერა ჯერ ისევ Firebase-შია.{" "}
          <button type="button" className="admin-btn-ghost wa-reconnect" onClick={runImport} disabled={importing}>
            {importing ? "..." : "ძველი მიმოწერის გადმოტანა"}
          </button>
        </p>
      )}

      {ai && (
        <p className="admin-hint">
          🤖 AI: <strong>{AI_MODES.find(([m]) => m === ai.mode)?.[1] || ai.mode}</strong>
          {ai.pilot && " (სატესტო რეჟიმი)"}. რეჟიმი, წესები, ლიმიტები და მენეჯერი: ტაბი „AI ასისტენტი“.
        </p>
      )}

      <div className={`wa-inbox${current ? " has-thread" : ""}`}>
        <aside className="wa-list">
          <div className="inbox-filters" role="group" aria-label="არხი">
            {FILTERS.map(([key, label]) => (
              <button
                key={key || "all"}
                type="button"
                className={`inbox-filter${channelFilter === key ? " is-active" : ""}`}
                onClick={() => setChannelFilter(key)}
              >
                {label}
                {unreadBy[key] > 0 && <span className="adm-badge is-warn">{unreadBy[key]}</span>}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="tpl-input"
            placeholder="ძებნა სახელით, ნომრით ან ტექსტით..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {!loaded ? (
            <p className="admin-hint">იტვირთება...</p>
          ) : shown.length === 0 ? (
            <p className="admin-hint">{conversations.length ? "ვერაფერი მოიძებნა." : "შეტყობინებები ჯერ არ არის."}</p>
          ) : (
            <ul>
              {shown.map((c) => (
                <li key={chatKey(c)}>
                  <button
                    type="button"
                    className={`wa-conv${chatKey(c) === chatKey(selected) ? " is-active" : ""}`}
                    onClick={() => setSelected({ channel: c.channel, id: c.id })}
                  >
                    <span className="wa-conv-top">
                      <ChannelBadge channel={c.channel} />
                      <small>{formatTime(c.lastMessageAt)}</small>
                    </span>
                    <span className="wa-conv-top">
                      <strong>{displayName(c)}</strong>
                      {c.unread > 0 && <span className="adm-badge is-warn">{c.unread}</span>}
                    </span>
                    <span className="wa-conv-text">
                      {c.lastDirection === "out" && "↩ "}
                      {c.lastText}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="wa-thread">
          {!current ? (
            <p className="admin-hint wa-empty">აირჩიეთ საუბარი მარცხნივ.</p>
          ) : (
            <>
              <header className="wa-thread-head">
                <button type="button" className="admin-btn-ghost wa-back" onClick={() => setSelected(null)}>
                  ←
                </button>
                <div>
                  <ChannelBadge channel={current.channel} />
                  <strong>{displayName(current)}</strong>
                  {current.channel === "whatsapp" && (
                    <small>
                      <a href={`https://wa.me/${current.id}`} target="_blank" rel="noopener noreferrer">+{current.id}</a>
                    </small>
                  )}
                  {current.channel === "email" && (
                    <small>
                      <a href={`mailto:${current.id}`}>{current.id}</a>
                      {current.emailMeta?.subject && ` · ${current.emailMeta.subject}`}
                    </small>
                  )}
                </div>
                {ai && ai.mode !== "off" && (
                  <button
                    type="button"
                    className={`admin-btn-ghost inbox-ai-toggle${aiAnswers ? " is-on" : ""}`}
                    disabled={aiSwitching}
                    onClick={switchAi}
                    title={aiAnswers ? "დააჭირეთ და AI ამ ჩატში გაჩერდება" : "დააჭირეთ და AI ამ ჩატში ისევ უპასუხებს"}
                  >
                    🤖{" "}
                    {current.aiOff
                      ? "AI გათიშულია"
                      : aiPausedUntil
                        ? `AI პაუზაზეა ${formatClock(aiPausedUntil)}-მდე`
                        : "AI ჩართულია"}
                    <b>{aiAnswers ? "⏸ გათიშვა" : "▶ ჩართვა"}</b>
                  </button>
                )}
                <button type="button" className="admin-btn-ghost" onClick={() => setBookingChat({ channel: current.channel, id: current.id, name: displayName(current) })}>
                  📅 ჯავშნის დამატება
                </button>
                {current.requestForwardedAt > 0 && (
                  <small className="wa-connected" title="AI-მ მზა მოთხოვნა მენეჯერს გადაუგზავნა">
                    📨 გადაეგზავნა {formatClock(current.requestForwardedAt)}
                  </small>
                )}
              </header>

              {matchedBookings.length > 0 && (
                <div className="wa-bookings">
                  {matchedBookings.slice(0, 3).map((b) => (
                    <span key={b.id || b.bookingId} className="wa-booking">
                      {STATUS_CONFIG[b.status]?.icon} {b.bookingId} · {tourName(b.tourTitle)}
                      {b.trip?.date && ` · ${b.trip.date}`}
                    </span>
                  ))}
                </div>
              )}

              <ol className="wa-messages" onScroll={onThreadScroll} onLoadCapture={onMediaLoad} onMouseUp={readSelection} onTouchEnd={readSelection} onKeyUp={readSelection}>
                {thread.map((m) => {
                  const caption = messageCaption(m, Boolean(m.mediaUrl || m.mediaId));
                  const reaction = reactions[m.id];
                  const emojis = [reaction?.in, reaction?.out].filter(Boolean).join(" ");
                  const quoted = m.replyTo && m.type !== "reaction" ? messages.find((x) => x.id === m.replyTo) : null;
                  return (
                    <li key={m.id} className={`wa-msg is-${m.direction}${emojis ? " has-reaction" : ""}`}>
                      {quoted && quoteOf(quoted)}
                      <MessageMedia message={m} />
                      {caption && <span className="wa-msg-text">{caption}</span>}
                      <span className="wa-msg-foot">
                        {canAct && m.type !== "reaction" && (
                          <>
                            <button
                              type="button"
                              className="wa-act"
                              title="პასუხი ამ შეტყობინებაზე"
                              aria-label="პასუხი ამ შეტყობინებაზე"
                              onClick={() => {
                                setReplyTo(m);
                                replyBox.current?.focus();
                              }}
                            >
                              ↩
                            </button>
                            <button
                              type="button"
                              className="wa-act"
                              title="რეაქცია"
                              aria-label="რეაქცია"
                              aria-expanded={emojiFor === m.id}
                              onClick={() => setEmojiFor(emojiFor === m.id ? "" : m.id)}
                            >
                              ☺
                            </button>
                          </>
                        )}
                        <small>
                          {info.sources[m.source] && `${info.sources[m.source]} · `}
                          {m.source === "ai" && m.aiModel && <b className="inbox-ai-model">{aiAuthor(m.aiModel)} · </b>}
                          {formatTime(m.timestamp)}
                          {m.direction === "out" && STATUS_TICKS[m.status] && current.channel === "whatsapp" && (
                            <span className={m.status === "read" ? "wa-read" : ""} title={m.error || undefined}> {STATUS_TICKS[m.status]}</span>
                          )}
                        </small>
                      </span>
                      {emojiFor === m.id && canAct && (
                        <span className="wa-emoji" role="group" aria-label="აირჩიეთ რეაქცია">
                          {REACTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className={reaction?.out === emoji ? "is-mine" : ""}
                              aria-pressed={reaction?.out === emoji}
                              title={reaction?.out === emoji ? "რეაქციის მოხსნა" : undefined}
                              onClick={() => react(m, emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </span>
                      )}
                      {emojis && <span className="wa-reactions">{emojis}</span>}
                    </li>
                  );
                })}
                <li ref={threadEnd} aria-hidden="true" />
              </ol>

              {selection ? (
                <div className="inbox-ai-learn">
                  <span>
                    მონიშნულია: „{selection.length > 140 ? `${selection.slice(0, 140)}…` : selection}“
                  </span>
                  <button type="button" className="admin-btn-primary" disabled={learning} onClick={teachAi}>
                    {learning ? "AI სწავლობს..." : "🧠 ასწავლე AI-ს"}
                  </button>
                  <button type="button" className="admin-btn-ghost" onClick={() => setSelection("")}>
                    ✕
                  </button>
                </div>
              ) : (
                <small className="admin-hint inbox-ai-learn-hint">🧠 AI-ს რომ რამე ასწავლოთ (ფასი, პირობა), მონიშნეთ ტექსტი ჩატში.</small>
              )}

              {aiDraft && canReply && (
                <div className="inbox-ai-draft">
                  <small>🤖 AI-ის შემოთავაზებული პასუხი{current.aiDraftModel && ` · ${aiAuthor(current.aiDraftModel)}`}</small>
                  <p>{aiDraft}</p>
                  <div>
                    <button type="button" className="admin-btn-primary" disabled={sending} onClick={(e) => handleSend(e, aiDraft, { fromAiDraft: true })}>
                      გაგზავნა
                    </button>
                    <button type="button" className="admin-btn-ghost" onClick={() => setDraft(aiDraft)}>
                      ჩასწორება
                    </button>
                    <button
                      type="button"
                      className="admin-btn-ghost"
                      onClick={() => runAction({ action: "ai-draft-clear", channel: current.channel, id: current.id })}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {current.requestDraft?.summary && (
                <RequestDraft key={`${chatKey(current)}:${current.requestDraft.at}`} conversation={current} onDone={refresh} onError={(t) => showMsg("error", t)} onOk={(t) => showMsg("success", t)} />
              )}

              {canReply ? (
                <div className="wa-compose">
                  {replyTo && (
                    <div className="wa-compose-quote">
                      {quoteOf(replyTo)}
                      <button type="button" className="admin-btn-ghost" aria-label="პასუხის გაუქმება" onClick={() => setReplyTo(null)}>
                        ✕
                      </button>
                    </div>
                  )}
                  {photos.length > 0 && (
                    <div className="wa-photos">
                      {photos.map((p) => (
                        <span key={p.url} className="wa-photo">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.url} alt={p.file.name || "ფოტო"} />
                          <button type="button" aria-label="ფოტოს მოშორება" disabled={sending} onClick={() => removePhoto(p)}>
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <form className="wa-reply" onSubmit={handleSend}>
                    {whatsappOpen && (
                      <>
                        <input
                          ref={fileInput}
                          type="file"
                          accept="image/*"
                          multiple
                          hidden
                          onChange={(e) => {
                            addPhotos(e.target.files);
                            e.target.value = "";
                          }}
                        />
                        <button type="button" className="wa-attach" title="ფოტოს დამატება" aria-label="ფოტოს დამატება" disabled={sending} onClick={() => fileInput.current?.click()}>
                          📷
                        </button>
                      </>
                    )}
                    <textarea
                      ref={replyBox}
                      className="tpl-input"
                      rows={current.channel === "email" ? 6 : 2}
                      placeholder={current.channel === "email" ? "მეილის პასუხი (იმავე Gmail-ის მიმოწერაში წავა)..." : `პასუხი ${info.label}-ში...`}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onPaste={(e) => {
                        // A copied screenshot or photo.
                        if (whatsappOpen && e.clipboardData.files.length) {
                          e.preventDefault();
                          addPhotos(e.clipboardData.files);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleSend(e);
                      }}
                    />
                    <button type="submit" className="admin-btn-primary" disabled={sending || (!draft.trim() && !photos.length)}>
                      {sending ? "..." : "გაგზავნა"}
                    </button>
                  </form>
                </div>
              ) : (
                <p className="admin-hint wa-warn">
                  კლიენტის ბოლო შეტყობინებიდან 24 საათზე მეტი გავიდა — Meta საიტიდან წერის უფლებას აღარ იძლევა.{" "}
                  {info.lateReply} (პასუხი აქაც გამოჩნდება).
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {bookingChat && (
        <ManualBookingForm
          chat={bookingChat}
          tours={tours}
          onClose={() => setBookingChat(null)}
          onSaved={({ bookingId }) => {
            setBookingChat(null);
            showMsg("success", `✓ ჯავშანი ${bookingId} დაემატა.`);
          }}
        />
      )}

      <details className="tp-card wa-demo" open={settingsOpen} onToggle={(e) => setSettingsOpen(e.currentTarget.open)}>
        <summary className="tp-subtitle">არხების მიერთება და სტატუსი</summary>
        {settingsOpen && (
          <>
            <WhatsAppConnection />
            <PageConnection />
          </>
        )}
      </details>
    </div>
  );
}

// Pilot mode: a ready request the AI prepared from the chat. The admin checks
// (and may correct) it, then sends it on to the manager, or drops it.
function RequestDraft({ conversation, onDone, onError, onOk }) {
  const [text, setText] = useState(conversation.requestDraft.summary);
  const [busy, setBusy] = useState(false);
  const target = { channel: conversation.channel, id: conversation.id };
  const run = async (body, okText) => {
    setBusy(true);
    try {
      await inboxAction(body);
      if (okText) onOk(okText);
      await onDone();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="inbox-ai-draft inbox-request-draft">
      <small>📝 მზა მოთხოვნა მენეჯერისთვის (AI-მ მოამზადა, ჯერ არ გაგზავნილა). შეამოწმეთ და გადააგზავნეთ:</small>
      <textarea className="tpl-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
      {conversation.requestDraft.offer && (
        <small>
          💰 ფასი საიტის მონაცემებიდან: <strong>{conversation.requestDraft.offer.total} ₾</strong> (
          {conversation.requestDraft.offer.items.map((i) => `${i.label}: ${i.unitPrice} ₾${i.qty > 1 ? ` × ${i.qty}` : ""}`).join("; ")}).{" "}
          {conversation.requestDraft.offer.status
            ? "ფასი კლიენტისთვის უკვე ჩაწერილია პასუხის მონახაზში."
            : "მენეჯერს ამ ფასს შევთავაზებთ; 15 წუთში თუ არ უპასუხა, კლიენტს გაეგზავნება."}
        </small>
      )}
      <div>
        <button
          type="button"
          className="admin-btn-primary"
          disabled={busy || !text.trim()}
          onClick={() => run({ action: "request-forward", ...target, summary: text }, "✓ მოთხოვნა მენეჯერს გადაეგზავნა.")}
        >
          {busy ? "..." : "📨 მენეჯერთან გადაგზავნა"}
        </button>
        <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => run({ action: "request-draft-clear", ...target })}>
          ✕
        </button>
      </div>
    </div>
  );
}

const formatClock = (ms) => new Date(ms).toLocaleString("ka-GE", { hour: "2-digit", minute: "2-digit" });
