import Navbar from "../Navbar";
import { jsonLdHtml } from "../../lib/jsonLd";
import Footer from "../Footer";
import "../../landing.css";

// Site chrome for the SEO landing pages. Without it those pages were dead
// ends: no menu, no footer, no path to the tours or the booking form.
export default function LandingShell({ active = "tours", jsonLd, children }) {
  return (
    <>
      <Navbar active={active} />
      <main className="landing-container">
        {jsonLd ? (
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(jsonLd)} />
        ) : null}
        {children}
      </main>
      <Footer />
    </>
  );
}
