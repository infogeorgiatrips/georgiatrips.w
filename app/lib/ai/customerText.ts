// What the customer themselves wrote in a stored inbox message.
//
// Photos, voice messages, stickers and reactions are stored with a Georgian
// label ("🙏 რეაქცია", "📷 ფოტო · caption") for the admin panel. Those words
// are ours: read as the customer's, they turned an English chat Georgian.

interface StoredMessage {
  type?: string;
  text?: string;
}

const WRITTEN = new Set(["", "text", "button", "interactive"]);
const NO_WORDS = new Set(["reaction", "audio", "sticker", "location", "contacts", "document"]);
const LABEL = /^(?:\p{Extended_Pictographic}|\[)/u;

export const isReaction = (m: StoredMessage) => m?.type === "reaction";

export function customerWords(m: StoredMessage): string {
  const type = m?.type || "";
  const text = String(m?.text || "");
  if (NO_WORDS.has(type)) return "";
  if (WRITTEN.has(type)) return text === "[შეტყობინება]" ? "" : text;
  // "label · caption": the parts that are not our labels.
  return text.split(" · ").filter((part) => !LABEL.test(part)).join(" · ");
}
