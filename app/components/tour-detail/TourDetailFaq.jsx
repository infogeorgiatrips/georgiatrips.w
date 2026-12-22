"use client";

import React from "react";
import { useLanguage } from "../../lib/i18n/LanguageContext";

export default function TourDetailFaq({
  tourFaqs = [],
  openFaqIndex = 0,
  setOpenFaqIndex,
}) {
  const { t } = useLanguage();

  if (!tourFaqs || tourFaqs.length === 0) return null;

  return (
    <section className="gt-section gt-section--white" id="faq" aria-labelledby="tour-faq-title">
      <div className="gt-container tp-faq">
        <div>
          <h2 id="tour-faq-title" className="gt-h2">{t("faq.title")}</h2>
          <p className="gt-lead">{t("faq.desc")}</p>
        </div>

        <div className="tp-faq-list">
          {tourFaqs.map((faq, idx) => (
            <div key={idx} className={`tp-faq-item${openFaqIndex === idx ? " is-open" : ""}`}>
              <button
                type="button"
                className="tp-faq-question"
                onClick={() => setOpenFaqIndex(openFaqIndex === idx ? null : idx)}
                aria-expanded={openFaqIndex === idx}
                aria-controls={`faq-answer-${idx}`}
              >
                <span>{faq.q}</span>
                <svg  width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              <div className="tp-faq-answer" hidden={openFaqIndex !== idx} id={`faq-answer-${idx}`}>
                <p>{faq.a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
