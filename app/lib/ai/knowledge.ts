import "server-only";
import { getCachedHotels, getCachedPlaces, getCachedTours, loadTransferPrices } from "../server/cachedData";
import { toTourViews } from "../tourView";
import { placePath, tourPath } from "../slugs";
import { SITE_URL } from "../siteConfig";
import { EMAIL, PHONE_DISPLAY, WA_LINK } from "../shared";
import { COMPANY_PROFILE } from "../companyProfile";
import { getPrivateVehiclePrices as getPrices, VEHICLE_KEYS, VEHICLES as VEHICLE_SPECS } from "../vehicles";
import { listedRoutes, locationName, routePagePath } from "../transfers/routePages";
import { routeFaresText, transferRulesText } from "../transfers/priceList";
import { ownerRulesText, pricesForSeason, seasonalFaresText, seasonOf, seasonRulesText, transferPricesVersion } from "../transfers/seasonalPrices";
import { tripPricesText } from "../transfers/tripEstimate";
import { articleCards, articlePath } from "../blog";
import { entryText, LANGS, type KnowledgeEntry } from "./knowledgeEntry.ts";
import { getPublishedEntries } from "./knowledgeStore.ts";
import { buildIndex, retrieve, type Chunk, type Index, type RetrievalResult } from "./retrieval.ts";
import type { ChatTurn } from "./types.ts";

// Knowledge Service: the company's data as retrieval chunks.
//
// Sources, all already cached for the site (no extra Firestore reads per chat):
// tours, places, hotels, blog guides and the admin knowledge base (published
// entries only). Transfer prices come from the owner's price list
// (transfers/priceList.js), never from the per-km calculator formula.

// The JS modules' objects, typed loosely for indexing by vehicle key.
const VEHICLES = VEHICLE_SPECS as Record<string, { capacityPax: number }>;
const getPrivateVehiclePrices = (raw: unknown) => getPrices(raw) as Record<string, number | null>;

const en = (path: string) => `${SITE_URL}/en${path}`;
const VEHICLE_LABELS: Record<string, string> = { sedan: "sedan", jeep: "4x4 jeep", minivan: "minivan", sprinter: "Sprinter minibus" };

// A Firestore field may be a string or { ka, en, ru, tr, ar }.
function pick(v: unknown, lang = "en"): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return String(o[lang] || o.en || o.ka || Object.values(o).find((x) => typeof x === "string" && x) || "");
  }
  return "";
}
function allTexts(v: unknown): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") return Object.values(v as Record<string, unknown>).filter((x) => typeof x === "string").join(" ");
  return "";
}
const short = (text: string, max: number) => {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, "")}…` : t;
};

// Facts from the site's own settings. Who the company is and what it offers
// comes from company.ts, which the prompt always includes.
function coreChunk(): Chunk {
  const founded = COMPANY_PROFILE.foundedYear ? `- Operating since ${COMPANY_PROFILE.foundedYear}.` : "";
  return {
    id: "core",
    kind: "core",
    always: true,
    text: [
      "## Key facts from the website",
      founded,
      "- Day tours (group and private) start from Batumi across Adjara and West Georgia; multi-day trips around Georgia.",
      "- Tour pickup from hotels and addresses in Batumi, Gonio, Kvariati, Makhinjauri and Kobuleti; a private tour can start from any other city, address, airport or station on request.",
      "- Tours (group and private) must be booked at least 8 hours before they start.",
      `- Vehicles, all with a professional driver: ${VEHICLE_KEYS.map((k: string) => `${VEHICLE_LABELS[k] || k} (up to ${VEHICLES[k].capacityPax} passengers)`).join(", ")}.`,
      "- Transfers: fixed price per vehicle from the owner's price list, same both ways, same day and night. A route not listed: its price is worked out below when both places are named; if it is not there, a manager sends it.",
      `- Contact: WhatsApp / phone ${PHONE_DISPLAY} (${WA_LINK}), email ${EMAIL}.`,
    ].filter(Boolean).join("\n"),
  };
}

function tourChunks(rawTours: any[], places: any[]): Chunk[] {
  const rawById = new Map(rawTours.map((t) => [t.id, t]));
  const views: any[] = toTourViews(rawTours, "en", places).filter(Boolean);
  // Titles and stops in every language, for matching.
  const names = new Map<string, string[]>();
  for (const lang of LANGS) {
    if (lang === "en") continue;
    for (const v of toTourViews(rawTours, lang, places).filter(Boolean) as any[]) {
      names.set(v.id, [...(names.get(v.id) || []), v.title, ...(v.stops || [])]);
    }
  }
  const catalog: Chunk = {
    id: "catalog",
    kind: "catalog",
    always: true,
    text: [`## Tours (${views.length}); details of matching ones below`, ...views.map((v: any) => `- ${v.title}${v.isMultiDay ? " (multi-day)" : ""}`)].join("\n"),
  };
  const details = views.map((v: any): Chunk => {
    const raw = rawById.get(v.id);
    const parts: string[] = [];
    if (v.duration) parts.push(v.duration);
    if (v.groupPrice) parts.push(`group ₾${v.groupPrice} per person`);
    const vehiclePrices = getPrivateVehiclePrices(raw);
    const priced = VEHICLE_KEYS.filter((k: string) => vehiclePrices[k] != null);
    if (priced.length) parts.push(`private, price per vehicle: ${priced.map((k: string) => `${VEHICLE_LABELS[k] || k} ₾${vehiclePrices[k]}`).join(", ")}`);
    else if (v.privatePrice) parts.push(`private ₾${v.privatePrice} per group`);
    if (v.nextDeparture?.date) parts.push(`next group date ${v.nextDeparture.date}`);
    const stops = (v.stops || []).slice(0, 8).join(", ");
    return {
      id: `tour:${v.id}`,
      kind: "tour",
      text: `- Tour "${v.title}" (${en(tourPath(v))}): ${parts.join("; ")}${stops ? `. Stops: ${stops}` : ""}${v.desc ? `. ${short(v.desc, 220)}` : ""}`,
      keywords: [...(names.get(v.id) || []), ...(v.regions || [])].join(" "),
    };
  });
  return [catalog, ...details];
}

