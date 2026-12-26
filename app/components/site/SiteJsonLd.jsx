"use client";

// The company and website description for search engines, on every public page.
// A client component on purpose: a server component's markup is written into
// the page twice (the HTML and React's data), and Vercel bills each page read
// by size. The HTML search engines read is the same either way.
import { jsonLdHtml } from "../../lib/jsonLd";
import { SUPPORTED_LANGUAGES } from "../../lib/i18n/locale";
import { SITE_URL } from "../../lib/siteConfig";
import { SOCIAL_PROFILES, EMAIL } from "../../lib/shared";
import { COMPANY_PROFILE } from "../../lib/companyProfile";

// Site-wide entities only. FAQPage markup lives on the homepage, next to the
// visible FAQ it describes (Google requires FAQ markup to match on-page Q&A).
const SITE_GRAPH = {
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

export default function SiteJsonLd() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(SITE_GRAPH)} />;
}
