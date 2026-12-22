"use client";

import React, { useCallback, useEffect, useState } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { adminFetch } from "../lib/apiClient";
import { seasonalAnswersToTable } from "../lib/seasonalQuestionnaire";

// Admin "ფასების კითხვარი": the link to /pricing-form/<token>, how much of
// the questionnaire is filled in, and the answers as JSON
// (app/lib/server/pricingQuestionnaire.js). form="seasonal": the seasonal
// price questionnaire (route × season × vehicle), whose answers can be put
// into the transfer price table (settings/transfer_prices) with one click.

const FORM_INFO = {
  main: { title: "ზოგადი კითხვარი", file: "TRANSFER_PRICING_ANSWERS.json" },
  seasonal: {
    title: "სეზონური ფასების კითხვარი",
    file: "TRANSFER_SEASONAL_PRICES_ANSWERS.json",
    intro: "თითოეულ მარშრუტზე: ფასი ოთხივე სეზონზე (ზამთარი, გაზაფხული, ზაფხული, შემოდგომა) და ოთხივე მანქანაზე (სედანი, მინივენი, ჯიპი, სპრინტერი). მაგ: გაზაფხულზე სედანის ფასი თბილისის აეროპორტი → თბილისი.",
  },
};

const when = (ms) =>
  ms ? new Date(ms).toLocaleString("ka-GE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";

export default function PricingQuestionnaireManager({ form = "main" }) {
  const info = FORM_INFO[form] || FORM_INFO.main;
  const api = `/api/admin/pricing-form?form=${form}`;
  const [applied, setApplied] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(api);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "error");
      setData(json);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [api]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const res = await adminFetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "error");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(data.link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = async () => {
    try {
      const res = await adminFetch(`${api}&export=1`);
      if (!res.ok) throw new Error("ჩამოტვირთვა ვერ მოხერხდა");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = info.file;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  // Seasonal answers → the transfer price table: every filled cell replaces
  // the saved price; empty cells keep it. Then the site is refreshed.
  const applyToPrices = async () => {
    if (!window.confirm("კითხვარში ჩაწერილი ფასები გადავიტანო ტრანსფერის ფასებში? შევსებული უჯრები ჩაანაცვლებს ახლანდელ ფასებს, ცარიელი უჯრები არ შეიცვლება.")) return;
    setBusy(true);
    setApplied("");
    try {
      const res = await adminFetch(`${api}&raw=1`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "error");
      const ref = doc(db, "settings", "transfer_prices");
      const snap = await getDoc(ref);
      const { table, cells } = seasonalAnswersToTable(json.answers, snap.exists() ? snap.data() : null);
      if (!cells) {
        setApplied("კითხვარში ჯერ არცერთი ფასი არ არის ჩაწერილი.");
        return;
      }
      await setDoc(ref, { ...table, updatedAt: serverTimestamp() });
      const rv = await adminFetch("/api/admin/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: "transfers" }),
      }).catch(() => null);
      setApplied(`✓ ${cells} ფასი გადავიდა ტრანსფერის ფასებში${rv?.ok ? " და საიტზე განახლდა" : " (საიტის განახლება ვერ მოხერხდა — შეინახეთ „ტრანსფერის ფასებში“ კიდევ ერთხელ)"}.`);
    } catch (err) {
      setError(err?.code === "permission-denied" ? "ამ ანგარიშს ადმინის უფლება არ აქვს" : err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="pqm">{error ? <p className="pqm-error">{error}</p> : <p>იტვირთება…</p>}</div>;
  const p = data.progress;

  return (
    <div className="pqm">
      {error && <p className="pqm-error">{error}</p>}

      <section className="pqm-card">
        <h3>{info.title} — შევსების პროგრესი</h3>
        {info.intro && <p className="pqm-muted">{info.intro}</p>}
        <div className="pqm-bar"><span style={{ width: `${p.percent}%` }} /></div>
        <p className="pqm-big">
          შევსებულია <strong>{p.percent}%</strong> · დარჩა <strong>{p.remaining}%</strong>
        </p>
        <p className="pqm-muted">
          სავალდებულო: {p.requiredDone} / {p.required} · სულ: {p.done} / {p.total}
          {p.unknown > 0 && <> · „არ ვიცი“: {p.unknown}</>} · ბოლო ცვლილება: {when(data.updatedAt)}
        </p>
        <table className="pqm-table">
          <tbody>
            {p.sections.map((s) => {
              const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
              return (
                <tr key={s.id}>
                  <td>{s.title}</td>
                  <td className="pqm-num">{s.done}/{s.total}</td>
                  <td className="pqm-mini"><div className="pqm-bar is-small"><span style={{ width: `${pct}%` }} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="pqm-actions">
          <button type="button" className="admin-btn-ghost" onClick={download}>⬇ პასუხების ჩამოტვირთვა (JSON)</button>
          {form === "seasonal" && (
            <button type="button" className="admin-btn-primary" disabled={busy} onClick={applyToPrices}>
              ფასების გადატანა „ტრანსფერის ფასებში“
            </button>
          )}
        </div>
        {applied && <p className="pqm-muted">{applied}</p>}
      </section>

      <section className="pqm-card">
        <h3>{info.title} — ბმული</h3>
        <p className="pqm-muted">
          ვისაც ეს ბმული აქვს, შეუძლია უპასუხოს კითხვებს, შესვლის გარეშე. პასუხები ინახება მაშინვე. ბმული მხოლოდ იმას გაუგზავნეთ, ვინც ფასებს ავსებს.
          ახალი ბმულის შექმნისას ძველი აღარ იმუშავებს.
        </p>
        {data.link ? (
          <>
            <div className="pqm-link">
              <input readOnly value={data.link} onFocus={(e) => e.target.select()} />
              <button type="button" className="admin-btn-ghost" onClick={copy}>{copied ? "✓ დაკოპირდა" : "კოპირება"}</button>
              <a className="admin-btn-ghost" href={data.link} target="_blank" rel="noreferrer">გახსნა</a>
            </div>
            <div className="pqm-actions">
              <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => act("new-link", "შეიქმნას ახალი ბმული? ძველი აღარ იმუშავებს.")}>ახალი ბმული</button>
              <button type="button" className="admin-btn-ghost" disabled={busy} onClick={() => act("disable", "გამოირთოს ბმული? პასუხები შენახული დარჩება.")}>ბმულის გამორთვა</button>
            </div>
          </>
        ) : (
          <button type="button" className="admin-btn-primary" disabled={busy} onClick={() => act("new-link")}>ბმულის შექმნა</button>
        )}
      </section>
    </div>
  );
}