function placeChunks(places: any[]): Chunk[] {
  return places.filter(Boolean).map((p): Chunk => ({
    id: `place:${p.id}`,
    kind: "place",
    text: `- Place "${pick(p.title)}"${p.region ? ` (${pick(p.region)})` : ""} (${en(placePath(p))}): ${short(pick(p.desc), 200)}`,
    keywords: `${allTexts(p.title)} ${allTexts(p.region)}`,
  }));
}

function hotelChunks(hotels: any[]): Chunk[] {
  return hotels.filter(Boolean).map((h): Chunk => {
    const price = h.priceFrom ? `; ${h.priceLabel ? pick(h.priceLabel) : "price from"} ${h.priceFrom}` : "";
    return {
      id: `hotel:${h.id}`,
      kind: "hotel",
      text: `- Hotel "${pick(h.name)}"${h.city ? ` in ${pick(h.city)}` : ""}${h.rating ? `, rating ${h.rating}` : ""}${price}${h.bookingUrl ? `, booking: ${h.bookingUrl}` : ""}. ${short(pick(h.desc), 160)}`,
      keywords: `${allTexts(h.name)} ${allTexts(h.city)} hotel სასტუმრო отель otel فندق`,
    };
  });
}

// The owner's price list: one chunk per route, plus the rules (always shown,
// so waiting, luggage and cancellation answers have a source).
function transferChunks(): Chunk[] {
  const city = pricesForSeason(seasonOf()).city;
  const rules: Chunk = { id: "transfer:rules", kind: "transfer", always: true, text: [transferRulesText(city), seasonRulesText(), ownerRulesText()].filter(Boolean).join("\n") };
  const routes = listedRoutes().map((route: any): Chunk => {
    const names = LANGS.flatMap((l) => [locationName(route.from, l), locationName(route.to, l)]).join(" ");
    const link = route.page ? ` (${en(routePagePath(route.page))})` : "";
    return {
      id: `transfer:${route.slug || `${route.from}-${route.to}`}`,
      kind: "transfer",
      text: `- Transfer ${locationName(route.from, "en")} ↔ ${locationName(route.to, "en")}${link}, price per vehicle, one way: ${seasonalFaresText(route.seasons, (f: any) => routeFaresText(f))}${route.note ? `. ${route.note}` : ""}`,
      keywords: `${names} transfer ტრანსფერ трансфер transfer نقل`,
    };
  });
  return [rules, ...routes];
}

