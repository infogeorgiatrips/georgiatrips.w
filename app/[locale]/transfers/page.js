import TransfersClient from "../../components/transfers/TransfersClient";
import { jsonLdHtml } from "../../lib/jsonLd";
import RouteTables from "../../components/transfers/RouteTables";
import { ROUTE_PAGES, quoteRoutePage, routeLabel, routePagePath, seasonNote } from "../../lib/transfers/routePages";
import { exampleFares, hubCopy, routeGroups } from "../../lib/transfers/transferHub";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import { loadTransferPrices } from "../../lib/server/cachedData";
import "./transfers.css";
import "../../landing.css";

// This season's price range over all route pages.
function fareRange(lang) {
  const fares = ROUTE_PAGES.flatMap((route) => Object.values(quoteRoutePage(route, lang)?.fares || {})).filter((f) => f != null);
  return fares.length ? { min: Math.min(...fares), max: Math.max(...fares) } : null;
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const copy = hubCopy(lang);
  await loadTransferPrices();
  return buildLocalizedMetadata({
    path: "/transfers",
    lang,
    title: copy.metaTitle,
    description: copy.metaDescription(fareRange(lang)?.min ?? 50),
    image: "/hero.webp",
  });
}

export default async function TransfersPage({ params }) {
  const { locale } = await params;
  const lang = getRequestLocale(locale);
  const copy = hubCopy(lang);
  // The admin's seasonal prices, for the route tables and the calculator.
  const prices = await loadTransferPrices();
  const groups = routeGroups(lang);
  const range = fareRange(lang);
  const season = groups[0]?.routes[0]?.quote.season;
  const faqs = copy.faqs(exampleFares(lang));

  const pageUrl = `${SITE_URL}/${lang}/transfers`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["TaxiService", "Service"],
        "@id": `${pageUrl}#service`,
        name: copy.metaTitle.split(" | ")[0],
        description: copy.metaDescription(range?.min ?? 50),
        url: pageUrl,
        inLanguage: lang,
        serviceType: "Private transfer",
        // The company itself is described once, in the layout.
        provider: { "@id": `${SITE_URL}/#organization` },
        areaServed: { "@type": "Country", name: "Georgia", sameAs: "https://www.wikidata.org/wiki/Q230" },
        ...(range
          ? { offers: { "@type": "AggregateOffer", lowPrice: range.min, highPrice: range.max, priceCurrency: "GEL", offerCount: ROUTE_PAGES.length } }
          : {}),
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#routes`,
        name: copy.routesTitle,
        itemListElement: groups
          .flatMap((group) => group.routes)
          .map(({ route }, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: routeLabel(route, lang),
            url: `${SITE_URL}/${lang}${routePagePath(route)}`,
          })),
      },
      {
        "@type": "FAQPage",
        "@id": `${pageUrl}#faq`,
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: faq.q,
          acceptedAnswer: { "@type": "Answer", text: faq.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: copy.home, item: `${SITE_URL}/${lang}` },
          { "@type": "ListItem", position: 2, name: copy.crumb, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(jsonLd)} />
      <TransfersClient
        prices={prices}
        afterPerks={
          <section key="faq" id="transfer-faq" className="landing-section landing-section--mist" aria-labelledby="transfer-faq-title">
            <div className="landing-section-header">
              <h2 id="transfer-faq-title" className="landing-section-title">{copy.faqTitle}</h2>
            </div>
            <div className="landing-faq-grid">
              {faqs.map((faq) => (
                <div key={faq.q} className="landing-faq-item">
                  <h3 className="landing-faq-q">{faq.q}</h3>
                  <p className="landing-faq-a">{faq.a}</p>
                </div>
              ))}
            </div>
          </section>
        }
      >
        <section key="routes" id="popular-routes" className="landing-section" aria-labelledby="popular-routes-title">
          <div className="landing-section-header">
            <h2 id="popular-routes-title" className="landing-section-title">{copy.routesTitle}</h2>
            <p className="landing-section-desc">{copy.routesDesc}</p>
          </div>
          <RouteTables groups={groups} copy={copy} lang={lang} />
          {season ? <p className="landing-note">{seasonNote(season, lang)}</p> : null}
        </section>
      </TransfersClient>
    </>
  );
}
