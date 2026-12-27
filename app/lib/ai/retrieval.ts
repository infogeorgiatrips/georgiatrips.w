// Knowledge Retrieval: which pieces of company data the model sees.
//
// Sending everything (the full brief is ~18 KB, 5-6k tokens) would spend
// a free model's tokens for a minute on one reply. Instead the data is cut into
// chunks (a tour, a place, a transfer route, a knowledge-base entry) and each
// reply gets:
//   - the "always" chunks (key facts, the tour catalog, pinned entries);
//   - the chunks that best match the customer's words, up to a size budget.
//
// Matching works across the site's five languages: every chunk carries its
// names in all of them, and words are compared by their first five letters,
// so "ბათუმიდან" finds "ბათუმი", "Батуми" finds "Батуми", "Batum'dan"
// finds "Batumi". Rare words count more than common ones (IDF), so a place
// name outweighs "tour".
//
// Typos: a customer word whose stem is in no chunk is matched to stems one
// edit away ("kasbe" → "kazbe", "batmi" → "batum"), at a lower weight, so
// "Kasbegi" and "Kutaissi" still find their tours. A few well-known other
// names of the same place ("Stepantsminda" for Kazbegi) are added too.

export interface Chunk {
  id: string;
  kind: "core" | "catalog" | "tour" | "place" | "hotel" | "transfer" | "article" | "knowledge";
  // What the model reads.
  text: string;
  // Extra words to match on (names in other languages, keywords).
  keywords?: string;
  always?: boolean;
  // Added to the match score (e.g. pinned or more important entries).
  boost?: number;
}

export interface RetrievalResult {
  text: string;
  chunks: { id: string; kind: Chunk["kind"]; score: number }[];
}

const STEM = 5;
const MIN_WORD = 3;

export function stems(text: string): Set<string> {
  const out = new Set<string>();
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);
  for (const w of words) {
    if (w.length < MIN_WORD) continue;
    out.add(w.slice(0, STEM));
  }
  return out;
}

export interface Index {
  chunks: Chunk[];
  stems: Set<string>[];
  idf: Map<string, number>;
  vocab: string[];
}

// Other names of the same place, by stem. Kept short: names in the five
// site languages already come from the data itself.
const ALIASES: Record<string, string[]> = {
  kazbe: ["stepa", "gerge"],
  stepa: ["kazbe"],
  gerge: ["kazbe", "stepa"],
  tifli: ["tbili"],
};

// Edit distance (with transposition) of two short stems, capped at 2.
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return Math.min(2, d[a.length][b.length]);
}

const FUZZY_WEIGHT = 0.7;
const ALIAS_WEIGHT = 0.8;

// The query's stems with their weights, typos and aliases resolved.
export function queryWeights(index: Index, queries: { text: string; weight: number }[]): Map<string, number> {
  const weights = new Map<string, number>();
  const add = (s: string, w: number) => weights.set(s, Math.max(weights.get(s) || 0, w));
  for (const q of queries) {
    for (const s of stems(q.text)) {
      for (const alias of ALIASES[s] || []) add(alias, q.weight * ALIAS_WEIGHT);
      if (index.idf.has(s)) {
        add(s, q.weight);
        continue;
      }
      // Only stems of 4+ letters: shorter ones match far too much.
      if (s.length < 4 || /^\d+$/.test(s)) continue;
      for (const v of index.vocab) if (v[0] === s[0] || v[1] === s[1]) if (editDistance(s, v) === 1) add(v, q.weight * FUZZY_WEIGHT);
    }
  }
  return weights;
}

export function buildIndex(chunks: Chunk[]): Index {
  const chunkStems = chunks.map((c) => stems(`${c.text} ${c.keywords || ""}`));
  const df = new Map<string, number>();
  for (const set of chunkStems) for (const s of set) df.set(s, (df.get(s) || 0) + 1);
  const n = chunks.length || 1;
  const idf = new Map<string, number>();
  for (const [s, count] of df) idf.set(s, Math.log(1 + n / count));
  return { chunks, stems: chunkStems, idf, vocab: [...idf.keys()] };
}

// `queries`: the latest customer message first, then earlier ones (for
// follow-ups like "and how much is it?"), each with its weight.
export function retrieve(
  index: Index,
  queries: { text: string; weight: number }[],
  // `matchChars`: a budget for the matches alone, on top of the always chunks.
  { budgetChars = 7000, maxChunks = 14, matchChars }: { budgetChars?: number; maxChunks?: number; matchChars?: number } = {}
): RetrievalResult {
  const weights = queryWeights(index, queries);

  const scored = index.chunks.map((chunk, i) => {
    if (chunk.always) return { chunk, score: Infinity };
    let score = 0;
    for (const [s, w] of weights) if (index.stems[i].has(s)) score += w * (index.idf.get(s) || 0);
    if (score > 0) score += chunk.boost || 0;
    return { chunk, score };
  });

  // The always chunks first, in their order; then the best matches.
  const always = scored.filter((s) => s.score === Infinity);
  const matched = scored
    .filter((s) => s.score !== Infinity && s.score > 0)
    .sort((a, b) => b.score - a.score);
  // A weak match next to a strong one is noise: keep matches within reach of the best.
  const best = matched[0]?.score || 0;
  const relevant = matched.filter((s) => s.score >= best * 0.25);

  const picked: typeof scored = [];
  let used = 0;
  for (const s of always) {
    picked.push(s);
    used += s.chunk.text.length + 1;
  }
  const limit = matchChars == null ? budgetChars : used + matchChars;
  for (const s of relevant) {
    if (picked.length >= maxChunks + always.length) break;
    if (used + s.chunk.text.length > limit) continue;
    picked.push(s);
    used += s.chunk.text.length + 1;
  }

  return {
    text: picked.map((s) => s.chunk.text).join("\n"),
    chunks: picked.map((s) => ({ id: s.chunk.id, kind: s.chunk.kind, score: s.score === Infinity ? -1 : Math.round(s.score * 100) / 100 })),
  };
}
