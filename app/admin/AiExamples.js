"use client";

import React, { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/apiClient";

// Model answers (lib/server/aiExamples.js): the assistant copies the tone,
// length and grammar of the approved ones. Each is one situation: what a
// customer writes and how we answer it.

const LANGS = { ka: "ქართ.", en: "Eng", ru: "Рус", tr: "Türk", ar: "عرب" };
const blank = () => ({ id: null, lang: "ka", situation: "", question: "", reply: "", status: "draft" });

async function call(body) {
  const res = await adminFetch("/api/admin/ai-examples", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json.items;
}

export default function AiExamples() {
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await call());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (body, after) => {
    setBusy(true);
    try {
      setItems(await call(body));
      setError("");
      after?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const approved = (items || []).filter((e) => e.status === "approved").length;
  const set = (field, value) => setEditing((e) => ({ ...e, [field]: value }));

  return (
    <section className="pqm-card">
      <h3>✍️ სანიმუშო პასუხები ({approved} დადასტურებული / {(items || []).length})</h3>
      <p className="pqm-muted">
        AI ყოველ პასუხზე უყურებს მსგავს <strong>დადასტურებულ</strong> ნიმუშებს და იმეორებს მათ ტონს, სიგრძეს და გრამატიკას. დეტალებს (თარიღებს, სახელებს)
        არ აკოპირებს. შეამოწმეთ ტექსტი, საჭიროების შემთხვევაში შეასწორეთ და დააჭირეთ „დადასტურებას“. ფასები ნიმუშებში არ ჩაწეროთ: ფასს AI საიტიდან იღებს.
      </p>
      {error && <p className="pqm-error">{error}</p>}

      {editing ? (
        <div className="aim-editor">
          <div className="aim-row">
            <label>
              ენა
              <select value={editing.lang} onChange={(e) => set("lang", e.target.value)}>
                {Object.entries(LANGS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              სიტუაცია (თქვენთვის)
              <input value={editing.situation} maxLength={120} onChange={(e) => set("situation", e.target.value)} placeholder="მაგ. ფასის კითხვა" />
            </label>
          </div>
          <label>
            კლიენტი წერს
            <textarea dir="auto" rows={2} maxLength={600} value={editing.question} onChange={(e) => set("question", e.target.value)} />
          </label>
          <label>
            ჩვენი სწორი პასუხი
            <textarea dir="auto" rows={4} maxLength={1000} value={editing.reply} onChange={(e) => set("reply", e.target.value)} />
          </label>
          <div className="pqm-actions">
            <button type="button" className="admin-btn-primary" disabled={busy} onClick={() => run({ action: "save", entry: { ...editing, status: "approved" } }, () => setEditing(null))}>
              შენახვა და დადასტურება
            </button>
            <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => run({ action: "save", entry: { ...editing, status: "draft" } }, () => setEditing(null))}>
              მონახაზად შენახვა
            </button>
            <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setEditing(null)}>გაუქმება</button>
          </div>
        </div>
      ) : (
        <div className="pqm-actions">
          <button type="button" className="admin-btn-primary" onClick={() => setEditing(blank())}>+ ახალი ნიმუში</button>
        </div>
      )}

      {!items && !error && <p className="pqm-muted">იტვირთება...</p>}
      <ul className="aim-list">
        {(items || []).map((e) => (
          <li key={e.id} className="aim-item">
            <div>
              <strong>{e.status === "approved" ? "✅" : "📝"} {LANGS[e.lang]} · {e.situation || "—"}</strong>
              <div dir="auto">👤 {e.question}</div>
              <div dir="auto">💬 {e.reply}</div>
            </div>
            <div className="pqm-actions">
              {e.status !== "approved" && (
                <button type="button" className="admin-btn-primary" disabled={busy} onClick={() => run({ action: "save", entry: { ...e, status: "approved" } })}>
                  დადასტურება
                </button>
              )}
              <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => setEditing(e)}>შესწორება</button>
              <button
                type="button"
                className="admin-btn-ghost"
                disabled={busy}
                onClick={() => window.confirm("წავშალო ეს ნიმუში?") && run({ action: "delete", id: e.id })}
              >
                წაშლა
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
