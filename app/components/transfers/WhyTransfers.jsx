import Image from "next/image";
import { useLanguage } from "../../lib/i18n/LanguageContext";

// The four reasons in the order the traveller meets them: key in
// transfersPage (p1Title, p1Desc...) and the icon's paths.
const REASONS = [
  { key: "p2", icon: <path d="M2.5 19h19M3 11.5l2-.5 2.5 2.5 4-1L7.5 5l2-.5 6 6.5 4-1c1.5-.4 2.6.3 2.8 1s-.5 1.7-1.8 2.1L6 16.5z" /> },
  { key: "p1", icon: <><rect x="3" y="4" width="18" height="11" rx="2" /><path d="M7 8.5h10M9 11.5h6M12 15v6" /></> },
  { key: "p3", icon: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.3" /></> },
  { key: "p4", icon: <path d="M7 3h6a2 2 0 0 1 2 2v9H9a2 2 0 0 1-2-2zM7 12l-1 5a2 2 0 0 0 2 2h10v-3a2 2 0 0 0-2-2M9 19v2M16 19v2" /> },
];

/** Why travellers choose the transfers: a wide photo with a white card on its lower edge. */
export default function WhyTransfers({ photo }) {
  const { t } = useLanguage();

  return (
    <section className="gt-why" aria-labelledby="perks-title">
      <div className="gt-why-top" style={{ "--pos": photo.position, "--pos-phone": photo.phone }}>
        <Image src={photo.src} alt="" fill sizes="(max-width: 700px) 220vw, 100vw" />
        <div className="gt-container">
          <h2 id="perks-title">{t("transfersPage.perksTitle")}</h2>
        </div>
      </div>
      <div className="gt-container">
        <ul className="gt-why-card">
          {REASONS.map(({ key, icon }) => (
            <li key={key}>
              <svg aria-hidden="true" width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
              <h3>{t(`transfersPage.${key}Title`)}</h3>
              <p>{t(`transfersPage.${key}Desc`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
