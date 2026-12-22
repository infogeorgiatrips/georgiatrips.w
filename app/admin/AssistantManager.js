"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import AiChannelSettings from "./AiChannelSettings";
import AiExamples from "./AiExamples";

// Admin "AI ასისტენტი": the knowledge base the assistant answers from
// (app/lib/ai/knowledgeStore.ts) and a test chat that shows which model
// answered, why, and which data it was given (app/api/assistant/chat).

const LANGS = [
  ["ka", "ქართ."],
  ["en", "Eng"],
  ["ru", "Рус"],
  ["tr", "Türk"],
  ["ar", "عرب"],
];
const STATUS_LABELS = { draft: "მონახაზი", published: "გამოქვეყნებული", archived: "არქივი" };
const CATEGORY_LABELS = {
  faq: "ხშირი კითხვა",
  policy: "წესი / პირობა",
  service: "მომსახურება",
  tour: "ტური",
  transfer: "ტრანსფერი",
  hotel: "სასტუმრო",
  place: "ადგილი",
  general: "ზოგადი",
};
const ERRORS = {
  title_required: "სათაური საჭიროა (ქართულად ან ინგლისურად).",
  content_required: "ტექსტი საჭიროა ერთ ენაზე მაინც.",
  not_found: "ჩანაწერი ვერ მოიძებნა.",
};
const empty = () => ({ ka: "", en: "", ru: "", tr: "", ar: "" });
const blankEntry = () => ({ id: null, title: empty(), content: empty(), category: "faq", keywords: "", pinned: false, status: "draft" });
const when = (ms) =>
  ms ? new Date(ms).toLocaleString("ka-GE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const errorText = (code) => (code?.startsWith("max_pinned_") ? `მუდმივად ჩართული შეიძლება იყოს მაქსიმუმ ${code.slice(11)} ჩანაწერი.` : ERRORS[code] || code);

async function call(url, body) {
  const res = await adminFetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorText(json.error) || `HTTP ${res.status}`);
  return json;
}

