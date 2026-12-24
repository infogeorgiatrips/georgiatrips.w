import TransfersClient from "../../components/transfers/TransfersClient";
import { SEASON_PHOTOS, farePhotos, headerPhoto, whyPhoto } from "../../lib/seasonPhotos";
import { jsonLdHtml } from "../../lib/jsonLd";
import RoutePrices from "../../components/transfers/RoutePrices";
import TransferQuestions from "../../components/transfers/TransferQuestions";
import { ROUTE_PAGES, quoteRoutePage, routeLabel, routePagePath, seasonNote } from "../../lib/transfers/routePages";
import { seasonOf } from "../../lib/transfers/seasonalPrices";
import { SKI_FAQ, exampleFares, hubCopy, routeGroups } from "../../lib/transfers/transferHub";
import { SITE_URL, getRequestLocale, buildLocalizedMetadata } from "../../lib/siteConfig";
import { loadTransferPrices } from "../../lib/server/cachedData";
import "./transfers.css";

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
  const faqSeason = seasonOf();
  const faqs = copy.faqs(exampleFares(lang));
  // The question about skis comes first in winter.
  if (faqSeason === "winter") faqs.unshift(...faqs.splice(SKI_FAQ, 1));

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
        mainEntity: [copy.seasonFaqs[faqSeason], ...faqs].map((faq) => ({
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
      <TransfersClient heroImage={headerPhoto("transfersHub")} whyPhoto={whyPhoto()}
        prices={prices}
        afterPerks={
          <TransferQuestions key="faq" faqs={faqs} season={faqSeason} photos={SEASON_PHOTOS} copy={copy} lang={lang} />
        }
      >
        <RoutePrices key="routes" groups={groups} photos={farePhotos()} copy={copy} lang={lang} seasonText={season ? seasonNote(season, lang) : null} />
      </TransfersClient>
    </>
  );
}
