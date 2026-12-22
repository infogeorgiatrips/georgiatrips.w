/**
 * GeorgiaTrips Smart Transfer & Route Calculator
 *
 * Locations and known road distances. Prices: ./transferQuote.js, from the
 * owner's price list (./priceList.js).
 */

import { VEHICLES } from "../vehicles";

export const TRANSFER_VEHICLES = VEHICLES;

export const TRANSFER_LOCATIONS = [
  // AIRPORTS
  {
    id: "batumi_airport",
    category: "airport",
    icon: "✈️",
    lat: 41.6103,
    lng: 41.5997,
    names: {
      ka: "ბათუმის აეროპორტი (BUS)",
      en: "Batumi Airport (BUS)",
      ru: "Аэропорт Батуми (BUS)",
      tr: "Batum Havalimanı (BUS)",
      ar: "مطار باتومي (BUS)",
    },
  },
  {
    id: "tbilisi_airport",
    category: "airport",
    icon: "✈️",
    lat: 41.6692,
    lng: 44.9547,
    names: {
      ka: "თბილისის აეროპორტი (TBS)",
      en: "Tbilisi Airport (TBS)",
      ru: "Аэропорт Тбилиси (TBS)",
      tr: "Tiflis Havalimanı (TBS)",
      ar: "مطار تبليسي (TBS)",
    },
  },
  {
    id: "kutaisi_airport",
    category: "airport",
    icon: "✈️",
    lat: 42.1764,
    lng: 42.4828,
    names: {
      ka: "ქუთაისის აეროპორტი (KUT)",
      en: "Kutaisi Airport (KUT)",
      ru: "Аэропорт Кутаиси (KUT)",
      tr: "Kutaisi Havalimanı (KUT)",
      ar: "مطار كوتايسي (KUT)",
    },
  },

  // MAJOR CITIES & RESORTS
  {
    id: "tbilisi_city",
    category: "city",
    icon: "🏙️",
    lat: 41.7151,
    lng: 44.8271,
    names: {
      ka: "თბილისი",
      en: "Tbilisi",
      ru: "Тбилиси",
      tr: "Tiflis",
      ar: "تبليسي",
    },
  },
  {
    id: "batumi_city",
    category: "city",
    icon: "🌊",
    lat: 41.6168,
    lng: 41.6367,
    names: {
      ka: "ბათუმი",
      en: "Batumi",
      ru: "Батуми",
      tr: "Batum",
      ar: "باتومي",
    },
  },
  {
    id: "kutaisi_city",
    category: "city",
    icon: "🏛️",
    lat: 42.2679,
    lng: 42.7180,
    names: {
      ka: "ქუთაისი",
      en: "Kutaisi",
      ru: "Кутаиси",
      tr: "Kutaisi",
      ar: "كوتايسي",
    },
  },
  {
    id: "gudauri",
    category: "resort",
    icon: "⛷️",
    lat: 42.4776,
    lng: 44.4758,
    names: {
      ka: "გუდაური",
      en: "Gudauri",
      ru: "Гудаури",
      tr: "Gudauri",
      ar: "غوداوري",
    },
  },
  {
    id: "kazbegi",
    category: "resort",
    icon: "🏔️",
    lat: 42.6567,
    lng: 44.6417,
    names: {
      ka: "ყაზბეგი (სტეფანწმინდა)",
      en: "Kazbegi (Stepantsminda)",
      ru: "Казбеги (Степанцминда)",
      tr: "Kazbegi (Stepantsminda)",
      ar: "كازبيجي (ستيبانتسميندا)",
    },
  },
  {
    id: "borjomi",
    category: "resort",
    icon: "🌲",
    lat: 41.8389,
    lng: 43.3792,
    names: {
      ka: "ბორჯომი",
      en: "Borjomi",
      ru: "Боржоми",
      tr: "Borjomi",
      ar: "بورجومي",
    },
  },
  {
    id: "bakuriani",
    category: "resort",
    icon: "❄️",
    lat: 41.7500,
    lng: 43.5333,
    names: {
      ka: "ბაკურიანი",
      en: "Bakuriani",
      ru: "Бакуриани",
      tr: "Bakuriani",
      ar: "باكورياني",
    },
  },
  {
    id: "mestia",
    category: "resort",
    icon: "🏔️",
    lat: 43.0442,
    lng: 42.7275,
    names: {
      ka: "მესტია (სვანეთი)",
      en: "Mestia (Svaneti)",
      ru: "Местия (Сванетия)",
      tr: "Mestia (Svaneti)",
      ar: "ميستيا (سفانيتي)",
    },
  },
  {
    id: "kobuleti",
    category: "coastal",
    icon: "🏖️",
    lat: 41.8214,
    lng: 41.7753,
    names: {
      ka: "ქობულეთი",
      en: "Kobuleti",
      ru: "Кобулети",
      tr: "Kobuleti",
      ar: "كوبوليتي",
    },
  },
  {
    id: "shekvetili",
    category: "coastal",
    icon: "🌊",
    lat: 41.9214,
    lng: 41.7644,
    names: {
      ka: "შეკვეთილი / ურეკი",
      en: "Shekvetili / Ureki",
      ru: "Шекветили / Уреки",
      tr: "Şekvetili / Ureki",
      ar: "شيكفيتيلي / أوريكي",
    },
  },
  {
    id: "sighnaghi",
    category: "region",
    icon: "🍷",
    lat: 41.6214,
    lng: 45.9214,
    names: {
      ka: "სიღნაღი (კახეთი)",
      en: "Sighnaghi (Kakheti)",
      ru: "Сигнахи (Кахетия)",
      tr: "Sighnaghi (Kaheti)",
      ar: "سيغناغي (كاخيتي)",
    },
  },
  {
    id: "telavi",
    category: "region",
    icon: "🍇",
    lat: 41.9198,
    lng: 45.4731,
    names: {
      ka: "თელავი",
      en: "Telavi",
      ru: "Телави",
      tr: "Telavi",
      ar: "تيلافي",
    },
  },
  {
    id: "akhaltsikhe",
    category: "region",
    icon: "🏰",
    lat: 41.6394,
    lng: 42.9839,
    names: {
      ka: "ახალციხე (რაბათი)",
      en: "Akhaltsikhe (Rabati)",
      ru: "Ахалцихе (Рабат)",
      tr: "Ahıska (Rabati)",
      ar: "أخالتسيخي",
    },
  },
  {
    id: "martvili",
    category: "nature",
    icon: "🏞️",
    lat: 42.4144,
    lng: 42.3789,
    names: {
      ka: "მარტვილის კანიონი",
      en: "Martvili Canyon",
      ru: "Каньон Мартвили",
      tr: "Martvili Kanyonu",
      ar: "مارتفيلي كانيون",
    },
  },
  {
    id: "sarpi",
    category: "coastal",
    icon: "🛂",
    lat: 41.5214,
    lng: 41.5514,
    names: {
      ka: "სარფი (საზღვარი)",
      en: "Sarpi (Border)",
      ru: "Сарпи (Граница)",
      tr: "Sarp (Sınır)",
      ar: "ساربي (الحدود)",
    },
  },
];

