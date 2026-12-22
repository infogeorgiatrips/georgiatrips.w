/**
 * The owner's transfer rules and the text helpers for them. The route prices
 * themselves are seasonal: seasonalPriceList.js (the seasonal questionnaire,
 * 2026-12-21) as defaults, the admin panel's table when saved
 * (seasonalPrices.js). The first questionnaire's route prices
 * (TRANSFER_PRICING_ANSWERS.json, 2026-12-19) are no longer used; its
 * general rules below still apply where the seasonal one did not change them.
 *
 * Prices are in GEL per vehicle, the same in both directions, 24/7 (no night
 * surcharge), and nothing is added to them (questionnaire C05).
 *
 * No imports: the tests and both assistants load this file.
 */

export const PRICE_LIST_VERSION = "seasonal-questionnaire-2026-12-21";

// Places the assistant never prices itself (questionnaire B11, C06, A41).
export const OPERATOR_ONLY_AREAS = ["Tusheti", "Omalo", "Pshavi", "Khevsureti", "Shatili"];
export const NOT_SERVED_AREAS = ["Abkhazia", "Sokhumi", "Tskhinvali (South Ossetia)"];

// The owner's rules, as the assistant may tell them to a customer. Only
// answered questionnaire items; amounts here are allowed in replies.
export const TRANSFER_RULES = [
  "Prices are fixed per vehicle (not per person), in Georgian lari, the same in both directions and the same 24/7: no night surcharge. Nothing is added to a listed route price.",
  "Included in the price: the car, a professional driver, parking fees, drinking water, Wi-Fi, wet wipes. Anything beyond that is extra.",
  "Free waiting: 45 minutes at the airport, counted from the actual landing (flight delays are tracked); 15 minutes at any other address. Longer waiting is paid; the team gives the amount.",
  "Short stops on the way are free. An extra stop costs 25 ₾; a detour off the route is priced by the team (by distance and road).",
  "Luggage: a standard bag is 15–25 kg; hand luggage is not counted. Large or special luggage (skis, snowboard, bike, wheelchair) and pets are welcome for an extra fee that the team confirms. A sedan fits 3 passengers with 3 large bags.",
  "Child seats are available free of charge.",
  "Airport → city prices cover the city itself; a pickup or drop-off outside the city or outside the Batumi zone costs extra, and the team confirms the amount.",
  "A return trip on another day, multi-day trips and group or corporate discounts: the team sends the price. Do not calculate them. (A same-day return trip: see the owner's rules.)",
  "Holidays: the same prices as on any other day.",
  "Booking: at least 2 hours before pickup; in high season book at least 1 day ahead.",
  "Payment: cash to the driver or bank transfer, on the day. No prepayment or deposit.",
  "Cancellation less than 12 hours before pickup costs 30% of the price.",
  "Changing the number of passengers can change the vehicle and the price.",
  "If the group does not fit one vehicle, a manager decides: two cars or a bigger one, and the price.",
  "Bad weather or closed roads: the trip is moved or the price agreed between the team and the customer. Road conditions are checked the day before.",
  "Fleet: about 40 cars (own and partner), models 2019–2026, all with air conditioning; 4x4 cars with winter equipment for the mountains.",
];

const VEHICLE_ORDER = ["sedan", "minivan", "jeep", "sprinter"];
const DEFAULT_LABELS = { sedan: "sedan (up to 3 passengers)", minivan: "minivan (up to 5 passengers)", jeep: "4x4 SUV", sprinter: "Sprinter minibus" };

/** "sedan 500 ₾, minivan 650 ₾ (7–8 people: 800 ₾), …" for one route. */
export function routeFaresText(prices, labels = DEFAULT_LABELS) {
  const parts = [];
  for (const key of VEHICLE_ORDER) {
    const label = labels[key] || key;
    if (prices[key] == null) {
      parts.push(`${label}: price from a manager`);
      continue;
    }
    let part = `${label} ${prices[key]} ₾`;
    if (key === "minivan" && prices.minivan7 != null) part += ` (7–8 passengers: ${prices.minivan7} ₾)`;
    parts.push(part);
  }
  return parts.join(", ");
}

/** The rules as one text block for a prompt. `cityPrices`: the Batumi city fares to state (this season's). */
export function transferRulesText(cityPrices = null) {
  return [
    "## Transfer price rules (from the owner's price list)",
    ...TRANSFER_RULES.map((r) => `- ${r}`),
    ...(cityPrices ? [`- Rides inside Batumi: ${routeFaresText(cityPrices)}.`] : []),
    `- Never give a price yourself for ${OPERATOR_ONLY_AREAS.join(", ")}: prices there change and in winter the roads close; a manager answers (needsOperator).`,
    `- Not served: ${NOT_SERVED_AREAS.join(", ")}. Crossing a border (Turkey, Armenia, Azerbaijan): a manager answers; we drive to the border (e.g. Sarpi).`,
    "- A route that is not listed: if the data has an estimate for it (\"Transfer prices for the places named in this chat\"), give that estimate as an approximate price and say the team confirms the final price (needsOperator). With no estimate: never work one out yourself; say a manager will send the exact price (needsOperator).",
    "- For a total over 500 ₾ say the team confirms the final price.",
  ].join("\n");
}