function articleChunks(): Chunk[] {
  return articleCards("en").map((card: any): Chunk => ({
    id: `article:${card.slug}`,
    kind: "article",
    text: `- Guide "${card.title}" (${en(articlePath(card.slug))}): ${short(card.excerpt, 200)}`,
    keywords: LANGS.map((l) => articleCards(l).find((c: any) => c.slug === card.slug)?.title || "").join(" "),
  }));
}

function knowledgeChunks(entries: KnowledgeEntry[]): Chunk[] {
  return entries.map((e): Chunk => {
    const { text, keywords } = entryText(e);
    // Written by the owner for the assistant: a match there beats a match in
    // a place description.
    return { id: `kb:${e.id}`, kind: "knowledge", text, keywords, always: e.pinned, boost: 1 };
  });
}

// Built once per server instance and data version; rebuilding is cheap but
// there is no need to do it per message.
let cached: { key: string; index: Index; at: number } | null = null;
const INDEX_TTL_MS = 10 * 60 * 1000;

export async function getKnowledgeIndex(): Promise<Index> {
  const [, rawTours, places, hotels, entries] = await Promise.all([
    // The admin's seasonal transfer prices, for the transfer chunks below.
    loadTransferPrices().catch(() => null),
    getCachedTours().catch(() => []),
    getCachedPlaces().catch(() => []),
    getCachedHotels().catch(() => []),
    getPublishedEntries().catch((err: Error) => {
      console.error("[ai] knowledge base not loaded:", err?.message || err);
      return [] as KnowledgeEntry[];
    }),
  ]);
  const key = [
    (rawTours || []).length,
    (places || []).length,
    (hotels || []).length,
    transferPricesVersion(),
    seasonOf(),
    entries.map((e) => `${e.id}:${e.version}:${e.pinned}`).join(","),
  ].join("|");
  if (cached && cached.key === key && Date.now() - cached.at < INDEX_TTL_MS) return cached.index;

  const chunks: Chunk[] = [
    coreChunk(),
    ...knowledgeChunks(entries),
    ...tourChunks(rawTours || [], places || []),
    ...transferChunks(),
    ...hotelChunks(hotels || []),
    ...placeChunks(places || []),
    ...articleChunks(),
  ];
  const index = buildIndex(chunks);
  cached = { key, index, at: Date.now() };
  return index;
}

function queriesOf(turns: ChatTurn[]) {
  const userTexts = turns.filter((t) => t.role === "user").map((t) => t.text).reverse();
  return { userTexts, queries: userTexts.slice(0, 3).map((text, i) => ({ text, weight: i === 0 ? 1 : i === 1 ? 0.5 : 0.25 })) };
}

// The same for the inbox assistant's short prompt (compact.ts), which asks
// for less and less until it fits: a function of the room for the matches.
export async function compactKnowledge(turns: ChatTurn[]): Promise<(matchChars: number) => string> {
  const index = await getKnowledgeIndex();
  const { userTexts, queries } = queriesOf(turns);
  const trips = tripPricesText(userTexts.slice(0, 3).reverse());
  return (matchChars) => [retrieve(index, queries, { matchChars }).text, trips].filter(Boolean).join("\n\n");
}

// The knowledge for one reply: matched against the customer's latest
// message, and more weakly against the two before it.
export async function knowledgeFor(turns: ChatTurn[]): Promise<RetrievalResult> {
  const index = await getKnowledgeIndex();
  const { userTexts, queries } = queriesOf(turns);
  const result = retrieve(index, queries);
  // A trip between places the customer named: its price from the owner's
  // list, or an estimate drawn from it when the route is not listed.
  const trips = tripPricesText(userTexts.slice(0, 3).reverse());
  if (!trips) return result;
  return { text: `${result.text}\n\n${trips}`, chunks: [...result.chunks, { id: "transfer:trip", kind: "transfer", score: -1 }] };
}

// Published entries as plain text, for the inbox assistant's prompt
// (inboxAi.js), so both assistants share the admin's knowledge base.
export async function publishedKnowledgeText(): Promise<string> {
  const entries = await getPublishedEntries().catch(() => [] as KnowledgeEntry[]);
  return entries.map((e) => entryText(e).text).join("\n");
}
