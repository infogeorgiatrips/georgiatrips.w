"use client";

import { useLanguage } from "../../lib/i18n/LanguageContext";
import { CheckIcon, CloseIcon } from "../Icons";

// Practical facts, then what the price covers. Only what the admin entered for
// this tour is listed, nothing generic.
export default function TourDetailInfoTabs({ tour }) {
  const { t } = useLanguage();
  const facts = [
    { label: t("tourDetail.departureTime"), value: tour.startTime || t("tourDetail.byAgreement") },
    { label: t("tourDetail.payment"), value: t("tourDetail.paymentDesc") },
    ...(tour.meetingPoint ? [{ label: t("tourDetail.meetingPoint"), value: tour.meetingPoint }] : []),
  ];
  const lists = [
    { key: "included", title: t("tourDetail.included"), items: tour.includes, Icon: CheckIcon },
    { key: "excluded", title: t("tourDetail.notIncluded"), items: tour.excludes, Icon: CloseIcon },
  ].filter((list) => list.items?.length > 0);

  return (
    <article className="tp-block">
      <div className="tp-head">
        <h2>{t("tourDetail.detailsTitle")}</h2>
      </div>

      <dl className="tp-details">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>

      {lists.length > 0 && (
        <div className="tp-lists">
          {lists.map(({ key, title, items, Icon }) => (
            <div key={key} className={`tp-list is-${key}`}>
              <h3>{title}</h3>
              <ul>
                {items.map((item) => (
                  <li key={item}><Icon size={17} /><span>{item}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
