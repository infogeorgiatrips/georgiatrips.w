import Image from "next/image";
import { SEASON_KEYS, seasonLabel } from "../../lib/transfers/seasonalPrices";

function Questions({ items }) {
  return (
    <div>
      {items.map((faq) => (
        <details key={faq.q} className="gt-asks-item">
          <summary>
            <h3>{faq.q}</h3>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M11 3v16M3 11h16" /></svg>
          </summary>
          <p>{faq.a}</p>
        </details>
      ))}
    </div>
  );
}

/**
 * The last section of the transfers page: a photo and a question for each
 * season, this one open, and the other questions below. Works without
 * JavaScript: the photos are radio buttons, the questions <details>.
 */
export default function TransferQuestions({ faqs, season, photos, copy, lang }) {
  const half = Math.ceil(faqs.length / 2);

  return (
    <section id="transfer-faq" className="gt-asks" aria-labelledby="transfer-faq-title">
      <div className="gt-container">
        <h2 id="transfer-faq-title">{copy.faqTitle}</h2>
        <div className="gt-asks-seasons" role="radiogroup" aria-label={copy.seasonsLabel}>
          {SEASON_KEYS.map((key) => (
            <div key={key} className="gt-asks-season" style={{ "--pos": photos[key].position }}>
              <input type="radio" name="asks-season" id={`asks-${key}`} defaultChecked={key === season} />
              <label htmlFor={`asks-${key}`}>
                <Image src={photos[key].src} alt="" fill sizes="(max-width: 1023px) 170vw, 950px" />
                <b>{seasonLabel(key, lang)}</b>
                <span className="gt-asks-answer">
                  <strong>{copy.seasonFaqs[key].q}</strong>
                  <span>{copy.seasonFaqs[key].a}</span>
                </span>
              </label>
            </div>
          ))}
        </div>
        <div className="gt-asks-list">
          <Questions items={faqs.slice(0, half)} />
          <Questions items={faqs.slice(half)} />
        </div>
      </div>
    </section>
  );
}
