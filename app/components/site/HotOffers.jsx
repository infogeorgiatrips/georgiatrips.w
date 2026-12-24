import OfferTicket from "./OfferTicket";
import "../../styles/offer-ticket.css";

// Hot offers on the homepage, as tickets. Laid out so a short list never
// leaves empty cells (rules in offer-ticket.css, by data-count):
//   1 tour   -> one wide ticket
//   2 tours  -> two tickets, half the width each
//   3 / 6    -> three per row
//   4        -> two per row
//   5        -> two on top, three below
// On two-column widths an odd count makes the first ticket a wide one.
export default function HotOffers({ tours = [], lang, t }) {
  const count = tours.length;
  if (!count) return null;

  return (
    <div className="gt-tours-wrap">
      <div className="gt-hot-grid" data-count={count} data-odd={count % 2 ? "" : undefined} data-reveal-group="">
        {tours.map((tour) => (
          <div key={tour.id} className="gt-hot-cell">
            <OfferTicket
              tour={tour}
              lang={lang}
              t={t}
              sizes={count === 1 ? "(max-width: 1150px) 100vw, 450px" : "(max-width: 700px) 100vw, 640px"}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
