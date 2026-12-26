"use client";

import React, { useEffect, useMemo, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import { BOOKING_CURRENCIES, BOOKING_SOURCES, formatMoney, splitCommission } from "../lib/bookingModel";
import { VEHICLES } from "../lib/vehicles";

// Admin "ჯავშნები" → a tour or a transfer that was agreed by phone, WhatsApp,
// GetYourGuide or in person. Saved by /api/admin/bookings (newBookings.js).

const LANGUAGES = { en: "ინგლისური", ru: "რუსული", tr: "თურქული", ar: "არაბული", ka: "ქართული" };

const emptyForm = (type) => ({
  type,
  status: "confirmed",
  source: "phone",
  reference: "",
  tourTitle: "",
  tourType: type === "transfer" ? "private" : "group",
  pickup: "",
  dropoff: "",
  vehicle: "",
  date: "",
  time: "",
  adults: "1",
  children: "0",
  name: "",
  phone: "",
  email: "",
  language: "en",
  price: "",
  currency: "GEL",
  commissionPercent: "",
  prepaid: false,
  customerNotes: "",
  adminNotes: "",
});

const titleIn = (tour, lang) => (typeof tour.title === "string" ? tour.title : tour.title?.[lang] || tour.title?.ka || tour.title?.en || "");

export default function ManualBookingForm({ type, tours = [], onClose, onSaved }) {
  const [form, setForm] = useState(() => emptyForm(type));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isTransfer = type === "transfer";
  const source = BOOKING_SOURCES[form.source];

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };
  // A platform brings its usual commission and is paid by the customer there.
  const setSource = (e) => {
    const next = BOOKING_SOURCES[e.target.value];
    setForm((prev) => ({
      ...prev,
      source: e.target.value,
      reference: next.platform ? prev.reference : "",
      commissionPercent: next.commission ? String(next.commission) : "",
      prepaid: Boolean(next.platform),
      currency: next.platform && prev.price === "" ? "USD" : prev.currency,
    }));
  };

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const tourNames = useMemo(() => [...new Set(tours.map((t) => titleIn(t, "ka")).filter(Boolean))], [tours]);
  const money = splitCommission(form.price, form.commissionPercent);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      // A tour picked from the list is saved under its name in the customer's language.
      const tour = isTransfer ? null : tours.find((t) => titleIn(t, "ka") === form.tourTitle.trim());
      const booking = tour ? { ...form, tourId: tour.id, tourTitle: titleIn(tour, form.language) } : form;
      const res = await adminFetch("/api/admin/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", booking }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "შენახვა ვერ მოხერხდა.");
      onSaved(data);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="mbk-overlay">
      <form className="mbk-dialog" role="dialog" aria-modal="true" aria-labelledby="mbk-title" onSubmit={submit}>
        <header className="mbk-head">
          <h3 id="mbk-title">{isTransfer ? "ტრანსფერის დამატება" : "ჯავშნის დამატება"}</h3>
          <button type="button" className="admin-btn-ghost" onClick={onClose} disabled={saving} aria-label="დახურვა">
            ✕
          </button>
        </header>

        <div className="tpl-form mbk-body">
          {isTransfer ? (
            <>
              <label className="tpl-field">
                საიდან *
                <input className="tpl-input" value={form.pickup} onChange={set("pickup")} required maxLength={400} placeholder="მაგ. ბათუმის აეროპორტი" />
              </label>
              <label className="tpl-field">
                სად *
                <input className="tpl-input" value={form.dropoff} onChange={set("dropoff")} required maxLength={400} placeholder="მაგ. თბილისი, სასტუმრო..." />
              </label>
            </>
          ) : (
            <>
              <label className="tpl-field tpl-field--wide">
                ტური *
                <input className="tpl-input" list="mbk-tours" value={form.tourTitle} onChange={set("tourTitle")} required maxLength={300} placeholder="აირჩიეთ სიიდან ან ჩაწერეთ" />
                <datalist id="mbk-tours">
                  {tourNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="tpl-field">
                ტიპი
                <select className="tpl-input" value={form.tourType} onChange={set("tourType")}>
                  <option value="group">ჯგუფური</option>
                  <option value="private">ინდივიდუალური</option>
                </select>
              </label>
              <label className="tpl-field">
                აყვანის ადგილი
                <input className="tpl-input" value={form.pickup} onChange={set("pickup")} maxLength={400} placeholder="სასტუმრო ან მისამართი" />
              </label>
            </>
          )}

          <label className="tpl-field">
            თარიღი *
            <input className="tpl-input" type="date" value={form.date} onChange={set("date")} required />
          </label>
          <label className="tpl-field">
            დრო
            <input className="tpl-input" type="time" value={form.time} onChange={set("time")} />
          </label>
          <label className="tpl-field">
            ზრდასრული
            <input className="tpl-input" type="number" min="1" max="60" value={form.adults} onChange={set("adults")} required />
          </label>
          <label className="tpl-field">
            ბავშვი
            <input className="tpl-input" type="number" min="0" max="60" value={form.children} onChange={set("children")} required />
          </label>
          <label className="tpl-field tpl-field--wide">
            ავტომობილი
            <select className="tpl-input" value={form.vehicle} onChange={set("vehicle")}>
              <option value="">არ არის არჩეული</option>
              {Object.values(VEHICLES).map((v) => (
                <option key={v.key} value={v.key}>
                  {v.nameKa} ({v.capacityPax} მგზავრამდე)
                </option>
              ))}
            </select>
          </label>

          <label className="tpl-field">
            კლიენტის სახელი *
            <input className="tpl-input" value={form.name} onChange={set("name")} required maxLength={120} />
          </label>
          <label className="tpl-field">
            ტელეფონი / WhatsApp
            <input className="tpl-input" type="tel" value={form.phone} onChange={set("phone")} maxLength={32} placeholder="+995 5XX XX XX XX" />
          </label>
          <label className="tpl-field">
            ელ.ფოსტა
            <input className="tpl-input" type="email" value={form.email} onChange={set("email")} maxLength={160} />
          </label>
          <label className="tpl-field">
            კლიენტის ენა
            <select className="tpl-input" value={form.language} onChange={set("language")}>
              {Object.entries(LANGUAGES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="tpl-field">
            საიდან მოვიდა
            <select className="tpl-input" value={form.source} onChange={setSource}>
              {Object.entries(BOOKING_SOURCES).map(([key, s]) => (
                <option key={key} value={key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="tpl-field">
            სტატუსი
            <select className="tpl-input" value={form.status} onChange={set("status")}>
              <option value="confirmed">დადასტურებული</option>
              <option value="pending">მოლოდინში</option>
            </select>
          </label>
          {source.platform && (
            <label className="tpl-field tpl-field--wide">
              {source.label}-ის ნომერი
              <input className="tpl-input" value={form.reference} onChange={set("reference")} maxLength={40} placeholder={form.source === "getyourguide" ? "GYG..." : ""} />
            </label>
          )}

          <div className="tpl-field">
            <label htmlFor="mbk-price">სრული ფასი</label>
            <div className="tpl-link-row">
              <input id="mbk-price" className="tpl-input" type="number" min="0" step="0.01" value={form.price} onChange={set("price")} />
              <select className="tpl-input mbk-currency" value={form.currency} onChange={set("currency")} aria-label="ვალუტა">
                {Object.entries(BOOKING_CURRENCIES).map(([code, symbol]) => (
                  <option key={code} value={code}>
                    {symbol} {code}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="tpl-field">
            საკომისიო (%)
            <input className="tpl-input" type="number" min="0" max="100" step="0.1" value={form.commissionPercent} onChange={set("commissionPercent")} placeholder="0" />
          </label>
          {Number(form.price) > 0 && (
            <p className="mbk-net tpl-field--wide">
              გვრჩება: <strong>{formatMoney(money.netAmount, form.currency)}</strong>
              {money.commissionAmount > 0 && ` (${formatMoney(form.price, form.currency)} − ${formatMoney(money.commissionAmount, form.currency)})`}
            </p>
          )}
          <label className="mbk-check tpl-field--wide">
            <input type="checkbox" checked={form.prepaid} onChange={set("prepaid")} />
            კლიენტს უკვე გადახდილი აქვს
          </label>

          <label className="tpl-field tpl-field--wide">
            კლიენტის სურვილი / შენიშვნა
            <textarea className="tpl-input" rows={2} value={form.customerNotes} onChange={set("customerNotes")} maxLength={1500} />
          </label>
          <label className="tpl-field tpl-field--wide">
            შიდა ჩანაწერი (კლიენტი ვერ ხედავს)
            <textarea className="tpl-input" rows={2} value={form.adminNotes} onChange={set("adminNotes")} maxLength={1500} />
          </label>
        </div>

        <footer className="mbk-foot">
          {error && (
            <p className="admin-alert error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="admin-btn-ghost" onClick={onClose} disabled={saving}>
            გაუქმება
          </button>
          <button type="submit" className="admin-btn-primary" disabled={saving}>
            {saving ? "ინახება..." : "შენახვა"}
          </button>
        </footer>
      </form>
    </div>
  );
}
