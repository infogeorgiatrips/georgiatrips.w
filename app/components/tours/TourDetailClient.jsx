"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { jsonLdHtml } from "../../lib/jsonLd";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Navbar from "../Navbar";
import Footer from "../Footer";
import TourPrice from "../TourPrice";
import "../../styles/tour-page.css";
// Firebase-backed helpers (tour/place refetch, coupons, bookings) are imported
// on demand so the Firebase SDK is not part of the initial page bundle.
import { normalizeFirestoreTour, getContentSlug, groupDepartureDates, asLocalizedText, translateDuration, translateLocation, translateMonthName, getPlaceLocalizedTitle, extractImageUrl } from "../../lib/toursShared";
import { WA_LINK } from "../../lib/shared";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { getLocalizedHref } from "../../lib/siteConfig";
import { useCurrency } from "../../lib/currency/CurrencyContext";
import { formatPriceStr } from "../../lib/i18n/formatPriceStr";
import { isValidPhone } from "../../lib/bookingModel";
import { isTooLateToBook, tooLateMessage } from "../../lib/bookingLeadTime";
import { useAuth } from "../../lib/AuthContext";
import { useCoupon } from "../../lib/CouponContext";
import { trackEvent } from "../../lib/analytics";
import { getStoredMarketingAttribution } from "../../lib/utmTracker";
import { compareRecommended, toTourViews, getUpcomingDepartures } from "../../lib/tourView";
import { interpolate } from "../../lib/i18n/translateCore";

import TourDetailHero from "../tour-detail/TourDetailHero";
import TourDetailRouteMap from "../tour-detail/TourDetailRouteMap";
import TourDetailInfoTabs from "../tour-detail/TourDetailInfoTabs";
import TourDetailSchedule from "../tour-detail/TourDetailSchedule";
import TourDetailGallery from "../tour-detail/TourDetailGallery";
import TourBookingSidebar from "../tour-detail/TourBookingSidebar";
import { VEHICLES, cheapestVehicleFor, getPrivateVehiclePrices } from "../../lib/vehicles";
import TourDetailSimilarTours from "../tour-detail/TourDetailSimilarTours";
import ReviewsSection from "../site/ReviewsSection";
import TourMobileBookingBar from "../tour-detail/TourMobileBookingBar";
import TourDetailPromoBanners from "../tour-detail/TourDetailPromoBanners";
import TourDetailFaq from "../tour-detail/TourDetailFaq";
import TourLightbox from "../tour-detail/TourLightbox";

// Admin lists (included / not included) are stored one item per line.
function toLines(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((item) => item.replace(/^[\s•\-–*✓✔]+/, "").trim())
    .filter(Boolean);
}

