import { notFound } from "next/navigation";
import { jsonLdHtml } from "../lib/jsonLd";
import { SUPPORTED_LANGUAGES } from "../lib/i18n/locale";
import { SITE_URL, buildLocalizedMetadata } from "../lib/siteConfig";
import { BASE_METADATA } from "../lib/baseMetadata";
import SiteDocument from "../components/site/SiteDocument";

export { viewport } from "../lib/baseMetadata";

// This is the root layout for all public pages (there is no app/layout.js), so
// the <html lang> comes straight from the URL without reading request headers
// or cookies. That keeps these pages statically rendered and CDN-cacheable;
// cached data is refreshed on demand via /api/admin/revalidate whenever the
// admin saves something, so there is no timed rebuild at all: hourly rebuilds
// of ~950 pages used 4x the Vercel plan's ISR writes (2026-11), and even daily
// ones still went over the quota (254K/200K, 2026-12). Every page needs to be
// rebuilt only after a save (revalidate API) or a new deployment.
export const revalidate = false;
import { SOCIAL_PROFILES, EMAIL } from "../lib/shared";
import { COMPANY_PROFILE } from "../lib/companyProfile";

// Plain-string titles (not { default, template }): title is a top-level
// metadata key, so a { default, template } object here would fully replace
// the root layout's title object per Next's shallow-merge rules, and
// buildLocalizedMetadata reuses the same string for openGraph.title/
// twitter.title, which only accept strings — not the {default,template}
// shape.
const HOME_COPY = {
  ka: {
    title: "ტურები და ტრანსფერები საქართველოში | GeorgiaTrips",
    description:
      "ერთდღიანი და ინდივიდუალური ტურები, აეროპორტის ტრანსფერი მთელ საქართველოში ბათუმელი გუნდისგან. მკაფიო ფასები, გადახდა ტურის დღეს, WhatsApp 24/7.",
  },
  en: {
    title: "Georgia Tours, Day Trips & Private Transfers | GeorgiaTrips",
    description:
      "Day tours, private trips and airport transfers in Georgia (Caucasus) with a local team in Batumi. Clear prices, pay on the day, WhatsApp support 24/7.",
  },
  ru: {
    title: "Туры и экскурсии по Грузии, трансферы | GeorgiaTrips",
    description:
      "Экскурсии на один день, индивидуальные туры и трансферы из аэропорта по Грузии от местной команды из Батуми. Понятные цены, оплата в день тура.",
  },
  tr: {
    title: "Gürcistan Turları, Günübirlik Geziler ve Transfer | GeorgiaTrips",
    description:
      "Batumlu yerel ekiple Gürcistan'da günübirlik turlar, özel geziler ve havalimanı transferi. Net fiyatlar, ödeme tur günü, 7/24 WhatsApp desteği.",
  },
  ar: {
    title: "جولات سياحية في جورجيا وتوصيل من المطار | GeorgiaTrips",
    description:
      "جولات يومية وخاصة وتوصيل من المطار في جورجيا مع فريق محلي في باتومي. أسعار واضحة والدفع يوم الجولة ودعم واتساب على مدار الساعة.",
  },
};

export const dynamicParams = false;

export function generateStaticParams() {
  return SUPPORTED_LANGUAGES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const copy = HOME_COPY[locale] || HOME_COPY.ka;

  return {
    ...BASE_METADATA,
    ...buildLocalizedMetadata({
      path: "/",
      lang: locale,
      title: copy.title,
      description: copy.description,
      image: "/hero.webp",
    }),
  };
}

