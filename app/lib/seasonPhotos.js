// Header photos by season. In winter (December to February, Georgian time)
// pages open on snow; the rest of the year on the usual photo. Called while a
// page renders on the server: the season cron (/api/cron/transfer-season)
// rebuilds the pages when a season starts, so nothing is switched by hand.
// Client components get the photo as a prop, never call this themselves:
// the browser's date could differ from the prerendered page's.
//
// After adding a photo to /public/season run
//   node scripts/generate-image-variants.js
import { seasonOf } from "./transfers/seasonalPrices";

export const HEADER_PHOTOS = {
  tours: { all: "/gudauri.webp", winter: "/season/winter-kazbegi.webp" },
  places: { all: "/tbilisi.webp", winter: "/season/winter-tbilisi.webp" },
  transfers: { all: "/hero.webp", winter: "/season/winter-gudauri.webp" },
  // Its header needs a photo with a clear blue sky at the top.
  transfersHub: { all: "/mestia.webp", winter: "/season/winter-gudauri.webp" },
  about: { all: "/mestia.webp", winter: "/season/winter-ushguli.webp" },
  privateTours: { all: "/gudauri.webp", winter: "/season/winter-kazbegi.webp" },
  toursFromBatumi: { all: "/adjara.jpg", winter: "/season/winter-adjara.webp" },
  homeClosing: { all: "/mestia.webp", winter: "/season/winter-ushguli.webp" },
  batumi: { all: "/adjara.jpg", winter: "/season/winter-batumi.webp" },
};

// Homepage hero photos, in the order of the printed cards; the page opens on
// the second one, Svaneti. `region` is the region name as stored in Firestore:
// a card also sets the search.
export const HERO_SLIDES = {
  all: [
    { key: "Batumi", region: "აჭარა", src: "/adjara.jpg", card: "/hero-cards/batumi.webp", position: "82% 50%" },
    { key: "Svaneti", region: "სამეგრელო-ზემო სვანეთი", src: "/svaneti.jpg", card: "/hero-cards/svaneti.webp", position: "64% 60%" },
    { key: "Tbilisi", region: "თბილისი", src: "/tbilisi.webp", card: "/hero-cards/tbilisi.webp", position: "50% 50%" },
    { key: "Kakheti", region: "კახეთი", src: "/kakheti.webp", card: "/hero-cards/kakheti.webp", position: "50% 60%" },
    { key: "Kutaisi", region: "იმერეთი", src: "/blog/kutaisi-tskaltubo-day-trip/2.webp", card: "/hero-cards/kutaisi.webp", position: "50% 50%" },
  ],
  winter: [
    { key: "Batumi", region: "აჭარა", src: "/season/winter-batumi.webp", card: "/hero-cards/winter-batumi.webp", position: "66% 6%" },
    { key: "Svaneti", region: "სამეგრელო-ზემო სვანეთი", src: "/season/winter-svaneti.webp", card: "/hero-cards/winter-svaneti.webp", position: "58% 60%" },
    { key: "Tbilisi", region: "თბილისი", src: "/season/winter-tbilisi.webp", card: "/hero-cards/winter-tbilisi.webp", position: "22% 70%" },
    { key: "Kazbegi", region: "მცხეთა-მთიანეთი", src: "/season/winter-kazbegi.webp", card: "/hero-cards/winter-kazbegi.webp", position: "58% 60%" },
    { key: "Gudauri", region: "მცხეთა-მთიანეთი", src: "/season/winter-gudauri.webp", card: "/hero-cards/winter-gudauri.webp", position: "50% 80%" },
  ],
};

// The four tall photos in the last section of the tours page.
export const ROUTE_PHOTOS = {
  all: [
    { key: "Adjara", src: "/adjara.jpg", position: "82% 50%" },
    { key: "Svaneti", src: "/svaneti.jpg", position: "64% 60%" },
    { key: "Kakheti", src: "/kakheti.webp", position: "62% 50%" },
    { key: "Tbilisi", src: "/tbilisi.webp", position: "50% 50%" },
  ],
  winter: [
    { key: "Adjara", src: "/season/winter-adjara.webp", position: "50% 60%" },
    { key: "Svaneti", src: "/season/winter-svaneti.webp", position: "54% 40%" },
    { key: "Kakheti", src: "/kakheti.webp", position: "62% 50%" },
    { key: "Kazbegi", src: "/season/winter-kazbegi.webp", position: "70% 55%" },
  ],
};

// The photo beside each price list on the transfers page, by starting point.
// Kutaisi airport shows Svaneti, its best-known direction: the Kutaisi photos
// on hand may only be used with the author's name beside them.
export const FARE_PHOTOS = {
  all: {
    bus: { src: "/adjara.jpg", position: "82% 50%" },
    tbs: { src: "/tbilisi.webp", position: "50% 50%" },
    kut: { src: "/svaneti.jpg", position: "64% 60%" },
    tbilisi: { src: "/tbilisi.jpg", position: "50% 50%" },
  },
  winter: {
    bus: { src: "/season/winter-batumi.webp", position: "71% 50%" },
    tbs: { src: "/tbilisi.webp", position: "50% 50%" },
    kut: { src: "/svaneti.jpg", position: "64% 60%" },
    tbilisi: { src: "/season/winter-tbilisi.webp", position: "22% 70%" },
  },
};

// The wide photo behind "why GeorgiaTrips" on the transfers page. A white card
// covers its lower part, so the subject stands in the middle of the photo.
export const WHY_PHOTOS = {
  all: { src: "/gudauri.webp", position: "50% 40%", phone: "42% 50%" },
  winter: { src: "/season/winter-house.webp", position: "50% 62%", phone: "12% 50%" },
};

// The header of the hotels page. The title stands at the start of the photo, so
// the subject is in its far half; on phones the title is below the subject.
// `mirror`: in Arabic the title is on the right, over the clock tower, so the
// photo is turned round there.
export const HOTELS_PHOTOS = {
  all: { src: "/adjara.jpg", position: "100% 50%", phone: "93% 50%" },
  winter: { src: "/season/winter-batumi.webp", position: "50% 6%", phone: "67% 50%", mirror: true },
};

// All four seasons side by side, above the questions on the transfers page.
export const SEASON_PHOTOS = {
  winter: { src: "/season/winter-kazbegi.webp", position: "64% 50%" },
  spring: { src: "/hero.webp", position: "50% 50%" },
  summer: { src: "/adjara.jpg", position: "86% 50%" },
  autumn: { src: "/svaneti.jpg", position: "73% 50%" },
};

const bySeason = (set, date) => set[seasonOf(date)] || set.all;

/** The header photo of a page, for a date (default: today). */
export const headerPhoto = (page, date) => bySeason(HEADER_PHOTOS[page], date);
/** The homepage hero slides, for a date (default: today). */
export const heroSlides = (date) => bySeason(HERO_SLIDES, date);
/** The photos beside "can't find your route?", for a date (default: today). */
export const routePhotos = (date) => bySeason(ROUTE_PHOTOS, date);
/** The photos beside the transfer price lists, for a date (default: today). */
export const farePhotos = (date) => bySeason(FARE_PHOTOS, date);
/** The photo behind "why GeorgiaTrips" on the transfers page, for a date (default: today). */
export const whyPhoto = (date) => bySeason(WHY_PHOTOS, date);
/** The photo behind the title of the hotels page, for a date (default: today). */
export const hotelsPhoto = (date) => bySeason(HOTELS_PHOTOS, date);
