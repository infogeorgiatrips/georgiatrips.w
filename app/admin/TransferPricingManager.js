"use client";

import React, { useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { adminFetch } from "../lib/apiClient";
import { ROUTE_PAGES } from "../lib/transfers/routePages";
import { TRANSFER_LOCATIONS, LOCATION_BY_ID } from "../lib/transfers/routeCalculator";
import {
  SEASONS,
  SEASON_KEYS,
  TRANSFER_PRICES_MODEL,
  defaultTransferPrices,
  hasAnyFare,
  normalizeTransferPrices,
  seasonOf,
} from "../lib/transfers/seasonalPrices";

// Seasonal transfer prices: every route, four seasons × four vehicles.
// Saved to settings/transfer_prices; the calculator, the route pages, the
// booking check and both assistants read it (transfers/seasonalPrices.js).

const COLUMNS = [
  { key: "sedan", name: "სედანი" },
  { key: "minivan", name: "მინივენი" },
  { key: "jeep", name: "ჯიპი / SUV" },
  { key: "sprinter", name: "სპრინტერი" },
  { key: "minivan7", name: "მინივენი 7–8", optional: true },
];

const placeName = (id) => LOCATION_BY_ID[id]?.names?.ka || id;
const str = (v) => (v === null || v === undefined ? "" : String(v));
const priceRef = () => doc(db, "settings", "transfer_prices");

// The form keeps every price as a string ("" = no price).
function toForm(table) {
  const t = normalizeTransferPrices(table);
  const seasons = (src) =>
    Object.fromEntries(SEASON_KEYS.map((s) => [s, Object.fromEntries(COLUMNS.map((c) => [c.key, str(src[s][c.key])]))]));
  return {
    city: seasons(t.city),
    routes: Object.fromEntries(Object.entries(t.routes).map(([slug, r]) => [slug, { note: r.note, seasons: seasons(r.seasons) }])),
    custom: t.custom.map((r) => ({ from: r.from, to: r.to, note: r.note, seasons: seasons(r.seasons) })),
    // The pricing rules come from the seasonal questionnaire; kept as they are.
    rules: t.rules,
  };
}

const fromForm = (form) => normalizeTransferPrices({ model: TRANSFER_PRICES_MODEL, ...form });

function summary(seasons) {
  const vals = SEASON_KEYS.map((s) => Number(seasons[s].sedan)).filter((n) => n > 0);
  if (!vals.length) {
    const any = SEASON_KEYS.some((s) => COLUMNS.some((c) => seasons[s][c.key] !== ""));
    return any ? "სედანი: ფასი არ არის" : "ფასი ჯერ არ არის — ითვლება სავარაუდოდ";
  }
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return `სედანი ${min === max ? min : `${min}–${max}`} ₾`;
}

function SeasonGrid({ seasons, onChange, label }) {
  const current = seasonOf();
  const copyToAll = (from) => {
    for (const s of SEASON_KEYS) if (s !== from) for (const c of COLUMNS) onChange(s, c.key, seasons[from][c.key]);
  };
  return (
    <div className="tp-table-scroll">
      <table className="tp-table tp-season-table">
        <thead>
          <tr>
            <th className="tp-band-col">სეზონი</th>
            {COLUMNS.map((c) => (
              <th key={c.key}>
                {c.name}
                <small>{c.optional ? "არასავალდებულო, ₾" : "₾"}</small>
              </th>
            ))}
            <th aria-label="ყველა სეზონზე" />
          </tr>
        </thead>
        <tbody>
          {SEASON_KEYS.map((s) => (
            <tr key={s} className={s === current ? "tp-season-now" : ""}>
              <td className="tp-band-col">
                {SEASONS[s].ka}
                <small className="tp-season-range">
                  {SEASONS[s].range.ka}
                  {s === current ? " · ახლა" : ""}
                </small>
              </td>
              {COLUMNS.map((c) => (
                <td key={c.key}>
                  <input
                    type="number"
                    min="0"
                    step="5"
                    inputMode="numeric"
                    placeholder="—"
                    value={seasons[s][c.key]}
                    onChange={(e) => onChange(s, c.key, e.target.value)}
                    className={`tp-input${seasons[s][c.key] === "" ? " is-empty" : ""}`}
                    aria-label={`${label}, ${SEASONS[s].ka}, ${c.name}`}
                  />
                </td>
              ))}
              <td>
                <button
                  type="button"
                  className="tp-copy"
                  onClick={() => copyToAll(s)}
                  title={`${SEASONS[s].ka}: ფასების გადატანა ყველა სეზონზე`}
                  aria-label={`${SEASONS[s].ka}: ფასების გადატანა ყველა სეზონზე`}
                >
                  ⇅ ყველაზე
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TransferPricingManager() {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [search, setSearch] = useState("");
  const [newFrom, setNewFrom] = useState("");
  const [newTo, setNewTo] = useState("");

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 6000);
  };

  useEffect(() => {
    getDoc(priceRef())
      .then((snap) => {
        const f = toForm(snap.exists() ? snap.data() : null);
        setForm(f);
        setSaved(JSON.stringify(f));
        if (!snap.exists()) showMsg("success", "ფასები ჯერ არ შეგინახავთ: ნაჩვენებია ახლანდელი ფასების სია, ყველა სეზონზე ერთნაირად.");
      })
      .catch((err) => {
        console.error("Transfer prices load failed:", err);
        const f = toForm(null);
        setForm(f);
        setSaved(JSON.stringify(f));
        showMsg("error", "ფასების ჩატვირთვა ვერ მოხერხდა — ნაჩვენებია საწყისი ფასები.");
      })
      .finally(() => setLoading(false));
  }, []);

  const dirty = form && JSON.stringify(form) !== saved;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setCity = (s, key, value) =>
    setForm((f) => ({ ...f, city: { ...f.city, [s]: { ...f.city[s], [key]: value } } }));
  const setRoute = (slug, s, key, value) =>
    setForm((f) => {
      const r = f.routes[slug];
      return { ...f, routes: { ...f.routes, [slug]: { ...r, seasons: { ...r.seasons, [s]: { ...r.seasons[s], [key]: value } } } } };
    });
  const setCustom = (idx, s, key, value) =>
    setForm((f) => {
      const custom = [...f.custom];
      const r = custom[idx];
      custom[idx] = { ...r, seasons: { ...r.seasons, [s]: { ...r.seasons[s], [key]: value } } };
      return { ...f, custom };
    });

  const pairTaken = (a, b) =>
    ROUTE_PAGES.some((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a)) ||
    form.custom.some((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));

  const addRoute = () => {
    if (!newFrom || !newTo || newFrom === newTo) {
      showMsg("error", "აირჩიეთ ორი სხვადასხვა ადგილი.");
      return;
    }
    if (pairTaken(newFrom, newTo)) {
      showMsg("error", "ეს მარშრუტი სიაში უკვე არის (ფასი ორივე მიმართულებით ერთია).");
      return;
    }
    const empty = Object.fromEntries(SEASON_KEYS.map((s) => [s, Object.fromEntries(COLUMNS.map((c) => [c.key, ""]))]));
    setForm((f) => ({ ...f, custom: [{ from: newFrom, to: newTo, note: "", seasons: empty }, ...f.custom] }));
    setNewFrom("");
    setNewTo("");
    setSearch("");
    showMsg("success", `დაემატა: ${placeName(newFrom)} → ${placeName(newTo)}. შეავსეთ ფასები და შეინახეთ.`);
  };

  const removeCustom = (idx) => {
    const r = form.custom[idx];
    if (!confirm(`წავშალო მარშრუტი ${placeName(r.from)} → ${placeName(r.to)}?`)) return;
    setForm((f) => ({ ...f, custom: f.custom.filter((_, i) => i !== idx) }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const clean = fromForm(form);
      await setDoc(priceRef(), { ...clean, updatedAt: serverTimestamp() });
      const f = toForm(clean);
      setForm(f);
      setSaved(JSON.stringify(f));
      let refreshed = false;
      try {
        const res = await adminFetch("/api/admin/revalidate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tag: "transfers", changed: ["/transfers"] }),
        });
        refreshed = res.ok;
      } catch (err) {
        console.warn("Transfer prices revalidate failed:", err);
      }
      showMsg(
        "success",
        refreshed
          ? "✓ ტრანსფერის ფასები შენახულია და საიტზე განახლდა."
          : "✓ ფასები შენახულია, მაგრამ საიტის ქეში ვერ განახლდა — სცადეთ კიდევ ერთხელ შენახვა."
      );
    } catch (err) {
      console.error("Transfer prices save failed:", err);
      const reason = err?.code === "permission-denied" ? "ამ ანგარიშს ადმინის უფლება არ აქვს" : err?.message || String(err);
      showMsg("error", `შენახვა ვერ მოხერხდა: ${reason}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDefaults = () => {
    if (!confirm("დავაბრუნო საწყისი ფასების სია (ყველა სეზონზე ერთნაირი)? შეუნახავი ცვლილებები დაიკარგება.")) return;
    setForm((f) => ({ ...toForm(defaultTransferPrices()), rules: f.rules }));
  };

  const q = search.trim().toLowerCase();
  const matches = (from, to) => {
    if (!q) return true;
    const names = [from, to].flatMap((id) => Object.values(LOCATION_BY_ID[id]?.names || {})).join(" ").toLowerCase();
    return names.includes(q) || `${from} ${to}`.includes(q);
  };

  const places = useMemo(
    () => [...TRANSFER_LOCATIONS].sort((a, b) => (a.category === b.category ? 0 : a.category === "airport" ? -1 : 1)),
    []
  );

  if (loading || !form) {
    return <div className="tp-wrap"><p className="admin-hint">ფასები იტვირთება...</p></div>;
  }

  const pageRoutes = ROUTE_PAGES.filter((r) => form.routes[r.slug] && matches(r.from, r.to));
  const customRoutes = form.custom.map((r, idx) => ({ ...r, idx })).filter((r) => matches(r.from, r.to));
  const emptyCustom = form.custom.filter((r) => !SEASON_KEYS.some((s) => hasAnyFare(r.seasons[s]))).length;

  return (
    <div className="tp-wrap">
      {message && (
        <div className={`admin-alert ${message.type}`} role="status" style={{ marginBottom: "0.5rem" }}>
          {message.text}
        </div>
      )}

      <div className="tp-card">
        <div className="tp-head">
          <h2 className="tp-title">ტრანსფერის ფასები — 4 სეზონი × 4 მანქანა</h2>
          <p className="admin-hint" style={{ margin: 0 }}>
            ფასი ერთ მანქანაზეა, ლარში, ერთი მიმართულებით (უკან იგივე ფასია). სეზონი ირჩევა მგზავრობის თარიღით:
            ზამთარი დეკ–თებ, გაზაფხული მარ–მაი, ზაფხული ივნ–აგვ, შემოდგომა სექ–ნოე. ცარიელი უჯრა = ამ მანქანაზე ფასს
            მენეჯერი ეტყვის. მარშრუტი, რომელსაც ფასი არ აქვს, საიტზე სავარაუდო ფასით ითვლება („~“). ეს ფასები
            გამოიყენება კალკულატორში, მარშრუტების გვერდებზე, ჯავშნის შემოწმებაში და AI ასისტენტებში.
          </p>
        </div>

        <div className="tp-controls">
          <input
            type="search"
            className="tp-input tp-search"
            placeholder="მოძებნე მარშრუტი (მაგ: გუდაური)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="მარშრუტის ძებნა"
          />
        </div>
      </div>

      <div className="tp-card">
        <h3 className="tp-subtitle">➕ ახალი მარშრუტის დამატება</h3>
        <div className="tp-add-route">
          <select className="tp-input tp-select" value={newFrom} onChange={(e) => setNewFrom(e.target.value)} aria-label="საიდან">
            <option value="">საიდან…</option>
            {places.map((l) => (
              <option key={l.id} value={l.id}>{l.icon} {l.names.ka}</option>
            ))}
          </select>
          <span aria-hidden="true">→</span>
          <select className="tp-input tp-select" value={newTo} onChange={(e) => setNewTo(e.target.value)} aria-label="სად">
            <option value="">სად…</option>
            {places.map((l) => (
              <option key={l.id} value={l.id}>{l.icon} {l.names.ka}</option>
            ))}
          </select>
          <button type="button" className="tp-btn-outline" onClick={addRoute}>დამატება</button>
        </div>
      </div>

      {matches("batumi_city", "batumi_city") ? (
        <details className="tp-card tp-route" open={!!q}>
          <summary>
            <span className="tp-route-name">🏙️ ბათუმის შიგნით (10–15 კმ)</span>
            <span className="tp-route-sum">{summary(form.city)}</span>
          </summary>
          <SeasonGrid seasons={form.city} label="ბათუმის შიგნით" onChange={setCity} />
        </details>
      ) : null}

      {customRoutes.length > 0 && (
        <div className="tp-group">
          <h3 className="tp-subtitle">
            დამატებითი მთავარი მარშრუტები
            {emptyCustom ? <small className="tp-group-hint"> · {emptyCustom} მარშრუტს ფასი ჯერ არ აქვს</small> : null}
          </h3>
          {customRoutes.map((r) => (
            <details key={`${r.from}|${r.to}`} className="tp-card tp-route" open={!!q}>
              <summary>
                <span className="tp-route-name">{placeName(r.from)} → {placeName(r.to)}</span>
                <span className="tp-route-sum">{summary(r.seasons)}</span>
              </summary>
              <SeasonGrid
                seasons={r.seasons}
                label={`${placeName(r.from)} → ${placeName(r.to)}`}
                onChange={(s, key, value) => setCustom(r.idx, s, key, value)}
              />
              <button type="button" className="tp-remove-route" onClick={() => removeCustom(r.idx)}>
                ✕ მარშრუტის წაშლა
              </button>
            </details>
          ))}
        </div>
      )}

      <div className="tp-group">
        <h3 className="tp-subtitle">მარშრუტები საიტის გვერდებით</h3>
        {pageRoutes.length === 0 && <p className="admin-hint">ვერაფერი მოიძებნა.</p>}
        {pageRoutes.map((r) => (
          <details key={r.slug} className="tp-card tp-route" open={!!q}>
            <summary>
              <span className="tp-route-name">{placeName(r.from)} → {placeName(r.to)}</span>
              <span className="tp-route-sum">{summary(form.routes[r.slug].seasons)}</span>
            </summary>
            <SeasonGrid
              seasons={form.routes[r.slug].seasons}
              label={`${placeName(r.from)} → ${placeName(r.to)}`}
              onChange={(s, key, value) => setRoute(r.slug, s, key, value)}
            />
          </details>
        ))}
      </div>

      <div className="admin-form-actions tp-actions tp-sticky-actions">
        <button type="button" className="admin-btn-primary" onClick={handleSave} disabled={saving || !dirty}>
          {saving ? "ინახება..." : dirty ? "ფასების შენახვა" : "✓ შენახულია"}
        </button>
        <button type="button" className="admin-btn-ghost" onClick={handleDefaults} disabled={saving}>
          ↺ საწყისი ფასების სია
        </button>
      </div>
    </div>
  );
}
