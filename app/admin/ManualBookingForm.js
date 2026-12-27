"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "../lib/apiClient";
import { BOOKING_CURRENCIES, BOOKING_SOURCES, formatMoney, splitCommission } from "../lib/bookingModel";
import { VEHICLES } from "../lib/vehicles";
import { inboxAction } from "./useInbox";

// Admin "ჯავშნები" → a tour or a transfer that was agreed by phone, WhatsApp,
// GetYourGuide or in person. Saved by /api/admin/bookings (newBookings.js).
// It can fill itself in from a customer's chat (chatBookings.js): `chat` opens
// it for one chat; otherwise the orders waiting in the chats are listed on top.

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

const CHAT_LABELS = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram", email: "E-mail" };

const titleIn = (tour, lang) => (typeof tour.title === "string" ? tour.title : tour.title?.[lang] || tour.title?.ka || tour.title?.en || "");

export default function ManualBookingForm({ type = "tour", tours = [], chat = null, onClose, onSaved }) {
  const [form, setForm] = useState(() => emptyForm(type));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // The chat the values came from, the orders to choose from, what the AI said.
  const [from, setFrom] = useState(null);
  const [orders, setOrders] = useState([]);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState(null);
  const isTransfer = form.type === "transfer";
  const isCustom = !isTransfer && form.tourType === "custom";
  const source = BOOKING_SOURCES[form.source];

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };
  // Another title is another tour.
  const setTitle = (e) => setForm((prev) => ({ ...prev, tourTitle: e.target.value, tourId: "" }));

  const fillFrom = async ({ channel, id, name }) => {
    setReading(true);
    setNote(null);
    setError("");
    try {
      const { form: read, missing, saved } = await inboxAction({ action: "booking-form", channel, id });
      const tour = tours.find((t) => t.id === read.tourId);
      setForm({ ...emptyForm(read.type), ...read, tourTitle: tour ? titleIn(tour, "ka") : read.tourTitle, price: String(read.price), adults: String(read.adults), children: String(read.children) });
      setFrom({ channel, id });
      setNote({
        warn: missing.length > 0 || saved.length > 0,
        text: [
          `შევსებულია ჩატიდან (${CHAT_LABELS[channel]}, ${read.name || name}). შეამოწმეთ და შეინახეთ.`,
          missing.length > 0 && `ჩატში არ წერია: ${missing.join(", ")}.`,
          saved.length > 0 && `ამ ჩატიდან უკვე ჩაწერილია: ${saved.slice(0, 3).map((b) => `${b.bookingId} (${b.date})`).join(", ")}.`,
        ].filter(Boolean).join(" "),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setReading(false);
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (chat) fillFrom(chat);
    // No list (the inbox is not set up): the form works without it.
    else inboxAction({ action: "booking-orders" }).then((d) => setOrders(d.orders || []), () => {});
  });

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
      const tour = isTransfer || isCustom ? null : tours.find((t) => titleIn(t, "ka") === form.tourTitle.trim());
      const booking = tour ? { ...form, tourId: tour.id, tourTitle: titleIn(tour, form.language) } : form;
      const res = await adminFetch("/api/admin/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", booking }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "შენახვა ვერ მოხერხდა.");
      // So the same trip is not added from that chat again.
      if (from) {
        const { type: kind, date } = form;
        const title = isTransfer ? `${form.pickup} → ${form.dropoff}` : form.tourTitle;
        await inboxAction({ action: "booking-saved", ...from, bookingId: data.bookingId, type: kind, date, title }).catch(() => {});
      }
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

        <div className="tpl-form mbk-body" inert={reading}>
          {orders.length > 0 && !from && (
            <div className="mbk-orders tpl-field--wide">
              <strong>შეკვეთები ჩატებიდან</strong>
              <small>აირჩიეთ და ფორმა თავისით შეივსება.</small>
              <ul>
                {orders.map((o) => (
                  <li key={`${o.channel}:${o.id}`}>
                    <button type="button" onClick={() => fillFrom(o)}>
                      <b>{o.name}</b> · {CHAT_LABELS[o.channel]}
                      <span>{o.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(reading || note) && (
            <p className={`mbk-note tpl-field--wide${note?.warn && !reading ? " is-warn" : ""}`} role="status">
              {reading ? "🤖 AI კითხულობს ჩატს და ავსებს ფორმას..." : note.text}
            </p>
          )}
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
                ტიპი
                <select className="tpl-input" value={form.tourType} onChange={set("tourType")}>
                  <option value="group">ჯგუფური ტური</option>
                  <option value="private">საიტის ტური, კერძოდ</option>
                  <option value="custom">ინდივიდუალური ტური (კლიენტის მარშრუტი)</option>
                </select>
              </label>
              <label className="tpl-field tpl-field--wide">
                {isCustom ? "მარშრუტი *" : "ტური *"}
                <input
                  className="tpl-input"
                  list={isCustom ? undefined : "mbk-tours"}
                  value={form.tourTitle}
                  onChange={setTitle}
                  required
                  maxLength={300}
                  placeholder={isCustom ? "მაგ. ბათუმი, მარტვილის კანიონი, ქუთაისი (2 დღე)" : "აირჩიეთ სიიდან ან ჩაწერეთ"}
                />
                <datalist id="mbk-tours">
                  {tourNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="tpl-field tpl-field--wide">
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
          <button type="submit" className="admin-btn-primary" disabled={saving || reading}>
            {saving ? "ინახება..." : "შენახვა"}
          </button>
        </footer>
      </form>
    </div>
  );
}