export const LOCATION_BY_ID = Object.fromEntries(TRANSFER_LOCATIONS.map((l) => [l.id, l]));

// Transfers start only from the three airports and the three main cities.
export const PICKUP_LOCATION_IDS = [
  "batumi_airport",
  "tbilisi_airport",
  "kutaisi_airport",
  "tbilisi_city",
  "batumi_city",
  "kutaisi_city",
];

/**
 * Exact Highway / Road Driving Distances (in KM) & Standard Driving Times (in Minutes)
 * Key: "locationA_id:locationB_id" (alphabetical order)
 */
const EXACT_ROUTES = {
  // BATUMI AIRPORT
  "batumi_airport:batumi_city": { km: 8, mins: 15 },
  "batumi_airport:kobuleti": { km: 38, mins: 45 },
  "batumi_airport:shekvetili": { km: 52, mins: 55 },
  "batumi_airport:sarpi": { km: 15, mins: 25 },
  "batumi_airport:kutaisi_airport": { km: 135, mins: 120 },
  "batumi_airport:kutaisi_city": { km: 155, mins: 140 },
  "batumi_airport:tbilisi_city": { km: 380, mins: 330 },
  "batumi_airport:tbilisi_airport": { km: 395, mins: 350 },
  "batumi_airport:gudauri": { km: 495, mins: 420 },
  "batumi_airport:kazbegi": { km: 530, mins: 450 },
  "batumi_airport:borjomi": { km: 235, mins: 210 },
  "batumi_airport:bakuriani": { km: 265, mins: 240 },
  "batumi_airport:mestia": { km: 268, mins: 300 },
  "batumi_airport:martvili": { km: 150, mins: 140 },

  // TBILISI AIRPORT
  "tbilisi_airport:tbilisi_city": { km: 18, mins: 25 },
  "tbilisi_airport:gudauri": { km: 135, mins: 130 },
  "tbilisi_airport:kazbegi": { km: 170, mins: 165 },
  "tbilisi_airport:borjomi": { km: 175, mins: 150 },
  "tbilisi_airport:bakuriani": { km: 200, mins: 175 },
  "tbilisi_airport:kutaisi_city": { km: 245, mins: 200 },
  "tbilisi_airport:kutaisi_airport": { km: 260, mins: 210 },
  "tbilisi_airport:batumi_city": { km: 390, mins: 340 },
  "tbilisi_airport:sighnaghi": { km: 95, mins: 80 },
  "tbilisi_airport:telavi": { km: 85, mins: 75 },
  "tbilisi_airport:akhaltsikhe": { km: 220, mins: 190 },
  "mestia:tbilisi_airport": { km: 480, mins: 490 },

  // KUTAISI AIRPORT
  "batumi_city:kutaisi_airport": { km: 140, mins: 120 },
  "kobuleti:kutaisi_airport": { km: 105, mins: 90 },
  "kutaisi_airport:kutaisi_city": { km: 22, mins: 25 },
  "kutaisi_airport:shekvetili": { km: 92, mins: 80 },
  "kutaisi_airport:tbilisi_city": { km: 245, mins: 200 },
  "gudauri:kutaisi_airport": { km: 360, mins: 310 },
  "kazbegi:kutaisi_airport": { km: 395, mins: 345 },
  "borjomi:kutaisi_airport": { km: 155, mins: 135 },
  "bakuriani:kutaisi_airport": { km: 185, mins: 160 },
  "kutaisi_airport:mestia": { km: 220, mins: 250 },
  "kutaisi_airport:martvili": { km: 45, mins: 45 },

  // TBILISI CITY
  "batumi_city:tbilisi_city": { km: 375, mins: 320 },
  "gudauri:tbilisi_city": { km: 120, mins: 110 },
  "kazbegi:tbilisi_city": { km: 155, mins: 150 },
  "borjomi:tbilisi_city": { km: 160, mins: 130 },
  "bakuriani:tbilisi_city": { km: 185, mins: 155 },
  "kutaisi_city:tbilisi_city": { km: 230, mins: 190 },
  "sighnaghi:tbilisi_city": { km: 110, mins: 95 },
  "telavi:tbilisi_city": { km: 95, mins: 85 },
  "akhaltsikhe:tbilisi_city": { km: 205, mins: 175 },
  "mestia:tbilisi_city": { km: 465, mins: 480 },
  "kobuleti:tbilisi_city": { km: 345, mins: 295 },
  "shekvetili:tbilisi_city": { km: 330, mins: 285 },

  // BATUMI CITY
  "batumi_city:kobuleti": { km: 30, mins: 35 },
  "batumi_city:shekvetili": { km: 45, mins: 45 },
  "batumi_city:sarpi": { km: 18, mins: 25 },
  "batumi_city:kutaisi_city": { km: 150, mins: 135 },
  "batumi_city:gudauri": { km: 490, mins: 410 },
  "batumi_city:kazbegi": { km: 525, mins: 440 },
  "batumi_city:borjomi": { km: 230, mins: 200 },
  "batumi_city:bakuriani": { km: 260, mins: 230 },
  "batumi_city:mestia": { km: 260, mins: 290 },
  "batumi_city:martvili": { km: 145, mins: 130 },
  // Over Khashuri: the short road over the Goderdzi pass is closed in winter.
  "akhaltsikhe:batumi_city": { km: 280, mins: 245 },

  // KUTAISI CITY
  "gudauri:kutaisi_city": { km: 345, mins: 295 },
  "kazbegi:kutaisi_city": { km: 380, mins: 330 },
  "borjomi:kutaisi_city": { km: 135, mins: 120 },
  "bakuriani:kutaisi_city": { km: 165, mins: 145 },
  "kutaisi_city:mestia": { km: 210, mins: 240 },
  "kutaisi_city:martvili": { km: 48, mins: 45 },
  "kobuleti:kutaisi_city": { km: 120, mins: 105 },

  // RESORT TO RESORT
  "gudauri:kazbegi": { km: 35, mins: 40 },
  "bakuriani:borjomi": { km: 30, mins: 35 },
  "sighnaghi:telavi": { km: 60, mins: 55 },

  // THE OTHER PAIRS (approximate, by the main roads). Without them the
  // straight-line guess crosses mountains: Gudauri → Mestia came out at 215 km.
  "batumi_airport:sighnaghi": { km: 490, mins: 430 },
  "batumi_airport:telavi": { km: 470, mins: 415 },
  "batumi_airport:akhaltsikhe": { km: 290, mins: 255 },
  "tbilisi_airport:kobuleti": { km: 360, mins: 315 },
  "tbilisi_airport:shekvetili": { km: 345, mins: 305 },
  "tbilisi_airport:martvili": { km: 300, mins: 250 },
  "tbilisi_airport:sarpi": { km: 408, mins: 365 },
  "kutaisi_airport:sighnaghi": { km: 350, mins: 295 },
  "kutaisi_airport:telavi": { km: 335, mins: 285 },
  "kutaisi_airport:akhaltsikhe": { km: 205, mins: 185 },
  "kutaisi_airport:sarpi": { km: 158, mins: 145 },
  "tbilisi_city:martvili": { km: 285, mins: 235 },
  "tbilisi_city:sarpi": { km: 393, mins: 345 },
  "batumi_city:sighnaghi": { km: 485, mins: 415 },
  "batumi_city:telavi": { km: 465, mins: 405 },
  "kutaisi_city:shekvetili": { km: 105, mins: 95 },
  "kutaisi_city:sighnaghi": { km: 335, mins: 285 },
  "kutaisi_city:telavi": { km: 320, mins: 275 },
  "kutaisi_city:akhaltsikhe": { km: 185, mins: 170 },
  "kutaisi_city:sarpi": { km: 168, mins: 160 },
  "gudauri:borjomi": { km: 215, mins: 190 },
  "gudauri:bakuriani": { km: 240, mins: 215 },
  "gudauri:mestia": { km: 550, mins: 530 },
  "gudauri:kobuleti": { km: 460, mins: 385 },
  "gudauri:shekvetili": { km: 445, mins: 375 },
  "gudauri:sighnaghi": { km: 230, mins: 205 },
  "gudauri:telavi": { km: 215, mins: 195 },
  "gudauri:akhaltsikhe": { km: 260, mins: 235 },
  "gudauri:martvili": { km: 395, mins: 340 },
  "gudauri:sarpi": { km: 508, mins: 435 },
  "kazbegi:borjomi": { km: 250, mins: 230 },
  "kazbegi:bakuriani": { km: 275, mins: 255 },
  "kazbegi:mestia": { km: 585, mins: 570 },
  "kazbegi:kobuleti": { km: 495, mins: 425 },
  "kazbegi:shekvetili": { km: 480, mins: 415 },
  "kazbegi:sighnaghi": { km: 265, mins: 245 },
  "kazbegi:telavi": { km: 250, mins: 235 },
  "kazbegi:akhaltsikhe": { km: 295, mins: 275 },
  "kazbegi:martvili": { km: 430, mins: 380 },
  "kazbegi:sarpi": { km: 543, mins: 475 },
  "borjomi:mestia": { km: 345, mins: 360 },
  "borjomi:kobuleti": { km: 200, mins: 175 },
  "borjomi:shekvetili": { km: 185, mins: 165 },
  "borjomi:sighnaghi": { km: 265, mins: 225 },
  "borjomi:telavi": { km: 250, mins: 215 },
  "borjomi:akhaltsikhe": { km: 50, mins: 50 },
  "borjomi:martvili": { km: 185, mins: 165 },
  "borjomi:sarpi": { km: 248, mins: 225 },
  "bakuriani:mestia": { km: 375, mins: 395 },
  "bakuriani:kobuleti": { km: 230, mins: 210 },
  "bakuriani:shekvetili": { km: 215, mins: 200 },
  "bakuriani:sighnaghi": { km: 295, mins: 260 },
  "bakuriani:telavi": { km: 280, mins: 250 },
  "bakuriani:akhaltsikhe": { km: 80, mins: 85 },
  "bakuriani:martvili": { km: 215, mins: 200 },
  "bakuriani:sarpi": { km: 278, mins: 260 },
  "mestia:kobuleti": { km: 230, mins: 255 },
  "mestia:shekvetili": { km: 215, mins: 240 },
  "mestia:sighnaghi": { km: 575, mins: 575 },
  "mestia:telavi": { km: 560, mins: 565 },
  "mestia:akhaltsikhe": { km: 395, mins: 410 },
  "mestia:martvili": { km: 175, mins: 205 },
  "mestia:sarpi": { km: 278, mins: 315 },
  "kobuleti:shekvetili": { km: 15, mins: 20 },
  "kobuleti:sighnaghi": { km: 455, mins: 390 },
  "kobuleti:telavi": { km: 440, mins: 380 },
  "kobuleti:akhaltsikhe": { km: 250, mins: 225 },
  "kobuleti:martvili": { km: 115, mins: 105 },
  "kobuleti:sarpi": { km: 48, mins: 60 },
  "shekvetili:sighnaghi": { km: 440, mins: 380 },
  "shekvetili:telavi": { km: 425, mins: 370 },
  "shekvetili:akhaltsikhe": { km: 235, mins: 215 },
  "shekvetili:martvili": { km: 100, mins: 90 },
  "shekvetili:sarpi": { km: 63, mins: 70 },
  "sighnaghi:akhaltsikhe": { km: 310, mins: 270 },
  "sighnaghi:martvili": { km: 395, mins: 330 },
  "sighnaghi:sarpi": { km: 503, mins: 440 },
  "telavi:akhaltsikhe": { km: 300, mins: 260 },
  "telavi:martvili": { km: 380, mins: 320 },
  "telavi:sarpi": { km: 483, mins: 430 },
  "akhaltsikhe:martvili": { km: 235, mins: 215 },
  "akhaltsikhe:sarpi": { km: 298, mins: 270 },
  "martvili:sarpi": { km: 163, mins: 155 },
};

