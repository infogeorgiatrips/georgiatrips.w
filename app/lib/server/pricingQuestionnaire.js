// The transfer pricing questionnaire, filled in on the site: /pricing-form/<token>.
//
// The questions are app/lib/pricingQuestionnaire.json (generated from the same
// source as the Markdown and the JSON template, so the IDs match). Answers are
// kept in Neon (inbox_config "pricing_questionnaire"), never in public
// Firestore: they hold the company's costs and margins.
//
// The page needs no login: whoever has the link can answer. The admin panel
// makes the link, can replace it (the old one stops working) or switch it
// off, and shows how much is left. Everything a visitor sends is checked
// against the question it answers.
//
// Two questionnaires work this way, each with its own link and answers:
// "main" (the one above) and "seasonal" (seasonalQuestionnaire.js: every
// route × season × vehicle). makeForm() builds the functions for one.

import { randomBytes, timingSafeEqual } from "node:crypto";
import MAIN_QUESTIONNAIRE from "../pricingQuestionnaire.json";
import { SEASONAL_QUESTIONNAIRE, SEASONAL_QUESTIONNAIRE_KEY } from "../seasonalQuestionnaire";
import { getConfig, setConfig, setConfigEntry } from "./inboxStore";

export const STATUSES = ["unanswered", "answered", "unknown", "not_applicable", "same_as_general"];
// Counted as finished: answered, or marked as not relevant.
const DONE = new Set(["answered", "not_applicable", "same_as_general"]);
const MAX_TEXT = 4000;
const MAX_NOTE = 1000;
const MAX_CELL = 500;
const MAX_ROWS = 80;


export class FormError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const str = (v, max) => String(v ?? "").trim().slice(0, max);

function cleanValue(q, value) {
  if (value == null || value === "") return null;
  switch (q.type) {
    case "select":
      return q.options.includes(value) ? value : null;
    case "multi":
      return Array.isArray(value) ? [...new Set(value.filter((v) => q.options.includes(v)))] : null;
    case "bool":
      return value === "yes" || value === "no" ? value : null;
    case "table": {
      if (!Array.isArray(value)) return null;
      // Printed rows (the seasons): exactly those rows, their printed cells as printed.
      const rows = q.fixedRows ? q.rows.map((r, i) => ({ ...value[i], ...r })) : value.slice(0, MAX_ROWS);
      return rows.map((row) => Object.fromEntries(q.columns.map((c) => [c, str(row?.[c], MAX_CELL)])));
    }
    default:
      return str(value, MAX_TEXT) || null;
  }
}

// A table counts as answered once a cell the visitor fills (not one we
// printed, like the route names) has something in it.
function hasValue(q, value) {
  if (value == null) return false;
  if (Array.isArray(value) && q.type === "table") {
    const fixed = new Set(Object.keys(q.rows?.[0] || {}));
    return value.some((row) => q.columns.some((c) => !fixed.has(c) && c !== "#" && String(row[c] || "").trim()));
  }
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim() !== "";
}

function makeForm(KEY, questionnaire) {
  const QUESTIONS = new Map(
    questionnaire.sections.flatMap((s) => s.groups.flatMap((g) => g.questions.map((q) => [q.id, { ...q, section: s.id }])))
  );

  async function getState() {
    const saved = (await getConfig(KEY)) || {};
    return { token: typeof saved.token === "string" ? saved.token : "", answers: saved.answers || {}, updatedAt: saved.updatedAt || null };
  }

  async function tokenIsValid(token) {
    const given = String(token || "");
    if (given.length < 20) return false;
    const { token: saved } = await getState();
    if (!saved) return false;
    const a = Buffer.from(given);
    const b = Buffer.from(saved);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  // A new link; the previous one stops working.
  async function newToken() {
    const token = randomBytes(24).toString("base64url");
    await setConfig(KEY, { token });
    return token;
  }

  async function disableLink() {
    await setConfig(KEY, { token: "" });
  }

  async function saveAnswer({ id, value, status, note }) {
    const q = QUESTIONS.get(String(id || ""));
    if (!q) throw new FormError("unknown_question");
    const cleaned = cleanValue(q, value);
    let st = STATUSES.includes(status) ? status : "unanswered";
    // A value without a status of its own is an answer; an emptied answer is not.
    if (hasValue(q, cleaned) && (st === "unanswered" || st === "answered")) st = "answered";
    if (!hasValue(q, cleaned) && st === "answered") st = "unanswered";
    if (st === "same_as_general" && !/^(SED|MIN|SUV|SPR)/.test(q.id)) st = "unanswered";
    const entry = { value: cleaned, status: st, note: str(note, MAX_NOTE), at: Date.now() };
    await setConfigEntry(KEY, "answers", q.id, entry);
    await setConfig(KEY, { updatedAt: entry.at });
    return entry;
  }

  function progress(answers = {}) {
    const sections = questionnaire.sections.map((s) => {
      const qs = s.groups.flatMap((g) => g.questions);
      const done = qs.filter((q) => DONE.has(answers[q.id]?.status)).length;
      return { id: s.id, title: s.title, total: qs.length, done };
    });
    const all = [...QUESTIONS.values()];
    const required = all.filter((q) => q.required);
    const requiredDone = required.filter((q) => DONE.has(answers[q.id]?.status)).length;
    const done = all.filter((q) => DONE.has(answers[q.id]?.status)).length;
    const unknown = all.filter((q) => answers[q.id]?.status === "unknown").length;
    const percent = required.length ? Math.floor((requiredDone / required.length) * 100) : 0;
    return { total: all.length, done, required: required.length, requiredDone, unknown, percent, remaining: 100 - percent, sections };
  }

  // The answers in the shape of the exported answers file.
  function exportAnswers(state) {
    const answers = {};
    for (const q of QUESTIONS.values()) {
      const a = state.answers[q.id] || {};
      answers[q.id] = {
        section: q.section,
        question: q.text,
        type: q.type,
        required: q.required,
        status: a.status || "unanswered",
        value: a.value ?? null,
        note: a.note || "",
      };
    }
    return {
      meta: { questionnaireVersion: questionnaire.version, exportedAt: new Date().toISOString(), updatedAt: state.updatedAt, currency: "GEL" },
      answers,
    };
  }

  return { key: KEY, questionnaire, QUESTIONS, getState, tokenIsValid, newToken, disableLink, saveAnswer, progress, exportAnswers };
}

export const FORMS = {
  main: makeForm("pricing_questionnaire", MAIN_QUESTIONNAIRE),
  seasonal: makeForm(SEASONAL_QUESTIONNAIRE_KEY, SEASONAL_QUESTIONNAIRE),
};

/** The questionnaire a link belongs to, or null. */
export async function formForToken(token) {
  for (const form of Object.values(FORMS)) if (await form.tokenIsValid(token)) return form;
  return null;
}

// The main questionnaire, as before.
export const QUESTIONNAIRE = MAIN_QUESTIONNAIRE;
export const { QUESTIONS, getState, tokenIsValid, newToken, disableLink, saveAnswer, progress, exportAnswers } = FORMS.main;
