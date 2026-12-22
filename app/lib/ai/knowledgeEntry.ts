// A knowledge-base entry the admin writes for the assistant: a FAQ, a rule,
// a service description, a note about a tour or route. Tours, places,
// hotels and transfer prices are NOT copied here: the assistant reads them
// from their own Firestore collections, so they never get out of date.
//
// Status: draft (being written) → published (the assistant uses it) →
// archived (kept, unused). Only published entries reach the assistant.

export const LANGS = ["ka", "en", "ru", "tr", "ar"] as const;
export type Lang = (typeof LANGS)[number];
export type Localized = Record<Lang, string>;

export const STATUSES = ["draft", "published", "archived"] as const;
export type KnowledgeStatus = (typeof STATUSES)[number];

export const CATEGORIES = ["faq", "policy", "service", "tour", "transfer", "hotel", "place", "general"] as const;
export type KnowledgeCategory = (typeof CATEGORIES)[number];

export interface KnowledgeEntry {
  id: string;
  title: Localized;
  content: Localized;
  category: KnowledgeCategory;
  // Extra words customers may use (any language), comma separated.
  keywords: string;
  // Always given to the assistant, whatever the question (keep these few).
  pinned: boolean;
  status: KnowledgeStatus;
  version: number;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
  publishedAt: number | null;
}

export const MAX_TITLE = 200;
export const MAX_CONTENT = 4000;
export const MAX_KEYWORDS = 400;
export const MAX_PINNED = 8;

export class EntryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export function localized(value: unknown, max: number): Localized {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(LANGS.map((l) => [l, str(v[l], max)])) as Localized;
}

// The admin's form → the fields we store. Throws EntryError on bad input.
export function cleanEntryInput(input: Record<string, unknown>) {
  const title = localized(input.title, MAX_TITLE);
  const content = localized(input.content, MAX_CONTENT);
  if (!title.ka && !title.en) throw new EntryError("title_required");
  if (!LANGS.some((l) => content[l])) throw new EntryError("content_required");
  const category = (CATEGORIES as readonly string[]).includes(String(input.category)) ? (input.category as KnowledgeCategory) : "general";
  return {
    title,
    content,
    category,
    keywords: str(input.keywords, MAX_KEYWORDS),
    pinned: input.pinned === true,
  };
}

export function isStatus(v: unknown): v is KnowledgeStatus {
  return (STATUSES as readonly string[]).includes(String(v));
}

// A stored document (any older shape) → a full entry.
export function normalizeEntry(id: string, data: Record<string, unknown>): KnowledgeEntry {
  const num = (v: unknown) => (typeof v === "number" ? v : typeof (v as any)?.toMillis === "function" ? (v as any).toMillis() : 0);
  return {
    id,
    title: localized(data.title, MAX_TITLE),
    content: localized(data.content, MAX_CONTENT),
    category: (CATEGORIES as readonly string[]).includes(String(data.category)) ? (data.category as KnowledgeCategory) : "general",
    keywords: str(data.keywords, MAX_KEYWORDS),
    pinned: data.pinned === true,
    status: isStatus(data.status) ? data.status : "draft",
    version: Number(data.version) || 1,
    createdAt: num(data.createdAt),
    updatedAt: num(data.updatedAt),
    updatedBy: str(data.updatedBy, 200),
    publishedAt: num(data.publishedAt) || null,
  };
}

// The entry as the assistant reads it: English (or Georgian) text first, the
// other languages' titles as match words. The model answers in the
// customer's language whatever language the entry is written in.
export function entryText(e: KnowledgeEntry): { text: string; keywords: string } {
  const title = e.title.en || e.title.ka || LANGS.map((l) => e.title[l]).find(Boolean) || "";
  const content = e.content.en || e.content.ka || LANGS.map((l) => e.content[l]).find(Boolean) || "";
  const others = LANGS.flatMap((l) => [e.title[l], e.content[l] !== content ? e.content[l] : ""]).filter(Boolean);
  // The date lets the model prefer the newer of two notes that disagree.
  const at = e.updatedAt || e.publishedAt;
  const date = at ? ` (updated ${new Date(at).toISOString().slice(0, 10)})` : "";
  return {
    text: `- [${e.category}] ${title}${date}: ${content.replace(/\s*\n+\s*/g, " ")}`,
    keywords: [e.keywords, ...others].join(" "),
  };
}