// Some keys above are not in alphabetical order, so look up both directions.
function getExactRoute(idA, idB) {
  return EXACT_ROUTES[`${idA}:${idB}`] || EXACT_ROUTES[`${idB}:${idA}`] || null;
}

/**
 * Calculate Great-circle / Haversine distance in KM between two coordinates
 */
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// The known roads near both ends limit a straight-line guess: A → B cannot
// be much shorter or longer than X → Y when A is next to X and B next to Y.
// The lower limit only from places really close by: over a mountain ridge a
// short straight line is a long road.
const CLOSE_KM = 25;
// Upper Svaneti beyond Mestia (Ushguli): the only good road goes through Mestia.
const beyondMestia = (p) => p.id !== "mestia" && p.lat >= 42.85 && p.lat <= 43.1 && p.lng >= 42.78 && p.lng <= 43.3;
function boundByKnownRoads(a, b, guessKm) {
  if (beyondMestia(a) !== beyondMestia(b)) {
    const [inside, other] = beyondMestia(a) ? [a, b] : [b, a];
    const mestia = LOCATION_BY_ID.mestia;
    const toMestia = haversineDistance(inside.lat, inside.lng, mestia.lat, mestia.lng) * 1.6;
    return toMestia + (other.id === "mestia" ? 0 : estimateRouteDistance(mestia, other).distanceKm);
  }
  const near = (p) =>
    TRANSFER_LOCATIONS.map((l) => ({ id: l.id, km: p.id === l.id ? 0 : haversineDistance(p.lat, p.lng, l.lat, l.lng) * 1.38 }))
      .sort((x, y) => x.km - y.km)
      .slice(0, 4);
  const nearB = near(b);
  let lo = 0;
  let hi = Infinity;
  for (const x of near(a)) {
    for (const y of nearB) {
      const known = x.id === y.id ? 0 : getExactRoute(x.id, y.id)?.km;
      if (known == null) continue;
      if (x.km <= CLOSE_KM && y.km <= CLOSE_KM) lo = Math.max(lo, known - x.km - y.km);
      hi = Math.min(hi, known + x.km + y.km);
    }
  }
  return Math.max(10, Math.min(Math.max(guessKm, lo), Math.max(hi, lo)));
}