// Site-wide entities only. FAQPage markup lives on the homepage, next to the
// visible FAQ it describes (Google requires FAQ markup to match on-page Q&A).
function buildStructuredData(lang = "ka") {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["TravelAgency", "Organization"],
        "@id": `${SITE_URL}/#organization`,
        name: "GeorgiaTrips",
        ...(COMPANY_PROFILE.legalName ? { legalName: COMPANY_PROFILE.legalName } : {}),
        ...(COMPANY_PROFILE.foundedYear ? { foundingDate: String(COMPANY_PROFILE.foundedYear) } : {}),
        ...(COMPANY_PROFILE.registrationId ? { taxID: COMPANY_PROFILE.registrationId } : {}),
        // Both spellings are used in the wild (the site's own hero reads
        // "Georgia Trips"), so Google can resolve either to this entity.
        alternateName: ["Georgia Trips", "georgiatrips.ge"],
        url: SITE_URL,
        logo: `${SITE_URL}/logo.png`,
        image: `${SITE_URL}/hero.webp`,
        description: "Batumi-based tour and transfer company: group and private day tours across Adjara and West Georgia, multi-day trips on request, and private transfers from Batumi, Kutaisi and Tbilisi airports. Free booking request, payment on the day.",
        telephone: "+995504220020",
        email: EMAIL,
        priceRange: "$$",
        currenciesAccepted: "GEL, USD, EUR",
        // Bookings are requests paid on the day; there is no online payment.
        paymentAccepted: "Cash",
        // NOTE: a fabricated aggregateRating (4.9 / 128 reviews) previously lived
        // here with no real Review data behind it — a structured-data spam risk
        // per Google's guidelines. Removed. Re-add only once wired to genuine,
        // on-page-visible review data.
        areaServed: [
          { "@type": "Country", name: "Georgia" },
          { "@type": "AdministrativeArea", name: "Adjara" },
          { "@type": "City", name: "Batumi" },
          { "@type": "City", name: "Tbilisi" },
          { "@type": "City", name: "Kutaisi" },
        ],
        address: {
          "@type": "PostalAddress",
          // Matches the Google Business Profile listing exactly (27 Kutaisi St,
          // Batumi 6010) so both describe the same entity.
          streetAddress: "27 Kutaisi Street",
          addressLocality: "Batumi",
          addressRegion: "Adjara",
          postalCode: "6010",
          addressCountry: "GE",
        },
        hasMap: COMPANY_PROFILE.googleMapsUrl,
        sameAs: SOCIAL_PROFILES,
        // The languages the site and the team actually operate in.
        knowsLanguage: ["en", "ka", "ru", "tr", "ar"],
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer service",
          telephone: "+995504220020",
          email: EMAIL,
          availableLanguage: ["English", "Georgian", "Russian", "Turkish", "Arabic"],
          areaServed: "GE",
        },
        openingHoursSpecification: {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
          opens: "00:00",
          closes: "23:59",
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: "GeorgiaTrips",
        alternateName: "Georgia Trips",
        publisher: {
          "@id": `${SITE_URL}/#organization`,
        },
        creator: {
          "@type": "Person",
          "@id": "https://www.instagram.com/lominadzee10/#person",
          name: "Manuchar Lominadze",
          url: "https://www.instagram.com/lominadzee10/",
          sameAs: ["https://www.instagram.com/lominadzee10/"],
          jobTitle: "Lead Full-Stack Web Developer & UI/UX Designer",
        },
        inLanguage: SUPPORTED_LANGUAGES,
      },
      {
        "@type": "Person",
        "@id": "https://www.instagram.com/lominadzee10/#person",
        name: "Manuchar Lominadze",
        url: "https://www.instagram.com/lominadzee10/",
        sameAs: ["https://www.instagram.com/lominadzee10/"],
        jobTitle: "Lead Full-Stack Web Developer & UI/UX Designer",
        knowsAbout: ["Full-Stack Web Development", "Next.js", "React", "UI/UX Engineering", "Search Engine Optimization (SEO)"],
      },
    ],
  };
}

export default async function LocaleLayout({ children, params }) {
  const { locale } = await params;

  if (!SUPPORTED_LANGUAGES.includes(locale)) {
    notFound();
  }

  const jsonLd = buildStructuredData(locale);

  return (
    <SiteDocument lang={locale}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
      />
      {children}
    </SiteDocument>
  );
}
