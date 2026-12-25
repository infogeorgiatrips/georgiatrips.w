import { MONTH_NAMES } from "./toursShared";

// The feelings a traveller can add to a story, as they are stored.
export const FEELINGS = {
  happy: "😊 ბედნიერი",
  excited: "😍 აღფრთოვანებული",
  inspired: "🤩 შთაგონებული",
  ready: "😎 თავგადასავლებისთვის მზად",
  peaceful: "🌿 მშვიდი",
};

export const feelingKey = (stored) => Object.keys(FEELINGS).find((key) => FEELINGS[key] === stored) || "";

const HEADING_MAX = 120;

// In a full date Russian months take another form than on their own.
const RU_MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

/**
 * A story is stored as one text. When its first line is short and more text
 * follows, that line is the heading (without the emoji it may start with).
 */
export function splitStory(post) {
  const text = String(post?.content || "").trim();
  const line = text.split("\n", 1)[0].trim();
  const rest = text.slice(line.length).trim();
  const heading = line.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "");
  if (rest && heading && line.length <= HEADING_MAX) return { heading, body: rest };
  return { heading: "", body: text || String(post?.poll?.question ? "" : post?.title || "") };
}

/**
 * The language a story is written in, judged by its letters. English and Turkish
 * share the Latin ones, so Turkish is recognised by those only it has.
 */
export function storyLanguage(post) {
  const text = [post?.content || post?.title, post?.poll?.question].filter(Boolean).join(" ");
  const count = (letters) => (text.match(letters) || []).length;
  const [script, most] = [
    ["ka", count(/\p{Script=Georgian}/gu)],
    ["ru", count(/\p{Script=Cyrillic}/gu)],
    ["ar", count(/\p{Script=Arabic}/gu)],
    ["en", count(/\p{Script=Latin}/gu)],
  ].sort((a, b) => b[1] - a[1])[0];
  if (!most) return "";
  return script === "en" && /[ğışĞİŞ]/.test(text) ? "tr" : script;
}

/**
 * "15.9.2026", as posts carry it, written out in the page's language. Uses the
 * site's own month names: some browsers have no Georgian ones, and the text
 * would then differ from the server's.
 */
export function storyDate(timeTag, lang) {
  const parts = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(String(timeTag || "").trim());
  const month = parts && (lang === "ru" ? RU_MONTHS : MONTH_NAMES[lang] || MONTH_NAMES.en)[Number(parts[2]) - 1];
  if (!month) return timeTag || "";
  return `${Number(parts[1])} ${month}${lang === "ka" ? "," : ""} ${parts[3]}`;
}