export default function TourDetailClient({
  initialTour = null,
  initialPlaces = [],
  initialAllTours = [],
  reviews = [],
}) {
  const params = useParams();
  const router = useRouter();
  // The URL segment is usually the slug; the Firestore ID comes from the tour.
  const tourId = initialTour?.id || params?.id;
  const { lang, t, isEnglish } = useLanguage();
  const { format } = useCurrency();
  const { user } = useAuth() ?? {};
  const { coupons, bestCoupon } = useCoupon() ?? {};

  const [rawFsDoc, setRawFsDoc] = useState(initialTour);
  const [placesList, setPlacesList] = useState(initialPlaces);
  const fsTour = useMemo(() => (rawFsDoc ? normalizeFirestoreTour(rawFsDoc, lang, placesList) : null), [rawFsDoc, lang, placesList]);
  const [fsLoading, setFsLoading] = useState(!initialTour);
  const [allFsTours, setAllFsTours] = useState(initialAllTours);
  const [selectedDate, setSelectedDate] = useState("");
  const [bookingName, setBookingName] = useState("");
  const [bookingPhone, setBookingPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [bookingPeople, setBookingPeople] = useState("2");
  const [messengerPref, setMessengerPref] = useState("WhatsApp");
  const [bookingNotes, setBookingNotes] = useState("");
  // Start on the option that can actually be booked, so the server-rendered
  // price and form already match (no group price when no group is scheduled).
  const [tourType, setTourType] = useState(() =>
    initialTour?.hasPrivate && !(initialTour?.hasGroup && getUpcomingDepartures(initialTour).some((d) => d.freeSeats !== 0))
      ? "private"
      : "group"
  );
  const [selectedVehicle, setSelectedVehicle] = useState("");
  const [couponCodeInput, setCouponCodeInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");
  const [couponSuccess, setCouponSuccess] = useState("");
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [lightboxImgIndex, setLightboxImgIndex] = useState(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState("");
  // The 8-hour booking rule: shown under the date field.
  const [dateError, setDateError] = useState("");
  const bookingSidebarRef = useRef(null);
  // Funnel events fire once per tour page view.
  const formStartedRef = useRef(false);
  // Where visitors stop in the form: the last field they touched, whether the
  // request went out, and the fields the browser refused as empty.
  const lastFieldRef = useRef("");
  const formSentRef = useRef(false);
  const formLeftReportedRef = useRef(false);
  const invalidFieldsRef = useRef(null);
  // A coupon the visitor removed is not re-applied automatically.
  const couponDismissedRef = useRef(false);

  // The phone booking bar tracks the hero and the booking form itself
  // (TourMobileBookingBar). This page used to do it with a scroll listener
  // and two observers that disagreed and re-created each other on every
  // flip, re-rendering the whole page while the visitor scrolled.

  useEffect(() => {
    if (initialTour) return;
    let cancelled = false;
    setFsLoading(true);
    (async () => {
      try {
        const { getFirestoreTourById, listFirestoreTours } = await import("../../lib/toursFirestore");
        let raw = await getFirestoreTourById(tourId);
        if (!raw) {
          const tours = await listFirestoreTours();
          raw = tours.find((item) => item.id === tourId || getContentSlug(item) === tourId) || null;
        }
        if (!cancelled) setRawFsDoc(raw && raw.active !== false ? raw : null);
      } catch (error) {
        console.error("Unable to load tour details", error);
        if (!cancelled) setRawFsDoc(null);
      } finally {
        if (!cancelled) setFsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tourId, initialTour]);

  useEffect(() => {
    // The server sends exactly the places this tour links to (possibly none);
    // only a client-side fallback render without that data loads them here.
    if (initialTour) return;
    let cancelled = false;
    import("../../lib/placesFirestore").then(({ listPlaces }) => listPlaces()).then((list) => {
      if (!cancelled && Array.isArray(list)) setPlacesList(list);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [initialTour]);

  const isFirestoreTour = !!fsTour;
  const rawTour = fsTour || rawFsDoc;

  const tour = !rawTour
    ? null
    : {
        ...rawTour,
        departure: translateLocation(rawTour.destinationLabel || rawTour.destination || "ბათუმი", lang),
        // Only what the admin entered for this tour. The page used to carry
        // generic defaults ("guide", "Wi-Fi") that no tour had confirmed.
        startTime: typeof rawFsDoc?.startTime === "string" ? rawFsDoc.startTime.trim() : "",
        meetingPoint: asLocalizedText(rawFsDoc?.meetingPoint, lang).trim(),
        includes: toLines(asLocalizedText(rawFsDoc?.includedText, lang)),
        excludes: toLines(asLocalizedText(rawFsDoc?.excludedText, lang)),
        highlights: [asLocalizedText(rawTour.desc, lang)],
        gallery: rawTour.gallery?.length ? rawTour.gallery : [rawTour.img].filter(Boolean),
        itinerary: rawTour.itinerary?.length
          ? rawTour.itinerary
          : [{ title: asLocalizedText(rawTour.title, lang), desc: asLocalizedText(rawTour.desc, lang), img: rawTour.img }],
        tourSectionLabel: rawTour.tourSectionLabel,
      };

  const firestoreSchedule = rawTour
    ? groupDepartureDates(rawTour.departureDates || [], lang).map((m) => ({
        monthName: m.monthName,
        monthIndex: m.monthIndex,
        dates: m.dates.map((d) => d.chip),
        seatsByChip: Object.fromEntries(m.dates.map((d) => [d.chip, d.freeSeats])),
        isoByChip: Object.fromEntries(m.dates.map((d) => [d.chip, d.date])),
      }))
    : [];

  const tourSchedule = firestoreSchedule;
  // Other tours as card view models (popular first). One section only: with a
  // small catalogue, "similar" and "popular" used to repeat the same tours.
  const currentTourId = rawTour?.id;
  const otherTourViews = useMemo(
    () =>
      toTourViews((allFsTours || []).filter((item) => item?.id !== currentTourId), lang, placesList, t("tourBadges"))
        .sort(compareRecommended)
        .slice(0, 3),
    [allFsTours, currentTourId, lang, placesList, t]
  );

  // Upcoming group departures as full ISO dates (no year guessing).
  // Sold-out departures (0 free seats, as the admin stores them) are not
  // offered; the homepage already hides them.
  const soldOutIso = new Set(
    (Array.isArray(rawTour?.departureDates) ? rawTour.departureDates : [])
      .filter((e) => e && typeof e === "object" && e.date && e.freeSeats != null && Number(e.freeSeats) <= 0)
      .map((e) => e.date)
  );
  const groupDatesIso = tourSchedule
    .flatMap((mGroup) => Object.values(mGroup?.isoByChip || {}))
    .filter((iso) => !soldOutIso.has(iso))
    .sort();
  const hasGroupSupport = isFirestoreTour && rawTour ? !!rawTour.hasGroup : true;
  const hasPrivateSupport = isFirestoreTour && rawTour ? !!rawTour.hasPrivate : true;
  const hasGroupDates = hasGroupSupport && groupDatesIso.length > 0;

  // Questions about this tour, answered from its own data (start time,
  // duration, inclusions, group or private), then the site-wide ones that hold
  // for every tour. The same list feeds the FAQPage structured data below.
  const durationText = tour ? translateDuration(tour.duration, lang) : "";
  const tourFaqs = [
    { q: t("tourDetail.faqBookQ"), a: t("tourDetail.faqBookA") },
    { q: t("tourDetail.faqPayQ"), a: t("tourDetail.faqPayA") },
    { q: t("faq.q6"), a: t("faq.a6") },
    ...(tour?.startTime
      ? [{
          q: t("tourDetail.faqStartQ"),
          a: tour.meetingPoint ? `${tour.startTime} · ${t("tourDetail.meetingPoint")}: ${tour.meetingPoint}` : tour.startTime,
        }]
      : []),
    ...(durationText ? [{ q: t("tourDetail.faqDurationQ"), a: durationText }] : []),
    ...(hasGroupSupport && hasPrivateSupport ? [{ q: t("tourDetail.faqTypesQ"), a: t("tourDetail.faqTypesA") }] : []),
    { q: t("faq.q3"), a: tour?.includes?.length ? tour.includes.join(", ") : t("faq.a3") },
    { q: t("faq.q5"), a: t("faq.a5") },
    { q: t("faq.q4"), a: t("faq.a4") },
  ];
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": tourFaqs.map((item) => ({
      "@type": "Question",
      "name": item.q,
      "acceptedAnswer": { "@type": "Answer", "text": item.a },
    })),
  };

  const seatsByChip = {};
  if (firestoreSchedule) {
    firestoreSchedule.forEach((m) => {
      Object.assign(seatsByChip, m.seatsByChip || {});
    });
  }
  const seatsByIso = {};
  if (isFirestoreTour && Array.isArray(rawTour?.departureDates)) {
    rawTour.departureDates.forEach((e) => {
      if (e?.date) seatsByIso[e.date] = Number(e.freeSeats) || 0;
    });
  }

  useEffect(() => {
    if (hasGroupDates) setTourType("group");
    else if (hasPrivateSupport) setTourType("private");
  }, [tourId, hasGroupDates, hasPrivateSupport]);

  const freeSeatsForSelected =
    tourType === "group" && selectedDate
      ? seatsByIso[selectedDate] ?? (() => {
          const [, mm, dd] = selectedDate.split("-");
          return seatsByChip[`${dd}.${mm}`];
        })()
      : null;

  const configuredPeopleMin = isFirestoreTour
    ? Number(tourType === "private" ? rawTour?.privateGroupMin : rawTour?.groupMin) || 1
    : 1;
  // Private tours can be priced per vehicle; the customer picks one and the
  // total follows it. Without vehicle prices the single private price applies.
  const vehiclePrices = useMemo(() => getPrivateVehiclePrices(rawTour), [rawTour]);
  const hasVehicleChoice = Object.keys(vehiclePrices).length > 0;
  // A private group can't outgrow the largest vehicle the tour is offered in.
  const largestVehicleSeats = hasVehicleChoice
    ? Math.max(...Object.keys(vehiclePrices).map((key) => VEHICLES[key].capacityPax))
    : Infinity;
  const groupMaxCap = isFirestoreTour
    ? Math.max(
        configuredPeopleMin,
        tourType === "private"
          ? Math.min(Number(rawTour?.privateGroupMax) || 50, largestVehicleSeats)
          : Number(rawTour?.groupMax) || 50
      )
    : 50;
  const peopleMax =
    tourType === "group" && freeSeatsForSelected != null
      ? Math.max(configuredPeopleMin, Math.min(groupMaxCap, freeSeatsForSelected))
      : groupMaxCap;
  const peopleMin = configuredPeopleMin;

  useEffect(() => {
    const n = parseInt(bookingPeople, 10) || peopleMin;
    if (n < peopleMin) setBookingPeople(String(peopleMin));
    if (n > peopleMax) setBookingPeople(String(peopleMax));
  }, [peopleMin, peopleMax, bookingPeople]);

  const parsePriceNum = (str) => {
    if (!str) return 0;
    const clean = String(str).replace(/[^\d.]/g, "");
    return parseFloat(clean) || 0;
  };

  const groupUnitPrice = parsePriceNum(tour?.priceGroup || tour?.price);
  const peopleCount = parseInt(bookingPeople, 10) || peopleMin;
  const privateTotalPrice =
    hasVehicleChoice && vehiclePrices[selectedVehicle] ? vehiclePrices[selectedVehicle] : parsePriceNum(tour?.pricePrivate);

  // Keep a vehicle selected that seats the group: the cheapest one that fits,
  // whenever the current choice is empty or too small.
  useEffect(() => {
    if (!hasVehicleChoice) return;
    const current = vehiclePrices[selectedVehicle] != null ? selectedVehicle : "";
    const fits = current && cheapestVehicleFor({ [current]: vehiclePrices[current] }, peopleCount) === current;
    if (!fits) {
      const next = cheapestVehicleFor(vehiclePrices, peopleCount) || current;
      if (next !== selectedVehicle) setSelectedVehicle(next);
    }
  }, [hasVehicleChoice, vehiclePrices, selectedVehicle, peopleCount]);

  const baseTotalPrice =
    tourType === "group"
      ? groupUnitPrice * peopleCount
      : privateTotalPrice > 0
        ? privateTotalPrice
        : 0;

  const discountPercent = appliedCoupon ? Number(appliedCoupon.discount || 10) : 0;
  let discountAmount = appliedCoupon ? Math.round(baseTotalPrice * (discountPercent / 100)) : 0;
  if (appliedCoupon?.maxDiscountGEL && appliedCoupon.maxDiscountGEL > 0) {
    discountAmount = Math.min(discountAmount, appliedCoupon.maxDiscountGEL);
  }
  const totalPrice = Math.max(0, baseTotalPrice - discountAmount);

  const handleApplyCoupon = async (codeToApply) => {
    const code = (codeToApply || couponCodeInput).trim().toUpperCase();
    if (!user) {
      setCouponError(t("bookingCoupon.signInRequired") || "კუპონის გამოსაყენებლად შედით ანგარიშში");
      setCouponSuccess("");
      return;
    }
    if (!code) {
      setCouponError(t("bookingCoupon.enterCode") || "შეიყვანეთ კუპონის კოდი");
      return;
    }
    try {
      const foundCoupon = (coupons || []).find(
        (c) => c.code.toUpperCase() === code && c.active !== false
      ) || (await import("../../lib/coupons").then((m) => m.getCouponByCode(code)));

      if (foundCoupon && foundCoupon.active !== false && foundCoupon.usageType === "single" && user?.uid) {
        const { hasUserUsedCoupon } = await import("../../lib/coupons");
        if (await hasUserUsedCoupon(foundCoupon.code, user.uid)) {
          setCouponError(t("bookingCoupon.alreadyUsed") || "ეს კუპონი უკვე გამოიყენეთ");
          setCouponSuccess("");
          return;
        }
      }

      if (foundCoupon && foundCoupon.active !== false) {
        const pct = Number(foundCoupon.discountPercent) || 10;
        setAppliedCoupon({
          code: foundCoupon.code,
          discount: pct,
          maxDiscountGEL: foundCoupon.maxDiscountGEL,
        });
        setCouponError("");
        setCouponSuccess(t("bookingCoupon.success") || `${pct}%-იანი ფასდაკლება წარმატებით გააქტიურდა!`);
      } else {
        setCouponError(t("bookingCoupon.invalid") || "არასწორი ან ვადაგასული კუპონი");
        setCouponSuccess("");
      }
    } catch (_) {
      setCouponError(t("bookingCoupon.invalid") || "არასწორი ან ვადაგასული კუპონი");
      setCouponSuccess("");
    }
  };

  const handleRemoveCoupon = () => {
    couponDismissedRef.current = true;
    setAppliedCoupon(null);
    setCouponSuccess("");
    setCouponError("");
    setCouponCodeInput("");
  };

  // Cards and the header already show prices with the visitor's coupon
  // (welcome coupon, account coupons). Apply the same coupon here so the form
  // total matches the price that brought them to this page.
  // Signing out mid-booking takes the discount away with it.
  useEffect(() => {
    if (!user && appliedCoupon) {
      setAppliedCoupon(null);
      setCouponSuccess("");
    }
  }, [user, appliedCoupon]);

  const bestCouponCode = bestCoupon?.code || "";
  useEffect(() => {
    if (!bestCouponCode || appliedCoupon || couponDismissedRef.current) return;
    handleApplyCoupon(bestCouponCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestCouponCode, appliedCoupon]);

  useEffect(() => {
    if (!tour?.id) return;
    trackEvent("view_tour_detail", {
      tourId: tour.id,
      tourTitle: asLocalizedText(tour.title, lang),
      price: parsePriceNum(tour.priceGroup || tour.pricePrivate),
    }).catch?.(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour?.id]);

  const fieldName = (el) => String(el?.id || el?.name || "unknown").replace(/^booking-/, "");

  const handleFormStart = (e) => {
    const field = e?.target?.closest?.("input, select, textarea");
    if (field) {
      lastFieldRef.current = fieldName(field);
      import("../../lib/createBooking").then((m) => m.warmBooking()).catch(() => {});
    }
    if (formStartedRef.current || !tour) return;
    formStartedRef.current = true;
    trackEvent("begin_checkout", {
      tourId: tour.id,
      tourTitle: asLocalizedText(tour.title, lang),
      tourType,
      price: totalPrice,
    }).catch?.(() => {});
  };

  // The browser fires "invalid" once per empty required field on a submit
  // attempt and blocks the submit silently; they are sent as one event.
  const handleFormInvalid = (e) => {
    if (!invalidFieldsRef.current) {
      invalidFieldsRef.current = new Set();
      setTimeout(() => {
        const fields = [...invalidFieldsRef.current].join(", ");
        invalidFieldsRef.current = null;
        trackEvent("booking_form_invalid", { tourId: tour?.id, fields, label: fields }).catch?.(() => {});
      }, 0);
    }
    invalidFieldsRef.current.add(fieldName(e.target));
  };

  const handleWhatsappBooking = () => {
    lastFieldRef.current = "whatsapp";
  };

  // A started form that was never sent: reported once, when the visitor
  // hides the page (leaves, switches app) or moves on to another page here.
  useEffect(() => {
    const reportLeft = () => {
      if (!formStartedRef.current || formSentRef.current || formLeftReportedRef.current) return;
      formLeftReportedRef.current = true;
      const lastField = lastFieldRef.current || "none";
      trackEvent("booking_form_left", { tourId: tour?.id, lastField, label: lastField }).catch?.(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") reportLeft();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      reportLeft();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour?.id]);

  const handleTourTypeChange = (newType) => {
    setTourType(newType);
    setSelectedDate("");
  };

  const scheduleDateToIso = (chipDate) => {
    if (!chipDate) return "";
    const exact = tourSchedule.find((mGroup) => mGroup?.isoByChip?.[chipDate])?.isoByChip[chipDate];
    if (exact) return exact;
    const [dd, mm] = String(chipDate).split(".");
    if (!dd || !mm) return "";
    const yr = new Date().getFullYear();
    return `${yr}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  };

  const pickScheduleDate = (chipDate) => {
    const iso = scheduleDateToIso(chipDate);
    if (iso && !soldOutIso.has(iso)) {
      setSelectedDate(iso);
      if (tourType !== "group") setTourType("group");
      scrollToBooking();
    }
  };

  const resolvePhotoPlaceTitle = (imgUrl, idx) => {
    if (!imgUrl || !tour) return "";
    
    // 1. From normalized galleryItems
    if (Array.isArray(tour.galleryItems) && tour.galleryItems[idx]?.locationTitle) {
      return tour.galleryItems[idx].locationTitle;
    }
    
    // 2. From raw gallery array if it contains objects
    if (Array.isArray(rawFsDoc?.gallery) && typeof rawFsDoc.gallery[idx] === "object" && rawFsDoc.gallery[idx]?.locationTitle) {
      return asLocalizedText(rawFsDoc.gallery[idx].locationTitle, lang);
    }

    // 3. Search matching URL in galleryItems
    if (Array.isArray(tour.galleryItems)) {
      const cleanTarget = extractImageUrl(imgUrl);
      const gMatch = tour.galleryItems.find((gi) => {
        const u = typeof gi === "string" ? gi : gi?.url;
        return extractImageUrl(u) === cleanTarget;
      });
      if (gMatch?.locationTitle) return gMatch.locationTitle;
    }

    // 4. Search matching URL in itinerary stops
    const matchingStop = tour.itinerary?.find(
      (it) => extractImageUrl(it?.img || it?.image) === extractImageUrl(imgUrl)
    );
    if (matchingStop) return asLocalizedText(matchingStop.title, lang);

    return "";
  };

  const scrollToBooking = () => {
    const el = document.getElementById("tour-booking-form") || document.getElementById("mobile-booking-target") || bookingSidebarRef.current;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      const firstInput = el.querySelector("input:not([type=hidden]), select");
      if (firstInput) {
        setTimeout(() => firstInput.focus({ preventScroll: true }), 400);
      }
    }
  };

  const openLightbox = (idx) => setLightboxImgIndex(idx);
  const closeLightbox = useCallback(() => setLightboxImgIndex(null), []);

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    if (!bookingPhone.trim() || !isValidPhone(bookingPhone)) {
      setPhoneError(t("tourDetail.phoneError") || "გთხოვთ შეიყვანოთ სწორი მობილურის ნომერი");
      trackEvent("booking_form_invalid", { tourId: tour.id, fields: "phone", label: "phone" }).catch?.(() => {});
      return;
    }
    // Group and private tours are booked at least 8 hours before the start.
    if (isTooLateToBook(selectedDate, tour.startTime)) {
      setDateError(tooLateMessage(lang));
      trackEvent("booking_form_invalid", { tourId: tour.id, fields: "date", label: "too_late" }).catch?.(() => {});
      return;
    }
    formSentRef.current = true;
    setDateError("");
    setPhoneError("");
    setBookingError("");
    setBookingSubmitting(true);
    const people = parseInt(bookingPeople, 10) || peopleMin;

    try {
      const tourTitle = asLocalizedText(tour.title, lang);
      // Field names match /api/bookings/create (it reads name/phone/people/
      // date/couponCode); the price itself is recomputed on the server.
      const bookingData = {
        type: "tour",
        tourId: tour.id,
        tourTitle,
        name: bookingName,
        phone: bookingPhone,
        people: parseInt(bookingPeople, 10) || peopleMin,
        adults: parseInt(bookingPeople, 10) || peopleMin,
        tourType,
        vehicle: tourType === "private" && hasVehicleChoice ? selectedVehicle : "",
        date: selectedDate,
        channel: messengerPref,
        notes: bookingNotes,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        price: totalPrice,
        language: lang,
      };

      // The success page looks the booking up by its booking ID (plus the
      // access token / phone kept in localStorage). It previously received
      // the tour ID, so it could never find the booking.
      trackEvent("book_tour_submit", { tourId: tour.id, tourTitle, tourType, price: totalPrice, people }).catch?.(() => {});
      const { createBooking, rememberBooking } = await import("../../lib/createBooking");
      const result = await createBooking(bookingData);
      const bookingId = result?.bookingId;
      if (!bookingId) throw new Error("Booking was not saved");
      // The server's total (coupon re-validated there) is the one reported.
      const serverTotal = Number(result.booking?.totalPrice);
      trackEvent("book_tour_success", {
        eventId: bookingId,
        tourId: tour.id,
        tourTitle,
        tourType,
        people,
        price: Number.isFinite(serverTotal) ? serverTotal : totalPrice,
      }).catch?.(() => {});
      try {
        if (result.accessToken) localStorage.setItem(`gt_token_${bookingId}`, result.accessToken);
        if (bookingPhone) localStorage.setItem(`gt_phone_${bookingId}`, bookingPhone);
      } catch (_) {}
      if (result.booking) rememberBooking(result.booking);
      // The button stays "Sending…" until the next page opens.
      router.push(`/booking/success/${encodeURIComponent(bookingId)}`);
    } catch (err) {
      setBookingSubmitting(false);
      console.error("Booking error:", err);
      trackEvent("book_tour_failed", { tourId: tour.id, reason: String(err?.message || "").slice(0, 120) }).catch?.(() => {});
      if (err?.code === "too_late") {
        setDateError(err.message || tooLateMessage(lang));
      } else if (err?.isValidation) {
        setPhoneError(t("tourDetail.phoneError"));
      } else {
        // Shown next to the button with a prefilled WhatsApp link. Opening
        // WhatsApp from here was blocked as a pop-up (it runs after an await),
        // so the visitor saw nothing happen.
        setBookingError(interpolate(t("tourDetail.bookingFallbackWa"), { title: asLocalizedText(tour.title, lang), date: selectedDate || "—", people }));
      }
    }
  };

  if (fsLoading && !tour) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--gt-paper)" }}>
        <div style={{ textAlign: "center", color: "#0c2740" }}>
          <h3>{t("tourDetail.loadingTour") || "ტური იტვირთება..."}</h3>
        </div>
      </div>
    );
  }

  if (!tour) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--gt-paper)" }}>
        <div style={{ textAlign: "center", color: "#0c2740" }}>
          <h3>{t("tourDetail.tourNotFound") || "ტური ვერ მოიძებნა"}</h3>
          <Link href={getLocalizedHref("/tours", lang)} style={{ color: "var(--gt-primary)", textDecoration: "underline", marginTop: "1rem", display: "inline-block" }}>
            {t("tourDetail.backToTours") || "ყველა ტურის ნახვა"}
          </Link>
        </div>
      </div>
    );
  }

  const priceTypeLabels = {
    ka: tourType === "private" || (!hasGroupSupport && hasPrivateSupport) ? "ინდივიდუალური" : "1 ადამიანზე",
    en: tourType === "private" || (!hasGroupSupport && hasPrivateSupport) ? "Private Tour" : "Per Person",
    ru: tourType === "private" || (!hasGroupSupport && hasPrivateSupport) ? "Индивидуальный" : "За человека",
    tr: tourType === "private" || (!hasGroupSupport && hasPrivateSupport) ? "Özel Tur" : "Kişi Başı",
    ar: tourType === "private" || (!hasGroupSupport && hasPrivateSupport) ? "جولة خاصة" : "للشخص الواحد",
  };
  const priceTypeLabel = priceTypeLabels[lang] || priceTypeLabels.ka;

  const bookBtnTexts = {
    ka: "დაჯავშნა",
    en: "Book Now",
    ru: "Забронировать",
    tr: "Rezervasyon",
    ar: "احجز الآن",
  };
  const rawBookBtn = t("toursPage.bookNow");
  const bookBtnText = (rawBookBtn && rawBookBtn !== "toursPage.bookNow")
    ? rawBookBtn
    : (bookBtnTexts[lang] || "დაჯავშნა");

  const activePrice = tourType === "private" || (!hasGroupSupport && hasPrivateSupport)
    ? (tour?.pricePrivate || tour?.price)
    : (tour?.priceGroup || tour?.price);

  const tourLocalizedTitle = asLocalizedText(tour?.title, lang);
  const waMsg = interpolate(t("tourCard.waMessage"), { title: tourLocalizedTitle });
  const waUrl = `${WA_LINK}?text=${encodeURIComponent(waMsg)}`;


  return (
    <div className="tp-page">
      <Navbar active="tours" />

      {/* 1. Hero Showcase Section */}
      <TourDetailHero
        tour={tour}
        isFirestoreTour={isFirestoreTour}
        configuredPeopleMin={configuredPeopleMin}
        groupMaxCap={groupMaxCap}
        scrollToBooking={scrollToBooking}
        openLightbox={openLightbox}
        price={activePrice}
        priceLabel={tourType === "private" || !hasGroupSupport ? priceTypeLabel : ""}
      />

      {/* 2. Main Content Grid */}
      <section className="tp-main">
        <div className="gt-container tp-grid">
          
          {/* Left Column: Details, Itinerary, Schedule, Gallery */}
          <div className="tp-content">
            
            {/* About Excursion */}
            <article className="tp-block">
              <div className="tp-head">
                <div>
                  <h2>{t("tourDetail.aboutTitle")}</h2>
                  <p className="tp-sub">{t("tourDetail.aboutSubtitle")}</p>
                </div>
              </div>
              <div className="tp-body">
                {/* The description is stored with blank lines between paragraphs. */}
                <div className="tp-about">
                  {String(asLocalizedText(tour.desc, lang) || "")
                    .split(/\n\s*\n/)
                    .map((para) => para.trim())
                    .filter(Boolean)
                    .map((para, index) => (
                      <p key={index} className={index === 0 ? "tp-about-lead" : undefined}>{para}</p>
                    ))}
                </div>
              </div>
            </article>

            {/* Zigzag Connected Route Map */}
            <TourDetailRouteMap
              tour={tour}
              openLightbox={openLightbox}
            />

            {/* Departure, Time & Payment Details */}
            <TourDetailInfoTabs tour={tour} />

            {/* Tour Schedule & Free Dates */}
            <TourDetailSchedule
              tour={tour}
              tourSchedule={tourSchedule}
              selectedDate={selectedDate}
              pickScheduleDate={pickScheduleDate}
              scheduleDateToIso={scheduleDateToIso}
            />

            {/* Photo Gallery */}
            <TourDetailGallery
              tour={tour}
              resolvePhotoPlaceTitle={resolvePhotoPlaceTitle}
              openLightbox={openLightbox}
            />

          </div>

          {/* Right Column: Sticky Booking Sidebar */}
          <TourBookingSidebar
            tour={tour}
            bookingSidebarRef={bookingSidebarRef}
            hasGroupSupport={hasGroupSupport}
            hasPrivateSupport={hasPrivateSupport}
            hasGroupDates={hasGroupDates}
            groupDatesIso={groupDatesIso}
            tourType={tourType}
            handleTourTypeChange={handleTourTypeChange}
            groupUnitPrice={groupUnitPrice}
            privateTotalPrice={privateTotalPrice}
            vehiclePrices={vehiclePrices}
            selectedVehicle={hasVehicleChoice ? selectedVehicle : ""}
            setSelectedVehicle={setSelectedVehicle}
            bookingName={bookingName}
            setBookingName={setBookingName}
            selectedDate={selectedDate}
            setSelectedDate={setSelectedDate}
            bookingPeople={bookingPeople}
            setBookingPeople={setBookingPeople}
            peopleMin={peopleMin}
            peopleMax={peopleMax}
            freeSeatsForSelected={freeSeatsForSelected}
            bookingPhone={bookingPhone}
            setBookingPhone={setBookingPhone}
            phoneError={phoneError}
            setPhoneError={setPhoneError}
            messengerPref={messengerPref}
            setMessengerPref={setMessengerPref}
            bookingNotes={bookingNotes}
            setBookingNotes={setBookingNotes}
            couponCodeInput={couponCodeInput}
            setCouponCodeInput={setCouponCodeInput}
            setCouponError={setCouponError}
            appliedCoupon={appliedCoupon}
            discountAmount={discountAmount}
            handleRemoveCoupon={handleRemoveCoupon}
            handleApplyCoupon={handleApplyCoupon}
            couponError={couponError}
            couponSuccess={couponSuccess}
            baseTotalPrice={baseTotalPrice}
            totalPrice={totalPrice}
            peopleCount={peopleCount}
            bookingSubmitting={bookingSubmitting}
            handleBookingSubmit={handleBookingSubmit}
            handleFormStart={handleFormStart}
            handleFormInvalid={handleFormInvalid}
            onWhatsappBooking={handleWhatsappBooking}
            bookingError={bookingError}
            dateError={dateError}
            setDateError={setDateError}
            user={user}
          />

        </div>
      </section>

      {/* 3. Guest reviews — only when real reviews exist */}
      <ReviewsSection reviews={reviews} t={t} tone="mist" />

      {/* 4. Similar & Popular Tours Section */}
      <TourDetailSimilarTours tours={otherTourViews} />

      {/* 5. Special Excursions Contact Banner */}
      <TourDetailPromoBanners />

      {/* 6. FAQ Section */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(faqJsonLd)} />
      <TourDetailFaq
        tourFaqs={tourFaqs}
        openFaqIndex={openFaqIndex}
        setOpenFaqIndex={setOpenFaqIndex}
      />

      {/* Lightbox Modal */}
      {lightboxImgIndex !== null && tour.gallery?.length > 0 && (
        <TourLightbox
          photos={tour.gallery}
          index={lightboxImgIndex}
          onIndexChange={setLightboxImgIndex}
          onClose={closeLightbox}
          resolveTitle={resolvePhotoPlaceTitle}
          altBase={asLocalizedText(tour.title, lang)}
          labels={{ close: t("common.close"), prev: t("datePicker.prevMonth"), next: t("datePicker.nextMonth") }}
        />
      )}

      {/* Booking bar for phones: price, WhatsApp and a jump to the booking form */}
      <TourMobileBookingBar
        price={activePrice}
        label={priceTypeLabel}
        waUrl={waUrl}
        bookLabel={bookBtnText}
        onBook={scrollToBooking}
      />

      {/* No site navigation bar here: the booking bar owns the bottom of the screen. */}
      <Footer mobileNav={false} />
    </div>
  );
}
