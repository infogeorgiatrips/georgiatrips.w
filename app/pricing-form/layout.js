import { BASE_METADATA, NOINDEX_ROBOTS } from "../lib/baseMetadata";
import SiteDocument from "../components/site/SiteDocument";

export { viewport } from "../lib/baseMetadata";

export const metadata = {
  ...BASE_METADATA,
  title: "ტრანსფერის ფასების კითხვარი | GeorgiaTrips",
  robots: NOINDEX_ROBOTS,
};

// Root layout for the pricing questionnaire: Georgian only, never indexed.
export default function PricingFormLayout({ children }) {
  return <SiteDocument lang="ka">{children}</SiteDocument>;
}
