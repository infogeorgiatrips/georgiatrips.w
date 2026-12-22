"use client";

import React from "react";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { asLocalizedText, translateMonthName } from "../../lib/toursShared";

export default function TourDetailSchedule({
  tour,
  tourSchedule = [],
  selectedDate,
  pickScheduleDate,
  scheduleDateToIso,
}) {
  const { t, lang } = useLanguage();

  if (tourSchedule.length === 0) {
    return (
      <article className="tp-block">
        <div className="tp-head">
          <div>
            <h2>{t("tourDetail.scheduleTitle")}</h2>
          </div>
        </div>
        <div className="tp-body">
          <div className="tp-note">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="9" y1="15" x2="15" y2="19" />
              <line x1="15" y1="15" x2="9" y2="19" />
            </svg>
            <div>
              <strong>{t("tourDetail.noScheduleTitle")}</strong>
              <p>{t("tourDetail.noScheduleDesc")}</p>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="tp-block">
      <div className="tp-head">
        <div>
          <h2>{t("tourDetail.scheduleTitle")}</h2>
          <p className="tp-sub">{t("tourDetail.scheduleSubtitle")}</p>
        </div>
      </div>

      <div className="tp-body">
        <div className="tp-months">
          {tourSchedule.map((mGroup) => (
            <div key={mGroup.monthName} className="tp-month">
              <span className="tp-month-name">{translateMonthName(mGroup.monthName, lang)}</span>
              <div className="tp-days">
                {mGroup.dates.map((d) => {
                  const iso = scheduleDateToIso(d);
                  const isActive = iso && iso === selectedDate;
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`tp-day${isActive ? " is-active" : ""}`}
                      onClick={() => pickScheduleDate(d)}
                      title={`${d} — ${asLocalizedText(tour.title, lang)}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="tp-legend">
          <span className="tp-legend-item">
            <i className="tp-dot" /> {t("tourDetail.freeDay")}
          </span>
          <span className="tp-legend-item">
            <i className="tp-dot is-picked" /> {t("tourDetail.selectedDate")}
          </span>
          <span>{t("tourDetail.otherDatesNote")}</span>
        </div>
      </div>
    </article>
  );
}
