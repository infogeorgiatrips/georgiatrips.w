"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import DatePicker from "../DatePicker";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { interpolate } from "../../lib/i18n/translateCore";
import { whatsappHref } from "../../lib/shared";
import { trackEvent } from "../../lib/analytics";
import { MONTH_NAMES } from "../../lib/toursShared";
import { ArrowRightIcon, WhatsAppIcon } from "../Icons";

const STYLES = ["styleTour", "styleMulti", "styleTransfer", "styleVip"];
const STARTS = ["startBatumi", "startKutaisi", "startTbilisi", "startOther"];
const INTERESTS = ["intMountains", "intNature", "intWine", "intCulture", "intSea", "intSnow"];
const TOTAL_STEPS = 3;
// The four questions in order, and the step each one belongs to.
const QUESTIONS = [
  { key: "style", text: "planner.style", step: 1 },
  { key: "start", text: "planner.startAsk", step: 1 },
  { key: "when", text: "planner.step2Title", step: 2 },
  { key: "about", text: "planner.interestsAsk", step: 3 },
];
const LAST = QUESTIONS.length - 1;
const INTL_LOCALE = { en: "en-GB", ru: "ru-RU", tr: "tr-TR", ar: "ar-u-nu-latn" };

function shortDate(iso, lang) {
  const [y, m, d] = iso.split("-").map(Number);
  // Many browsers have no Georgian month names and would answer in English.
  if (lang === "ka") return `${d} ${MONTH_NAMES.ka[m - 1]}`;
  return new Intl.DateTimeFormat(INTL_LOCALE[lang] || "en-GB", { day: "numeric", month: "long" }).format(new Date(y, m - 1, d));
}

