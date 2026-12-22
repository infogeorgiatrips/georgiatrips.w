/**
 * The owner's seasonal transfer prices: the answers to the seasonal price
 * questionnaire (TRANSFER_SEASONAL_PRICES_ANSWERS.json, exported 2026-12-21).
 * These are the site's default prices (seasonalPrices.js) until the owner
 * saves other ones in the admin panel; they replace the first questionnaire's
 * route prices (2026-12-19) everywhere.
 *
 * GEL per vehicle, one way, the same in both directions. Every route has four
 * rows, one per season: winter (Dec–Feb), spring (Mar–May), summer (Jun–Aug),
 * autumn (Sep–Nov); each row is [sedan, minivan, 4x4 SUV, Sprinter].
 * null = no price (a manager answers for that vehicle).
 *
 * Routes the owner marked "the same as …" carry the prices of that route:
 *   Tbilisi → X                      = Tbilisi Airport → X
 *   Kutaisi Airport → Batumi         = Batumi → Kutaisi
 *   Kutaisi Airport → Tbilisi / TBS  = Tbilisi Airport → Kutaisi
 *
 * No imports: the public calculator and the tests load this file.
 */

export const SEASONAL_PRICE_LIST_VERSION = "seasonal-questionnaire-2026-12-21";

const same = (row) => [row, row, row, row];

// Rides inside Batumi.
export const SEASONAL_CITY_PRICES = [[50, 70, 120, 130], [50, 80, 100, 150], [60, 100, 120, 150], [50, 80, 100, 150]];

// Route pages (routePages.js slugs).
export const SEASONAL_ROUTE_PRICES = {
  "batumi-airport-to-batumi": [[50, 70, 120, 130], [50, 80, 100, 150], [60, 100, 120, 150], [50, 80, 100, 150]],
  "batumi-to-tbilisi": [[450, 600, 700, 1100], [500, 650, 700, 1200], [550, 700, 750, 1300], [500, 650, 700, 1200]],
  "batumi-to-tbilisi-airport": [[450, 600, 700, 1100], [500, 650, 700, 1200], [550, 700, 750, 1300], [500, 650, 700, 1200]],
  "batumi-to-kutaisi-airport": [[250, 300, 400, 450], [250, 300, 350, 450], [300, 350, 400, 600], [250, 300, 350, 450]],
  "batumi-to-kutaisi": [[250, 300, 400, 450], [250, 300, 350, 450], [300, 350, 400, 600], [250, 300, 350, 450]],
  "batumi-to-gudauri": [[600, 700, 850, 1000], [600, 700, 800, 1000], [600, 700, 800, 1000], [600, 700, 800, 1000]],
  "batumi-to-kazbegi": [[700, 800, 1000, 1200], [700, 800, 1000, 1200], [700, 800, 950, 1200], [700, 800, 950, 1200]],
  "batumi-to-borjomi": [[400, 450, 700, 800], [400, 450, 700, 800], [450, 550, 700, 900], [400, 450, 700, 800]],
  "batumi-to-bakuriani": [[450, 500, 750, 850], [400, 450, 700, 800], [500, 600, 750, 950], [400, 450, 700, 800]],
  "batumi-to-mestia": same([600, 700, 800, 1000]),
  "batumi-to-martvili": [[300, 400, 450, 600], [300, 400, 450, 600], [350, 450, 500, 650], [300, 400, 450, 600]],
  "batumi-to-kobuleti": [[100, 150, 200, 300], [150, 200, 250, 400], [150, 200, 250, 400], [100, 150, 200, 300]],
  "batumi-to-ureki-shekvetili": same([200, 250, 300, 500]),
  "batumi-to-sarpi-border": same([80, 120, 150, 200]),

  "kutaisi-airport-to-batumi": [[250, 300, 400, 450], [250, 300, 350, 450], [300, 350, 400, 600], [250, 300, 350, 450]],
  "kutaisi-airport-to-tbilisi": [[350, 450, 500, 700], [350, 450, 500, 700], [400, 500, 500, 800], [350, 450, 500, 700]],
  "kutaisi-airport-to-kutaisi": same([120, 150, 200, 300]),
  "kutaisi-airport-to-mestia": same([450, 600, 650, 900]),
  "kutaisi-airport-to-bakuriani": [[350, 500, 550, 750], [350, 500, 550, 750], [350, 500, 550, 850], [350, 500, 550, 750]],

  "tbilisi-airport-to-tbilisi": same([100, 150, 180, 250]),
  "tbilisi-airport-to-batumi": [[450, 600, 700, 1100], [500, 650, 700, 1200], [550, 700, 750, 1300], [500, 650, 700, 1200]],
  "tbilisi-airport-to-gudauri": [[250, 350, 550, 700], [250, 300, 500, 700], [270, 400, 500, 700], [250, 300, 500, 700]],
  // Summer Sprinter was written as 758 (kept as given).
  "tbilisi-airport-to-kazbegi": [[300, 400, 600, 750], [300, 350, 550, 750], [320, 450, 550, 758], [300, 350, 550, 750]],
  "tbilisi-to-gudauri": [[250, 350, 550, 700], [250, 300, 500, 700], [270, 400, 500, 700], [250, 300, 500, 700]],
  "tbilisi-to-kazbegi": [[300, 400, 600, 750], [300, 350, 550, 750], [320, 450, 550, 758], [300, 350, 550, 750]],
  // Only the sedan was given (300, the same as Telavi); minivan, SUV and
  // Sprinter follow the Telavi route, the other Kakheti trip in the answers.
  "tbilisi-to-sighnaghi": same([300, 400, 400, 700]),
  "tbilisi-to-borjomi": [[300, 450, 500, 750], [300, 450, 450, 750], [300, 450, 450, 750], [300, 450, 450, 750]],
  "tbilisi-to-bakuriani": [[350, 500, 550, 800], [350, 500, 500, 800], [350, 500, 500, 800], [350, 500, 500, 800]],

  "kutaisi-airport-to-gudauri": [[550, 650, 700, 900], [550, 650, 700, 900], [550, 650, 700, 1000], [550, 650, 700, 900]],
  "kutaisi-airport-to-kazbegi": [[600, 700, 750, 1000], [600, 700, 750, 1000], [600, 700, 750, 1100], [600, 700, 750, 1000]],
  "kutaisi-airport-to-borjomi": [[300, 450, 500, 700], [300, 450, 500, 700], [300, 450, 500, 800], [300, 450, 500, 700]],
  "tbilisi-airport-to-bakuriani": [[350, 500, 550, 800], [350, 500, 500, 800], [350, 500, 500, 800], [350, 500, 500, 800]],
  "tbilisi-to-kutaisi": [[350, 450, 500, 700], [350, 450, 500, 700], [400, 500, 500, 800], [350, 450, 500, 700]],
  "tbilisi-to-telavi": same([300, 400, 400, 700]),
  "tbilisi-to-mestia": [[650, 800, 900, 1500], [650, 800, 800, 1500], [700, 850, 800, 1500], [650, 800, 800, 1500]],
};