/**
 * Helper to match user string input to known locations
 */
export function findLocation(queryStr) {
  if (!queryStr || typeof queryStr !== "string") return null;
  const clean = queryStr.toLowerCase().trim();
  if (!clean) return null;

  // 1. Exact ID match
  const byId = TRANSFER_LOCATIONS.find((l) => l.id === clean);
  if (byId) return byId;

  // 2. Exact Name match across languages
  for (const loc of TRANSFER_LOCATIONS) {
    for (const val of Object.values(loc.names)) {
      if (val.toLowerCase() === clean) {
        return loc;
      }
    }
  }

  // 3. Substring match for common keywords
  if (clean.includes("batumi") || clean.includes("ბათუმ")) {
    if (clean.includes("airport") || clean.includes("აეროპორტ") || clean.includes("аэропорт") || clean.includes("bus")) {
      return TRANSFER_LOCATIONS.find((l) => l.id === "batumi_airport");
    }
    return TRANSFER_LOCATIONS.find((l) => l.id === "batumi_city");
  }
  if (clean.includes("tbilisi") || clean.includes("თბილის")) {
    if (clean.includes("airport") || clean.includes("აეროპორტ") || clean.includes("аэропорт") || clean.includes("tbs")) {
      return TRANSFER_LOCATIONS.find((l) => l.id === "tbilisi_airport");
    }
    return TRANSFER_LOCATIONS.find((l) => l.id === "tbilisi_city");
  }
  if (clean.includes("kutaisi") || clean.includes("ქუთაის")) {
    if (clean.includes("airport") || clean.includes("აეროპორტ") || clean.includes("аэропорт") || clean.includes("kut")) {
      return TRANSFER_LOCATIONS.find((l) => l.id === "kutaisi_airport");
    }
    return TRANSFER_LOCATIONS.find((l) => l.id === "kutaisi_city");
  }
  if (clean.includes("gudauri") || clean.includes("გუდაურ")) return TRANSFER_LOCATIONS.find((l) => l.id === "gudauri");
  if (clean.includes("kazbegi") || clean.includes("ყაზბეგ") || clean.includes("stepantsminda") || clean.includes("სტეფანწმინდ")) return TRANSFER_LOCATIONS.find((l) => l.id === "kazbegi");
  if (clean.includes("borjomi") || clean.includes("ბორჯომ")) return TRANSFER_LOCATIONS.find((l) => l.id === "borjomi");
  if (clean.includes("bakuriani") || clean.includes("ბაკურიან")) return TRANSFER_LOCATIONS.find((l) => l.id === "bakuriani");
  if (
    clean.includes("mestia") ||
    clean.includes("მესტი") ||
    clean.includes("svaneti") ||
    clean.includes("სვანეთ") ||
    clean.includes("ushguli") ||
    clean.includes("უშგულ")
  ) {
    return TRANSFER_LOCATIONS.find((l) => l.id === "mestia");
  }
  if (clean.includes("kobuleti") || clean.includes("ქობულეთ")) return TRANSFER_LOCATIONS.find((l) => l.id === "kobuleti");
  if (clean.includes("shekvetili") || clean.includes("შეკვეთილ") || clean.includes("ureki") || clean.includes("ურეკ")) return TRANSFER_LOCATIONS.find((l) => l.id === "shekvetili");
  if (clean.includes("sighnaghi") || clean.includes("სიღნაღ")) return TRANSFER_LOCATIONS.find((l) => l.id === "sighnaghi");
  if (clean.includes("telavi") || clean.includes("თელავ")) return TRANSFER_LOCATIONS.find((l) => l.id === "telavi");
  if (clean.includes("akhaltsikhe") || clean.includes("ახალციხ")) return TRANSFER_LOCATIONS.find((l) => l.id === "akhaltsikhe");
  if (clean.includes("martvili") || clean.includes("მარტვილ")) return TRANSFER_LOCATIONS.find((l) => l.id === "martvili");

  return null;
}