// The planner reads like a chat: one question at a time, each answer stays as
// a short bubble that can be changed. The result is a structured WhatsApp
// message; nothing is stored or sent anywhere else.
export default function TripPlannerForm() {
  const { t, lang } = useLanguage();
  const id = useId();
  const cardRef = useRef(null);
  const [current, setCurrent] = useState(0);
  // The furthest question reached: changing an earlier answer returns here.
  const [reached, setReached] = useState(0);
  const [style, setStyle] = useState("");
  const [start, setStart] = useState("");
  const [travelers, setTravelers] = useState(2);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [interests, setInterests] = useState([]);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  const goTo = (index) => {
    setCurrent(index);
    setReached((r) => Math.max(r, index));
    requestAnimationFrame(() => {
      const question = cardRef.current?.querySelector("[data-current]");
      if (!question) return;
      question.focus({ preventScroll: true });
      // Only scroll when the new question would open off screen or under the header.
      const { top } = question.getBoundingClientRect();
      if (top < 90 || top > window.innerHeight - 260) {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollBy({ top: top - 140, behavior: calm ? "auto" : "smooth" });
      }
    });
  };
  const advance = () => goTo(Math.max(current + 1, reached));

  const changeFrom = (value) => {
    setDateFrom(value);
    if (dateTo && value && dateTo < value) setDateTo("");
  };

  const toggleInterest = (key) =>
    setInterests((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const answers = [
    style && t(`planner.${style}`),
    start && t(`planner.${start}`),
    [
      [dateFrom, dateTo].filter(Boolean).map((d) => shortDate(d, lang)).join(" – "),
      `${t("planner.travelers")}: ${travelers}`,
    ].filter(Boolean).join(", "),
  ];

  const onSubmit = (event) => {
    event.preventDefault();
    if (current < LAST) {
      if (current === 2) advance();
      return;
    }
    const lines = [
      t("planner.msgIntro"),
      "",
      `${t("planner.msgStyle")}: ${t(`planner.${style}`)}`,
      `${t("planner.msgStart")}: ${t(`planner.${start}`)}`,
    ];
    if (dateFrom || dateTo) lines.push(`${t("planner.msgDates")}: ${dateFrom || "…"} — ${dateTo || "…"}`);
    lines.push(`${t("planner.msgTravelers")}: ${travelers}`);
    if (interests.length) lines.push(`${t("planner.msgInterests")}: ${interests.map((k) => t(`planner.${k}`)).join(", ")}`);
    if (name.trim()) lines.push(`${t("planner.msgName")}: ${name.trim()}`);
    if (notes.trim()) lines.push(`${t("planner.msgNotes")}: ${notes.trim()}`);

    trackEvent("plan_trip_request", { style, start, travelers, interests: interests.join(",") }).catch?.(() => {});
    window.open(whatsappHref(lines.join("\n")), "_blank", "noopener,noreferrer");
  };

  const choices = (keys, value, pick, withText) => (
    <div className={`gt-chat-choices${withText ? " gt-chat-choices--text" : ""}`} role="group" aria-labelledby={`${id}-q${current}`}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => {
            pick(key);
            advance();
          }}
        >
          <strong>{t(`planner.${key}`)}</strong>
          {withText && <small>{t(`planner.${key}Desc`)}</small>}
        </button>
      ))}
    </div>
  );

  const step = QUESTIONS[current].step;
  // While an earlier answer is being changed, the later open question waits.
  const shown = QUESTIONS.map((q, i) => ({ ...q, i })).filter(({ i }) => i === current || i < reached);

  return (
    <form ref={cardRef} className="gt-chat" onSubmit={onSubmit} aria-label={t("planner.title")}>
      <div className="gt-chat-head">
        <span className="gt-chat-logo"><Image src="/logo.webp" alt="" width={34} height={34} /></span>
        <strong dir="ltr">GeorgiaTrips</strong>
        <span className="gt-chat-count" aria-live="polite">{interpolate(t("planner.stepOf"), { n: step, total: TOTAL_STEPS })}</span>
      </div>
      <div className="gt-chat-progress" aria-hidden="true">
        {[1, 2, 3].map((n) => <span key={n} className={n <= step ? "is-done" : ""} />)}
      </div>

      <div className="gt-chat-log">
        {shown.map(({ key, text, i }) => (
          <div key={key} className="gt-chat-turn">
            <p id={`${id}-q${i}`} className="gt-chat-question" {...(i === current ? { "data-current": "", tabIndex: -1 } : {})}>
              {t(text)}
            </p>

            {i !== current && (
              <div className="gt-chat-reply">
                <button type="button" onClick={() => goTo(i)} aria-label={`${t("planner.change")}: ${t(text)}`}>{t("planner.change")}</button>
                <p>{answers[i]}</p>
              </div>
            )}

            {i === current && key === "style" && choices(STYLES, style, setStyle, true)}
            {i === current && key === "start" && choices(STARTS, start, setStart)}

            {i === current && key === "when" && (
              <div className="gt-chat-when">
                <div className="gt-chat-date">
                  <label htmlFor={`${id}-from`}>{t("planner.dateFrom")}</label>
                  <DatePicker id={`${id}-from`} value={dateFrom} onChange={changeFrom} placeholder={t("datePicker.selectDate")} />
                </div>
                <div className="gt-chat-date">
                  <label htmlFor={`${id}-to`}>{t("planner.dateTo")}</label>
                  <DatePicker id={`${id}-to`} value={dateTo} onChange={setDateTo} minDate={dateFrom} placeholder={t("datePicker.selectDate")} />
                </div>
                <div className="gt-chat-people" role="group" aria-labelledby={`${id}-travelers`}>
                  <span id={`${id}-travelers`}>{t("planner.travelers")}</span>
                  <button type="button" onClick={() => setTravelers((n) => Math.max(1, n - 1))} disabled={travelers <= 1} aria-label={t("planner.fewer")}>−</button>
                  <output aria-live="polite">{travelers}</output>
                  <button type="button" onClick={() => setTravelers((n) => Math.min(60, n + 1))} disabled={travelers >= 60} aria-label={t("planner.more")}>+</button>
                </div>
              </div>
            )}

            {i === current && key === "about" && (
              <>
                <div className="gt-chat-tags" role="group" aria-labelledby={`${id}-q${i}`}>
                  {INTERESTS.map((k) => (
                    <button key={k} type="button" aria-pressed={interests.includes(k)} onClick={() => toggleInterest(k)}>
                      {t(`planner.${k}`)}
                    </button>
                  ))}
                </div>
                <div className="gt-field">
                  <label htmlFor={`${id}-name`}>{t("planner.name")} <small>({t("planner.optional")})</small></label>
                  <input id={`${id}-name`} type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="gt-field">
                  <label htmlFor={`${id}-notes`}>{t("planner.notes")}</label>
                  <textarea id={`${id}-notes`} rows={2} placeholder={t("planner.notesPlaceholder")} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="gt-chat-foot">
        <p>{t("planner.note")}</p>
        {current === 2 && (
          <button type="submit" className="gt-btn gt-chat-next">
            {t("planner.next")}
            <ArrowRightIcon size={17} />
          </button>
        )}
        {current === LAST && (
          <button type="submit" className="gt-btn gt-btn--wa">
            <WhatsAppIcon size={19} />
            {t("planner.submit")}
          </button>
        )}
      </div>
    </form>
  );
}