// Main routes without a route page (shown in the admin panel as added routes).
export const SEASONAL_EXTRA_PRICES = [
  { from: "tbilisi_airport", to: "kutaisi_city", seasons: [[350, 450, 500, 700], [350, 450, 500, 700], [400, 500, 500, 800], [350, 450, 500, 700]] },
  { from: "tbilisi_airport", to: "borjomi", seasons: [[300, 450, 500, 750], [300, 450, 450, 750], [300, 450, 450, 750], [300, 450, 450, 750]] },
  { from: "tbilisi_airport", to: "sighnaghi", seasons: same([300, 400, 400, 700]) },
  { from: "tbilisi_airport", to: "telavi", seasons: same([300, 400, 400, 700]) },
  { from: "tbilisi_airport", to: "mestia", seasons: [[650, 800, 900, 1500], [650, 800, 800, 1500], [700, 850, 800, 1500], [650, 800, 800, 1500]] },
  { from: "kutaisi_airport", to: "tbilisi_airport", seasons: [[350, 450, 500, 700], [350, 450, 500, 700], [400, 500, 500, 800], [350, 450, 500, 700]] },
];

// The owner's rules (questionnaire section R), in seasonalPrices.normalizeRules shape.
export const SEASONAL_DEFAULT_RULES = {
  // R01: Tbilisi 15 km, Kutaisi 10 km, Batumi 7 km from the centre count as the city.
  cityRadiusKm: { tbilisi_city: 15, kutaisi_city: 10, batumi_city: 7 },
  // R02: not applicable (no per-km charge outside the city).
  // R03
  minFare: { sedan: 50, minivan: 80, jeep: 100, sprinter: 150 },
  // R04, R05: 10% off a same-day return trip; waiting during it is free.
  returnDiscountPct: 10,
  returnWaitingFree: true,
  // R08
  holidays: "Same prices on holidays as on any other day (no holiday surcharge).",
  // R09
  bigGroup: "manager",
  // R10, R11
  aiConfirm: "always",
};