function KnowledgeBase() {
  const [entries, setEntries] = useState(null);
  const [filter, setFilter] = useState("published");
  const [editing, setEditing] = useState(null);
  const [lang, setLang] = useState("ka");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setEntries((await call("/api/admin/knowledge")).entries);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      const { entry } = await call("/api/admin/knowledge", { action: "save", entry: editing });
      setEditing(null);
      setFilter(entry.status);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (id, status, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await call("/api/admin/knowledge", { action: "status", id, status });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const counts = (entries || []).reduce((acc, e) => ({ ...acc, [e.status]: (acc[e.status] || 0) + 1 }), {});
  const shown = (entries || []).filter((e) => e.status === filter);

  if (editing) {
    const set = (field, value) => setEditing((e) => ({ ...e, [field]: value }));
    const setLocal = (field, value) => setEditing((e) => ({ ...e, [field]: { ...e[field], [lang]: value } }));
    return (
      <section className="pqm-card aim-editor">
        <h3>{editing.id ? "ჩანაწერის რედაქტირება" : "ახალი ჩანაწერი"}</h3>
        {error && <p className="pqm-error">{error}</p>}
        <div className="aim-row">
          <label>
            კატეგორია
            <select value={editing.category} onChange={(e) => set("category", e.target.value)}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label className="aim-check">
            <input type="checkbox" checked={editing.pinned} onChange={(e) => set("pinned", e.target.checked)} />
            ყოველთვის მიეწოდოს AI-ს (ნებისმიერ კითხვაზე)
          </label>
        </div>
        <div className="aim-langs">
          {LANGS.map(([code, label]) => (
            <button type="button" key={code} className={code === lang ? "is-active" : ""} onClick={() => setLang(code)}>
              {label}
              {(editing.title[code] || editing.content[code]) && " ●"}
            </button>
          ))}
        </div>
        <label>
          სათაური
          <input dir={lang === "ar" ? "rtl" : "ltr"} value={editing.title[lang]} maxLength={200} onChange={(e) => setLocal("title", e.target.value)} />
        </label>
        <label>
          ტექსტი
          <textarea dir={lang === "ar" ? "rtl" : "ltr"} rows={8} maxLength={4000} value={editing.content[lang]} onChange={(e) => setLocal("content", e.target.value)} />
        </label>
        <label>
          საკვანძო სიტყვები (ნებისმიერ ენაზე, მძიმით)
          <input value={editing.keywords} maxLength={400} onChange={(e) => set("keywords", e.target.value)} placeholder="მაგ. გადახდა, payment, оплата, ödeme" />
        </label>
        <p className="pqm-muted">
          საკმარისია ერთ ენაზე დაწერა: AI მომხმარებელს მის ენაზე უპასუხებს. ტურებს, ადგილებს, სასტუმროებსა და ტრანსფერის ფასებს AI თავად კითხულობს — აქ მათი
          გამეორება საჭირო არ არის. ფასი მხოლოდ მაშინ დაწერეთ, თუ ის ოფიციალურია.
        </p>
        <div className="pqm-actions">
          <button type="button" className="admin-btn-primary" disabled={busy} onClick={save}>შენახვა</button>
          <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setEditing(null)}>გაუქმება</button>
        </div>
        {editing.id && editing.status === "published" && <p className="pqm-muted">ეს ჩანაწერი გამოქვეყნებულია: შენახვისთანავე AI ახალ ტექსტს გამოიყენებს.</p>}
      </section>
    );
  }

  return (
    <section className="pqm-card">
      <h3>ცოდნის ბაზა</h3>
      <p className="pqm-muted">
        დამატებითი ინფორმაცია AI-სთვის: ხშირი კითხვები, წესები, მომსახურებები. AI იყენებს მხოლოდ <strong>გამოქვეყნებულ</strong> ჩანაწერებს.
      </p>
      {error && <p className="pqm-error">{error}</p>}
      <div className="aim-tabs">
        {Object.entries(STATUS_LABELS).map(([k, v]) => (
          <button type="button" key={k} className={k === filter ? "is-active" : ""} onClick={() => setFilter(k)}>
            {v} ({counts[k] || 0})
          </button>
        ))}
        <button type="button" className="admin-btn-primary aim-new" onClick={() => { setLang("ka"); setEditing(blankEntry()); }}>+ ახალი ჩანაწერი</button>
      </div>
      {!entries ? (
        <p>იტვირთება…</p>
      ) : shown.length === 0 ? (
        <p className="pqm-muted">აქ ჩანაწერი არ არის.</p>
      ) : (
        <ul className="aim-list">
          {shown.map((e) => (
            <li key={e.id}>
              <div className="aim-item-head">
                <strong>{e.title.ka || e.title.en}</strong>
                <span className="aim-tag">{CATEGORY_LABELS[e.category]}</span>
                {e.pinned && <span className="aim-tag is-pinned">ყოველთვის</span>}
                {e.status === "published" && isStale(e) && (
                  <span className="aim-tag" title="ბოლოს 180 დღეზე მეტი ხნის წინ განახლდა: შეამოწმეთ, ისევ სწორია თუ არა">შესამოწმებელი</span>
                )}
              </div>
              <p className="aim-item-text">{(e.content.ka || e.content.en || Object.values(e.content).find(Boolean) || "").slice(0, 220)}</p>
              <p className="pqm-muted">
                v{e.version} · {when(e.updatedAt)} · {e.updatedBy}
              </p>
              <div className="pqm-actions">
                <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => { setLang(e.title.ka || e.content.ka ? "ka" : "en"); setEditing(e); }}>რედაქტირება</button>
                {e.status !== "published" && (
                  <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setStatus(e.id, "published", "გამოქვეყნდეს? AI მაშინვე დაიწყებს ამ ინფორმაციის გამოყენებას.")}>გამოქვეყნება</button>
                )}
                {e.status === "published" && (
                  <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setStatus(e.id, "draft")}>მონახაზში დაბრუნება</button>
                )}
                {e.status !== "archived" && (
                  <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setStatus(e.id, "archived", "გადავიდეს არქივში? AI მას აღარ გამოიყენებს.")}>არქივში</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// A published entry not touched for half a year may no longer be true.
const STALE_MS = 180 * 24 * 60 * 60 * 1000;
const isStale = (e) => Boolean(e.updatedAt) && Date.now() - e.updatedAt > STALE_MS;

function newSessionId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function TestChat() {
  const [sessionId, setSessionId] = useState(newSessionId);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const send = async (e) => {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setText("");
    setMessages((m) => [...m, { role: "user", text: message }]);
    setBusy(true);
    try {
      const out = await call("/api/assistant/chat", { sessionId, message, locale: "ka" });
      setMessages((m) => [...m, { role: "assistant", text: out.reply, out }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "error", text: err.message }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pqm-card">
      <h3>სატესტო ჩატი</h3>
      <p className="pqm-muted">
        ასე უპასუხებს AI საიტის სტუმარს. ქვემოთ ჩანს, რომელმა მოდელმა უპასუხა, რატომ და რა მონაცემები მიეწოდა. ეს საუბრები ანალიტიკაში ცალკე ითვლება
        („admin_test“).
      </p>
      <div className="aim-chat">
        {messages.length === 0 && <p className="pqm-muted">დაწერეთ კითხვა ნებისმიერ ენაზე, მაგ. „რა ღირს ტრანსფერი ბათუმიდან ქუთაისამდე?“</p>}
        {messages.map((m, i) => (
          <div key={i} className={`aim-msg is-${m.role}`}>
            <div className="aim-bubble" dir={m.out?.dir || "auto"}>{m.text}</div>
            {m.out && (
              <div className="aim-meta">
                {m.out.meta.provider ? `${m.out.meta.provider} · ${m.out.meta.model}` : m.out.meta.source === "quick" ? "მზა პასუხი (AI-ის გარეშე)" : m.out.meta.source === "cache" ? "ქეშიდან (AI-ის გარეშე)" : "პასუხი ვერ მოვიდა"}
                {` · ${m.out.meta.complexity} (${m.out.meta.routeReason})`}
                {m.out.meta.fellBack && " · fallback"}
                {` · ${(m.out.meta.latencyMs / 1000).toFixed(1)} წმ · ${m.out.meta.inputTokens}+${m.out.meta.outputTokens} ტოკ.`}
                {` · ${m.out.intent}${m.out.needsOperator ? " · ოპერატორი საჭიროა" : ""}`}
                {` · ენა: ${m.out.language}${m.out.meta.detectedLanguage ? ` (კოდით: ${m.out.meta.detectedLanguage})` : ""}${m.out.meta.languageRetry ? " · ენის გამო მეორედ ჰკითხა" : ""}`}
                {m.out.booking && <div>ჯავშნის დეტალები{m.out.booking.complete ? " (სრული)" : ""}: {m.out.booking.summary}</div>}
                {m.out.meta.issues.length > 0 && <strong> · validator-მა შეცვალა: {m.out.meta.issues.join(", ")}</strong>}
                {m.out.meta.attempts.some((a) => !a.ok) && (
                  <div>შეცდომები: {m.out.meta.attempts.filter((a) => !a.ok).map((a) => `${a.provider}/${a.model} ${a.kind}`).join(", ")}</div>
                )}
                <details>
                  <summary>მონაცემები ({m.out.meta.knowledge.length})</summary>
                  {m.out.meta.knowledge.map((k) => `${k.id}${k.score >= 0 ? ` (${k.score})` : ""}`).join(", ")}
                </details>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="aim-msg is-assistant"><div className="aim-bubble">…</div></div>}
        <div ref={endRef} />
      </div>
      <form className="aim-input" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="კითხვა…" dir="auto" />
        <button type="submit" className="admin-btn-primary" disabled={busy || !text.trim()}>გაგზავნა</button>
        <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => { setMessages([]); setSessionId(newSessionId()); }}>ახალი საუბარი</button>
      </form>
    </section>
  );
}

export default function AssistantManager() {
  return (
    <div className="pqm aim">
      <AiChannelSettings />
      <TestChat />
      <AiExamples />
      <KnowledgeBase />
    </div>
  );
}
