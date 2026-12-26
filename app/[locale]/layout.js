import { notFound } from "next/navigation";
import { SUPPORTED_LANGUAGES } from "../lib/i18n/locale";
import { SITE_URL, buildLocalizedMetadata } from "../lib/siteConfig";
import { BASE_METADATA } from "../lib/baseMetadata";
import SiteDocument from "../components/site/SiteDocument";
import SiteJsonLd from "../components/site/SiteJsonLd";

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

export default async function LocaleLayout({ children, params }) {
  const { locale } = await params;

  if (!SUPPORTED_LANGUAGES.includes(locale)) {
    notFound();
  }

  return (
    <SiteDocument lang={locale}>
      <SiteJsonLd />
      {children}
    </SiteDocument>
  );
}