/**
 * Estimate road driving distance & duration in minutes between two locations
 */
export function estimateRouteDistance(pickupInput, dropoffInput) {
  if (!pickupInput || !dropoffInput) return null;

  const locA = typeof pickupInput === "object" ? pickupInput : findLocation(pickupInput);
  const locB = typeof dropoffInput === "object" ? dropoffInput : findLocation(dropoffInput);

  // If both locations are identified in our database
  if (locA && locB) {
    if (locA.id === locB.id) {
      return {
        distanceKm: 10,
        durationMinutes: 20,
        isEstimated: true,
        source: "same_area",
      };
    }

    const match = getExactRoute(locA.id, locB.id);
    if (match) {
      return {
        distanceKm: match.km,
        durationMinutes: match.mins,
        isEstimated: false,
        source: "exact_database",
      };
    }

    // Heuristic based on GPS coordinates with realistic driving factor
    const directKm = haversineDistance(locA.lat, locA.lng, locB.lat, locB.lng);
    // Georgia's terrain & mountain roads average ~1.38x direct distance
    const roadKm = Math.round(boundByKnownRoads(locA, locB, Math.max(10, directKm * 1.38)));
    // Average highway/mountain speed ~65 km/h
    const mins = Math.round((roadKm / 65) * 60) + 10;

    return {
      distanceKm: roadKm,
      durationMinutes: mins,
      isEstimated: true,
      source: "coordinates_heuristic",
    };
  }

  // Fallback default estimated distance if custom text cannot be geo-located
  return {
    distanceKm: 120,
    durationMinutes: 110,
    isEstimated: true,
    source: "default_fallback",
  };
}

/**
 * Format duration in minutes into friendly localized text
 */
export function formatDuration(minutes, lang = "ka") {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;

  if (lang === "ka") {
    if (h === 0) return `${m} წუთი`;
    if (m === 0) return `~${h} საათი`;
    return `~${h} სთ ${m} წთ`;
  }
  if (lang === "ru") {
    if (h === 0) return `${m} мин`;
    if (m === 0) return `~${h} ч`;
    return `~${h} ч ${m} мин`;
  }
  if (lang === "tr") {
    if (h === 0) return `${m} dk`;
    if (m === 0) return `~${h} sa`;
    return `~${h} sa ${m} dk`;
  }
  if (lang === "ar") {
    if (h === 0) return `${m} دقيقة`;
    if (m === 0) return `~${h} ساعة`;
    return `~${h} س ${m} د`;
  }
  // English default
  if (h === 0) return `${m} mins`;
  if (m === 0) return `~${h} hrs`;
  return `~${h}h ${m}m`;
}
