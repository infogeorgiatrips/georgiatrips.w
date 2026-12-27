"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import Navbar from "../Navbar";
import Footer from "../Footer";
import DatePicker from "../DatePicker";
import PlaceSearchField, { usePlaceField } from "./PlaceSearchField";
import WhyTransfers from "./WhyTransfers";
import { WA_LINK, WhatsAppIcon } from "../../lib/shared";
import { CheckIcon, LuggageIcon, UsersIcon } from "../Icons";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { useCurrency } from "../../lib/currency/CurrencyContext";
import { isValidPhone } from "../../lib/bookingModel";
import { trackEvent } from "../../lib/analytics";
import {
  LOCATION_BY_ID,
  TRANSFER_VEHICLES,
  estimateRouteDistance,
} from "../../lib/transfers/routeCalculator";
import { QUOTE_VEHICLE_KEYS as TRANSFER_VEHICLE_KEYS, quoteForCalculator } from "../../lib/transfers/transferQuote";
import { setTransferPrices } from "../../lib/transfers/seasonalPrices";

// MapLibre needs window and is only wanted on this page, so it loads on its own.
const TransferMap = dynamic(() => import("./TransferMap"), {
  ssr: false,
  loading: () => (
    <div className="tf-map" aria-hidden="true">
      <div className="tf-map-skeleton" />
    </div>
  ),
});

const MAX_PASSENGERS = Math.max(...TRANSFER_VEHICLE_KEYS.map((key) => TRANSFER_VEHICLES[key]?.capacityPax || 0));
// Smallest vehicle first, so a growing group moves to the next one that seats it.
const VEHICLES_BY_CAPACITY = [...TRANSFER_VEHICLE_KEYS].sort(
  (a, b) => TRANSFER_VEHICLES[a].capacityPax - TRANSFER_VEHICLES[b].capacityPax
);
// Pixel size of /public/fleet/<key>.webp.
const FLEET_PHOTO_SIZE = { sedan: [1167, 467], jeep: [1161, 603], minivan: [964, 552], sprinter: [1201, 633] };

const INTL_LOCALE = { ka: "ka-GE", en: "en-GB", ru: "ru-RU", tr: "tr-TR", ar: "ar-u-nu-latn" };

function formatTripDate(iso, lang) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[lang] || "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(
      new Date(y, m - 1, d)
    );
  } catch {
    return iso;
  }
}

export default function TransfersClient({ children, afterPerks = null, prices = null, heroImage, whyPhoto }) {
  // The admin's seasonal prices (from the server), before any quote below.
  const priceTable = useMemo(() => setTransferPrices(prices), [prices]);
  const { t, lang, isEnglish } = useLanguage();
  const { currency, format: formatCurrency } = useCurrency();

  const [openField, setOpenField] = useState(null); // "pickup" | "dropoff" | null
  const [mapRoutes, setMapRoutes] = useState({}); // routeKey -> route | "error"
  const pickupRef = useRef(null);
  const dropoffRef = useRef(null);
  const pickupInputRef = useRef(null);
  const dropoffInputRef = useRef(null);
  const phoneInputRef = useRef(null);
  const panelRef = useRef(null); // the white panel that covers a part of the map

  const [selectedVehicleKey, setSelectedVehicleKey] = useState("sedan");
  const [transferDate, setTransferDate] = useState("");
  const [transferTime, setTransferTime] = useState("");
  const [passengerCount, setPassengerCount] = useState("2");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fleetKeys = TRANSFER_VEHICLE_KEYS;

  const getLocationLabel = (loc) => loc.names[lang] || loc.names.ka || loc.names.en;

  // Both ends accept a known location or any place in Georgia (hotel, sight, village...).
  const openSetter = (name) => (open) => setOpenField((cur) => (open ? name : cur === name ? null : cur));
  const from = usePlaceField({
    initial: { kind: "known", id: "tbilisi_airport" },
    mapPointId: "map_pickup",
    lang,
    getLocationLabel,
    isOpen: openField === "pickup",
    setOpen: openSetter("pickup"),
    inputRef: pickupInputRef,
  });
  const to = usePlaceField({
    initial: { kind: "known", id: "batumi_city" },
    mapPointId: "map_dropoff",
    lang,
    getLocationLabel,
    isOpen: openField === "dropoff",
    setOpen: openSetter("dropoff"),
    inputRef: dropoffInputRef,
  });

  const pickupPoint = from.point;
  const dropoffPoint = to.point;
  const pickupLabel = from.label;
  const dropoffLabel = to.label;
  // Map places (searched or pinned) also carry a map link, so the driver gets
  // the exact spot, not just a name.
  const withMapLink = (field) =>
    field.value?.kind === "place" ? `${field.label} — https://maps.google.com/?q=${field.value.lat},${field.value.lng}` : field.label;
  const pickupForDriver = withMapLink(from);
  const dropoffForDriver = withMapLink(to);

  // ── Route: exact table first, otherwise real road distance from the map ──
  // The road itself is always fetched: the mini map draws it.
  const staticRoute = pickupPoint && dropoffPoint ? estimateRouteDistance(pickupPoint, dropoffPoint) : null;
  const needsMapRoute = !!staticRoute && staticRoute.source === "coordinates_heuristic";
  const routeKey = staticRoute ? `${pickupPoint.lat},${pickupPoint.lng}|${dropoffPoint.lat},${dropoffPoint.lng}` : null;
  const mapRoute = routeKey ? mapRoutes[routeKey] : undefined;
  const routeLoading = needsMapRoute && mapRoute === undefined;

  useEffect(() => {
    if (!routeKey || mapRoutes[routeKey] !== undefined) return;
    const [a, b] = routeKey.split("|");
    const ctrl = new AbortController();
    fetch(`/api/transfers/route?from=${a}&to=${b}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => setMapRoutes((m) => ({ ...m, [routeKey]: data })))
      .catch((err) => {
        if (err.name !== "AbortError") setMapRoutes((m) => ({ ...m, [routeKey]: "error" }));
      });
    return () => ctrl.abort();
  }, [routeKey, mapRoutes]);

  const route = !staticRoute
    ? null
    : !needsMapRoute
      ? staticRoute
      : mapRoute && mapRoute !== "error"
        ? { ...mapRoute, source: "map" }
        : mapRoute === "error"
          ? staticRoute
          : null;

  // Prices from the owner's price list: a listed route at its fixed price,
  // any other trip estimated from it ("~"), a few areas by the team only.
  const quote = useMemo(
    () => quoteForCalculator(pickupPoint, dropoffPoint, route, { vehicleKey: selectedVehicleKey, lang, date: transferDate }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickupPoint?.lat, pickupPoint?.lng, pickupPoint?.id, dropoffPoint?.lat, dropoffPoint?.lng, dropoffPoint?.id, route?.distanceKm, route?.durationMinutes, selectedVehicleKey, lang, transferDate, priceTable]
  );
  const approx = quote?.kind === "estimate" ? "~" : "";
  const priceText = (price) => (price != null ? `${approx}₾${price}` : "—");

  // Close the open dropdown on an outside click / tap.
  useEffect(() => {
    if (!openField) return;
    const onDown = (e) => {
      const ref = openField === "pickup" ? pickupRef : dropoffRef;
      if (ref.current && !ref.current.contains(e.target)) setOpenField(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [openField]);

  // Route pages (/transfers/<route>) link here as ?from=<id>&to=<id>. Read
  // after mount: the page itself is static, so the server render keeps the
  // default route and the link's route replaces it on the client.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromId = params.get("from");
    const toId = params.get("to");
    if (fromId && LOCATION_BY_ID[fromId]) from.assign({ kind: "known", id: fromId });
    if (toId && LOCATION_BY_ID[toId] && toId !== fromId) to.assign({ kind: "known", id: toId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSwap = !!from.value && !!to.value;
  const handleSwapLocations = () => {
    if (!canSwap) return;
    const prevFrom = from.value;
    from.assign(to.value);
    to.assign(prevFrom);
  };

  const selectedVehicleName =
    t(`transfersPage.vehicles.${selectedVehicleKey}.name`) ||
    TRANSFER_VEHICLES[selectedVehicleKey]?.nameKa ||
    selectedVehicleKey;

  const handleSelectVehicle = (key) => {
    setSelectedVehicleKey(key);
    const maxPax = TRANSFER_VEHICLES[key]?.capacityPax || 4;
    if (parseInt(passengerCount, 10) > maxPax) {
      setPassengerCount(String(maxPax));
    }
  };

  const passengers = Math.min(MAX_PASSENGERS, Math.max(1, parseInt(passengerCount, 10) || 1));

  // A group that outgrows the selected vehicle moves to the smallest one that seats it.
  const setPassengers = (count) => {
    const next = Math.min(MAX_PASSENGERS, Math.max(1, count || 1));
    setPassengerCount(String(next));
    if (TRANSFER_VEHICLES[selectedVehicleKey].capacityPax < next) {
      const fit = VEHICLES_BY_CAPACITY.find((key) => TRANSFER_VEHICLES[key].capacityPax >= next);
      if (fit) setSelectedVehicleKey(fit);
    }
  };

  const TRANSFER_TRUST_LABELS = {
    ka: {
      cancellation: "უფასო გაუქმება 24 სთ-ით ადრე",
      payOnArrival: "გადახდა ადგილზე — წინასწარი გადახდის გარეშე",
      confirmed: "გიდასტურებთ WhatsApp-ით ან ტელეფონით",
      privateCar: "ცალკე ავტომობილი პირადი მძღოლით",
      calcTitle: "გამოთვალეთ მარშრუტი და ზუსტი ფასი",
      airportsTab: "აეროპორტები",
      popularTab: "პოპულარული მიმართულებები",
      distance: "მანძილი",
      estTime: "სავარაუდო დრო",
      totalPrice: "სრული ღირებულება",
      fleetPrice: "ფასი მთელ მანქანაზეა, თქვენს მარშრუტზე:",
      fleetPax: "{n} მგზავრამდე",
      fleetBags: "{n} ჩემოდანი",
      fleetNames: { sedan: "სედანი", jeep: "ჯიპი 4×4", minivan: "მინივენი", sprinter: "VIP სპრინტერი" },
      estimateNote: "ფასი მიახლოებითია, საბოლოო ფასს გუნდი დაგიდასტურებთ.",
      operatorNote: "ამ მიმართულებაზე ფასს გუნდი გეტყვით — მოგვწერეთ WhatsApp-ზე.",
      notServedNote: "ამ მიმართულებით ტრანსფერს არ ვახორციელებთ.",
      swap: "ადგილების გაცვლა",
      pickupSearchPlaceholder: "აეროპორტი, სასტუმრო, მისამართი ან ნებისმიერი ადგილი...",
      dropoffSearchPlaceholder: "ჩაწერეთ ნებისმიერი ადგილი: სოფელი, სასტუმრო, მისამართი...",
      anyPlaceHint: "ჩაწერეთ საქართველოს ნებისმიერი ადგილი — მანძილს და ფასს რუკიდან დავითვლით",
      mapResults: "ადგილები რუკიდან",
      searching: "ვეძებთ...",
      noResults: "ვერაფერი მოიძებნა — სცადეთ სხვანაირად დაწერა",
      calculating: "მარშრუტი ითვლება რუკიდან...",
      pickDropoff: "აირჩიეთ აყვანისა და დანიშნულების ადგილი სიიდან, რომ ნახოთ ფასი",
      mapHint: "ვერ იპოვეთ? გადაათრიეთ A ან B ნიშნული ზუსტ ადგილზე რუკაზე.",
      clear: "გასუფთავება",
      km: "კმ",
      pax: "მგზავრი",
      bags: "ჩემოდანი",
      stepVehicle: "აირჩიეთ ავტომობილი",
      from: "საიდან",
      to: "სად",
      passengers: "მგზავრები",
      maxPax: "მაქს. {n} მგზავრი",
    },
    en: {
      cancellation: "Free cancellation up to 24h before",
      payOnArrival: "Pay on arrival — no prepayment needed",
      confirmed: "We confirm by WhatsApp or phone",
      privateCar: "Private car with your own driver",
      calcTitle: "Estimate Route, Distance & Instant Price",
      airportsTab: "Airports",
      popularTab: "Popular Destinations",
      distance: "Distance",
      estTime: "Estimated Time",
      totalPrice: "Total Fare",
      fleetPrice: "Price for the whole car on your route:",
      fleetPax: "Up to {n} passengers",
      fleetBags: "{n} suitcases",
      fleetNames: { sedan: "Sedan", jeep: "4×4 jeep", minivan: "Minivan", sprinter: "VIP Sprinter" },
      estimateNote: "Approximate price; the team confirms the final price.",
      operatorNote: "The team gives the price for this destination — message us on WhatsApp.",
      notServedNote: "We do not run transfers to this area.",
      swap: "Swap Locations",
      pickupSearchPlaceholder: "Airport, hotel, address or any place...",
      dropoffSearchPlaceholder: "Type any place: village, hotel, address...",
      anyPlaceHint: "Type any place in Georgia — we calculate distance and price from the map",
      mapResults: "Places on the map",
      searching: "Searching...",
      noResults: "Nothing found — try a different spelling",
      calculating: "Calculating route from the map...",
      pickDropoff: "Choose pickup and destination from the list to see the price",
      mapHint: "Can't find it? Drag pin A or B to the exact spot on the map.",
      clear: "Clear",
      km: "km",
      pax: "pax",
      bags: "bags",
      stepVehicle: "Choose a vehicle",
      from: "From",
      to: "To",
      passengers: "Passengers",
      maxPax: "Max {n} passengers",
    },
    ru: {
      cancellation: "Бесплатная отмена за 24ч",
      payOnArrival: "Оплата на месте — без предоплаты",
      confirmed: "Подтверждаем в WhatsApp или по телефону",
      privateCar: "Отдельный автомобиль с личным водителем",
      calcTitle: "Рассчитайте маршрут, километраж и цену",
      airportsTab: "Аэропорты",
      popularTab: "Популярные направления",
      distance: "Расстояние",
      estTime: "Время в пути",
      totalPrice: "Итоговая стоимость",
      fleetPrice: "Цена за всю машину по вашему маршруту:",
      fleetPax: "До {n} пассажиров",
      fleetBags: "До {n} чемоданов",
      fleetNames: { sedan: "Седан", jeep: "Джип 4×4", minivan: "Минивэн", sprinter: "VIP Sprinter" },
      estimateNote: "Цена примерная, окончательную цену подтвердит команда.",
      operatorNote: "Цену для этого направления сообщит команда — напишите нам в WhatsApp.",
      notServedNote: "В этот район трансферы не выполняются.",
      swap: "Поменять местами",
      pickupSearchPlaceholder: "Аэропорт, отель, адрес или любое место...",
      dropoffSearchPlaceholder: "Введите любое место: село, отель, адрес...",
      anyPlaceHint: "Введите любое место в Грузии — расстояние и цену посчитаем по карте",
      mapResults: "Места на карте",
      searching: "Ищем...",
      noResults: "Ничего не найдено — попробуйте написать иначе",
      calculating: "Считаем маршрут по карте...",
      pickDropoff: "Выберите место подачи и пункт назначения из списка, чтобы увидеть цену",
      mapHint: "Не нашли? Перетащите метку A или B в нужное место на карте.",
      clear: "Очистить",
      km: "км",
      pax: "пасс.",
      bags: "багаж",
      stepVehicle: "Выберите автомобиль",
      from: "Откуда",
      to: "Куда",
      passengers: "Пассажиры",
      maxPax: "Макс. {n} пасс.",
    },
    tr: {
      cancellation: "24 saat öncesine kadar ücretsiz iptal",
      payOnArrival: "Varışta ödeme — ön ödeme gerekmez",
      confirmed: "WhatsApp veya telefonla onaylıyoruz",
      privateCar: "Size özel araç ve sürücü",
      calcTitle: "Mesafe, Süre ve Fiyatı Anında Hesaplayın",
      airportsTab: "Havalimanları",
      popularTab: "Popüler Noktalar",
      distance: "Mesafe",
      estTime: "Tahmini Süre",
      totalPrice: "Toplam Ücret",
      fleetPrice: "Rotanız için araç başı fiyat:",
      fleetPax: "{n} yolcuya kadar",
      fleetBags: "{n} bavul",
      fleetNames: { sedan: "Sedan", jeep: "4×4 jip", minivan: "Minivan", sprinter: "VIP Sprinter" },
      estimateNote: "Fiyat yaklaşıktır; kesin fiyatı ekibimiz onaylar.",
      operatorNote: "Bu yön için fiyatı ekibimiz bildirir — bize WhatsApp'tan yazın.",
      notServedNote: "Bu bölgeye transfer yapmıyoruz.",
      swap: "Konumları Değiştir",
      pickupSearchPlaceholder: "Havalimanı, otel, adres veya herhangi bir yer...",
      dropoffSearchPlaceholder: "Herhangi bir yer yazın: köy, otel, adres...",
      anyPlaceHint: "Gürcistan'da herhangi bir yer yazın — mesafe ve fiyatı haritadan hesaplarız",
      mapResults: "Haritadaki yerler",
      searching: "Aranıyor...",
      noResults: "Sonuç bulunamadı — farklı yazmayı deneyin",
      calculating: "Rota haritadan hesaplanıyor...",
      pickDropoff: "Fiyatı görmek için listeden alış ve varış noktası seçin",
      mapHint: "Bulamadınız mı? A veya B işaretini haritada tam yere sürükleyin.",
      clear: "Temizle",
      km: "km",
      pax: "yolcu",
      bags: "bavul",
      stepVehicle: "Araç seçin",
      from: "Nereden",
      to: "Nereye",
      passengers: "Yolcu",
      maxPax: "En fazla {n} yolcu",
    },
    ar: {
      cancellation: "إلغاء مجاني حتى 24 ساعة قبل الموعد",
      payOnArrival: "الدفع عند الوصول — بدون دفع مسبق",
      confirmed: "نؤكد الحجز عبر واتساب أو الهاتف",
      privateCar: "سيارة خاصة مع سائق",
      calcTitle: "احسب المسافة والوقت والسعر فوراً",
      airportsTab: "المطارات",
      popularTab: "الوجهات الشهيرة",
      distance: "المسافة",
      estTime: "الوقت المقدر",
      totalPrice: "السعر الإجمالي",
      fleetPrice: "السعر للسيارة كاملة على مسارك:",
      fleetPax: "الركاب: حتى {n}",
      fleetBags: "الحقائب: {n}",
      fleetNames: { sedan: "سيدان", jeep: "جيب دفع رباعي", minivan: "ميني فان", sprinter: "سبرينتر VIP" },
      estimateNote: "السعر تقريبي، ويؤكد فريقنا السعر النهائي.",
      operatorNote: "يحدد فريقنا السعر لهذه الوجهة — راسلنا عبر واتساب.",
      notServedNote: "لا نقدم خدمة النقل إلى هذه المنطقة.",
      swap: "تبديل الوجهات",
      pickupSearchPlaceholder: "مطار، فندق، عنوان أو أي مكان...",
      dropoffSearchPlaceholder: "اكتب أي مكان: قرية، فندق، عنوان...",
      anyPlaceHint: "اكتب أي مكان في جورجيا — نحسب المسافة والسعر من الخريطة",
      mapResults: "أماكن على الخريطة",
      searching: "جارٍ البحث...",
      noResults: "لم يتم العثور على نتائج — جرّب كتابة مختلفة",
      calculating: "جارٍ حساب المسار من الخريطة...",
      pickDropoff: "اختر نقطة الانطلاق والوجهة من القائمة لرؤية السعر",
      mapHint: "لم تجده؟ اسحب العلامة A أو B إلى المكان الدقيق على الخريطة.",
      clear: "مسح",
      km: "كم",
      pax: "ركاب",
      bags: "حقائب",
      stepVehicle: "اختر السيارة",
      from: "من",
      to: "إلى",
      passengers: "الركاب",
      maxPax: "حتى {n} ركاب",
    },
  };

  const ui = TRANSFER_TRUST_LABELS[lang] || TRANSFER_TRUST_LABELS.ka;

  // The slow parts of sending start while the form is being filled in.
  const handleFormFocus = (e) => {
    if (e.target.closest?.("input, select, textarea")) import("../../lib/createBooking").then((m) => m.warmBooking()).catch(() => {});
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();

    if (!quote) {
      const pickupMissing = !from.value;
      (pickupMissing ? from : to).setError(true);
      (pickupMissing ? pickupInputRef : dropoffInputRef).current?.focus();
      return;
    }

    const cleanPhone = contactPhone.trim();
    if (!isValidPhone(cleanPhone)) {
      setPhoneError(t("tourDetail.invalidPhoneError") || "გთხოვთ მიუთითოთ სწორი ტელეფონის ნომერი (მაგ: +995 5XX XX XX XX)");
      // On phones the button sits far below the field; bring the error into view.
      phoneInputRef.current?.focus();
      return;
    }
    setPhoneError("");
    setIsSubmitting(true);

    const calculatedFare = quote?.priceGEL || 0;
    const distanceText = quote ? `~${quote.distanceKm} km` : "";
    const durationText = quote?.formattedDuration || "";

    try {
      const { createBooking } = await import("../../lib/createBooking");
      const result = await createBooking({
        type: "transfer",
        name: contactName.trim() || `Passenger (${cleanPhone})`,
        vehicle: selectedVehicleKey,
        vehicleName: selectedVehicleName,
        pickup: pickupForDriver,
        dropoff: dropoffForDriver,
        distanceKm: quote?.distanceKm || null,
        duration: quote?.durationMinutes || null,
        priceGEL: calculatedFare,
        date: transferDate,
        time: transferTime,
        passengers: passengerCount,
        phone: cleanPhone,
        notes: notes,
        language: lang,
      });

      const bId = result?.bookingId || (typeof result === "string" ? result : null);
      const aToken = result?.accessToken || "";

      if (bId && typeof window !== "undefined") {
        try {
          if (aToken) localStorage.setItem(`gt_token_${bId}`, aToken);
          if (contactPhone) localStorage.setItem(`gt_phone_${bId}`, contactPhone);
        } catch (_) {}
      }

      if (bId) {
        // A searched address can be someone's home: only our own places are named.
        const placeName = (field) => (field.value?.kind === "known" ? field.label : "address");
        trackEvent("book_transfer_success", {
          eventId: bId,
          vehicle: selectedVehicleName,
          pickup: placeName(from),
          dropoff: placeName(to),
          price: calculatedFare,
        });
      }
    } catch (err) {
      console.error("Transfer booking error:", err);
    } finally {
      setIsSubmitting(false);
    }

    // Build structured WhatsApp message (clean, without per-km formulas)
    const lines = isEnglish || lang === "en"
      ? [
          `🚗 *GeorgiaTrips — Transfer Booking Request*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📍 *Pickup:* ${pickupForDriver.trim() || "Not specified"}`,
          `🏁 *Dropoff:* ${dropoffForDriver.trim() || "Not specified"}`,
          `📏 *Estimated Distance:* ${distanceText}`,
          `⏱️ *Estimated Duration:* ${durationText}`,
          `🚘 *Vehicle:* ${selectedVehicleName}`,
          `💰 *Total Price:* ${approx}${calculatedFare} GEL`,
          `📅 *Date:* ${transferDate || "By agreement"}`,
          `⏰ *Time:* ${transferTime.trim() || "By agreement"}`,
          `👥 *Passengers:* ${passengerCount} travelers`,
          contactName.trim() ? `👤 *Name:* ${contactName.trim()}` : "",
          `📞 *Phone / WhatsApp:* ${contactPhone.trim() || "Not specified"}`,
          notes.trim() ? `📝 *Flight / Notes:* ${notes.trim()}` : "",
        ]
      : lang === "ru"
      ? [
          `🚗 *GeorgiaTrips — Запрос на трансфер*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📍 *Откуда:* ${pickupForDriver.trim() || "Не указано"}`,
          `🏁 *Куда:* ${dropoffForDriver.trim() || "Не указано"}`,
          `📏 *Расстояние:* ${distanceText}`,
          `⏱️ *Время в пути:* ${durationText}`,
          `🚘 *Автомобиль:* ${selectedVehicleName}`,
          `💰 *Стоимость:* ${approx}${calculatedFare} GEL`,
          `📅 *Дата:* ${transferDate || "По договоренности"}`,
          `⏰ *Время:* ${transferTime.trim() || "По договоренности"}`,
          `👥 *Пассажиры:* ${passengerCount} чел.`,
          contactName.trim() ? `👤 *Имя:* ${contactName.trim()}` : "",
          `📞 *Телефон / WhatsApp:* ${contactPhone.trim() || "Не указано"}`,
          notes.trim() ? `📝 *Рейс / Примечания:* ${notes.trim()}` : "",
        ]
      : lang === "tr"
      ? [
          `🚗 *GeorgiaTrips — Transfer Talebi*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📍 *Nereden:* ${pickupForDriver.trim() || "Belirtilmedi"}`,
          `🏁 *Nereye:* ${dropoffForDriver.trim() || "Belirtilmedi"}`,
          `📏 *Mesafe:* ${distanceText}`,
          `⏱️ *Süre:* ${durationText}`,
          `🚘 *Araç:* ${selectedVehicleName}`,
          `💰 *Ücret:* ${approx}${calculatedFare} GEL`,
          `📅 *Tarih:* ${transferDate || "Anlaşmaya göre"}`,
          `⏰ *Saat:* ${transferTime.trim() || "Anlaşmaya göre"}`,
          `👥 *Yolcu Sayısı:* ${passengerCount} kişi`,
          contactName.trim() ? `👤 *İsim:* ${contactName.trim()}` : "",
          `📞 *Telefon / WhatsApp:* ${contactPhone.trim() || "Belirtilmedi"}`,
          notes.trim() ? `📝 *Uçuş / Notlar:* ${notes.trim()}` : "",
        ]
      : lang === "ar"
      ? [
          `🚗 *GeorgiaTrips — طلب توصيل خاص*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📍 *مكان الانطلاق:* ${pickupForDriver.trim() || "غير محدد"}`,
          `🏁 *الوجهة:* ${dropoffForDriver.trim() || "غير محدد"}`,
          `📏 *المسافة:* ${distanceText}`,
          `⏱️ *الوقت المقدر:* ${durationText}`,
          `🚘 *نوع السيارة:* ${selectedVehicleName}`,
          `💰 *التكلفة الإجمالية:* ${approx}${calculatedFare} GEL`,
          `📅 *التاريخ:* ${transferDate || "بالاتفاق"}`,
          `⏰ *الوقت:* ${transferTime.trim() || "بالاتفاق"}`,
          `👥 *عدد الركاب:* ${passengerCount} أشخاص`,
          contactName.trim() ? `👤 *الاسم:* ${contactName.trim()}` : "",
          `📞 *رقم الهاتف / واتساب:* ${contactPhone.trim() || "غير محدد"}`,
          notes.trim() ? `📝 *رقم الرحلة / ملاحظات:* ${notes.trim()}` : "",
        ]
      : [
          `🚗 *GeorgiaTrips — ტრანსფერის მოთხოვნა*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📍 *საიდან:* ${pickupForDriver.trim() || "არ არის მითითებული"}`,
          `🏁 *სად:* ${dropoffForDriver.trim() || "არ არის მითითებული"}`,
          `📏 *მანძილი:* ${distanceText}`,
          `⏱️ *მგზავრობის დრო:* ${durationText}`,
          `🚘 *ავტომობილი:* ${selectedVehicleName}`,
          `💰 *სრული ღირებულება:* ${approx}${calculatedFare} GEL`,
          `📅 *თარიღი:* ${transferDate || "შეთანხმებით"}`,
          `⏰ *დრო:* ${transferTime.trim() || "შეთანხმებით"}`,
          `👥 *მგზავრები:* ${passengerCount} ადამიანი`,
          contactName.trim() ? `👤 *სახელი:* ${contactName.trim()}` : "",
          `📞 *ტელეფონი / WhatsApp:* ${contactPhone.trim() || "არ არის მითითებული"}`,
          notes.trim() ? `📝 *შენიშვნა:* ${notes.trim()}` : "",
        ];

    // A map pin helps the driver find villages and hotels picked from the map.
    if (from.value?.kind === "place") {
      lines.push(`🗺️ ${ui.from}: https://maps.google.com/?q=${from.value.lat},${from.value.lng}`);
    }
    if (to.value?.kind === "place") {
      lines.push(`🗺️ ${ui.to}: https://maps.google.com/?q=${to.value.lat},${to.value.lng}`);
    }

    // Safari blocks a new tab opened after the awaited booking call; fall back to this tab.
    const waUrl = `${WA_LINK}?text=${encodeURIComponent(lines.filter(Boolean).join("\n"))}`;
    const waTab = window.open(waUrl, "_blank");
    if (!waTab) window.location.href = waUrl;
  };

  return (
    <div className="transfers-page-wrapper">
      <Navbar active="transfers" />

      {/* HERO SECTION */}
      {/* 1. The sky: the title and the text on the blue above the mountains */}
      <header className="gt-sky">
        <div className="gt-sky-photo">
          <Image src={heroImage} alt="" fill sizes="(max-width: 767px) 56rem, 100vw" quality={75} loading="eager" fetchPriority="high" />
        </div>
        <div className="gt-sky-copy">
          <h1>
            {/* The part after the colon goes on a smaller line of its own. */}
            {t("transfersPage.heroTitle").split(/(?<=:)\s+/).map((part) => <span key={part}>{part} </span>)}
          </h1>
          <p>{t("transfersPage.heroSubtitle")}</p>
        </div>
      </header>

      {/* 2. The big map: route panel on the map, vehicles, details and booking */}
      <section className="gt-route" id="transfer-calculator" aria-labelledby="transfer-calculator-title">
        <form onSubmit={handleTransferSubmit} onFocus={handleFormFocus}>
          <div className="gt-route-stage">
            <TransferMap
              from={pickupPoint}
              to={dropoffPoint}
              path={mapRoute && mapRoute !== "error" ? mapRoute.path : null}
              onPick={(which, lat, lng) => (which === "from" ? from : to).setPin(lat, lng)}
              hint={ui.mapHint}
              lang={lang}
              coverRef={panelRef}
            />

            <div className="gt-container gt-route-over">
              <div className="gt-route-panel" ref={panelRef}>
                <h2 id="transfer-calculator-title">{ui.calcTitle}</h2>

                {/* From and to: both accept any place in Georgia */}
                <div className="gt-route-ends">
                  <PlaceSearchField
                    field={from}
                    id="tf-pickup"
                    label={t("transfersPage.pickupLabel") || "საიდან"}
                    placeholder={ui.pickupSearchPlaceholder}
                    dot="start"
                    fieldRef={pickupRef}
                    inputRef={pickupInputRef}
                    isOpen={openField === "pickup"}
                    setOpen={openSetter("pickup")}
                    ui={ui}
                    lang={lang}
                    getLocationLabel={getLocationLabel}
                  />

                  <button
                    type="button"
                    className="gt-route-swap"
                    onClick={handleSwapLocations}
                    disabled={!canSwap}
                    title={ui.swap}
                    aria-label={ui.swap}
                  >
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 17V4M3 8l4-4 4 4M17 7v13M13 16l4 4 4-4" />
                    </svg>
                  </button>

                  <PlaceSearchField
                    field={to}
                    id="tf-dropoff"
                    label={t("transfersPage.dropoffLabel") || "სად"}
                    placeholder={ui.dropoffSearchPlaceholder}
                    dot="end"
                    fieldRef={dropoffRef}
                    inputRef={dropoffInputRef}
                    isOpen={openField === "dropoff"}
                    setOpen={openSetter("dropoff")}
                    ui={ui}
                    lang={lang}
                    getLocationLabel={getLocationLabel}
                  />
                </div>

                {(from.error || to.error) && <p className="tf-input-error" role="alert">{ui.pickDropoff}</p>}

                <div className="gt-route-facts" aria-busy={routeLoading}>
                  {routeLoading ? (
                    <p className="gt-route-wait"><span className="tf-mini-radar" aria-hidden="true"><span /></span> {ui.calculating}</p>
                  ) : quote ? (
                    <dl>
                      <div><dt>{ui.distance}</dt><dd>{quote.distanceKm} {ui.km}</dd></div>
                      <div><dt>{ui.estTime}</dt><dd>{quote.formattedDuration}</dd></div>
                    </dl>
                  ) : (
                    <p>{ui.pickDropoff}</p>
                  )}
                </div>

                <div className="gt-route-pax">
                  <label htmlFor="tf-passengers">{ui.passengers}</label>
                  <div className="tf-stepper-wrap">
                    <button
                      type="button"
                      className="tf-stepper-btn"
                      onClick={() => setPassengers(passengers - 1)}
                      disabled={passengers <= 1}
                      aria-label={`${ui.passengers} −1`}
                    >
                      −
                    </button>
                    <input
                      id="tf-passengers"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={MAX_PASSENGERS}
                      value={passengerCount}
                      onChange={(e) => (e.target.value === "" ? setPassengerCount("") : setPassengers(parseInt(e.target.value, 10)))}
                      onBlur={() => setPassengerCount(String(passengers))}
                      required
                      className="tf-stepper-input"
                    />
                    <button
                      type="button"
                      className="tf-stepper-btn"
                      onClick={() => setPassengers(passengers + 1)}
                      disabled={passengers >= MAX_PASSENGERS}
                      aria-label={`${ui.passengers} +1`}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="gt-container">
            <div className="gt-route-cars" role="radiogroup" aria-label={ui.stepVehicle}>
              {fleetKeys.map((key) => {
                const data = TRANSFER_VEHICLES[key];
                const vMeta = t(`transfersPage.vehicles.${key}`) || {};
                const isSelected = selectedVehicleKey === key;
                const fits = data.capacityPax >= passengers;

                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-disabled={!fits}
                    onClick={() => fits && handleSelectVehicle(key)}
                    className={`gt-route-car${isSelected ? " is-selected" : ""}${fits ? "" : " is-unfit"}`}
                  >
                    <Image src={`/fleet/${key}.webp`} alt="" width={360} height={180} sizes="(max-width: 999px) 45vw, 300px" />
                    <b>{vMeta.name || data.nameKa}</b>
                    <small>
                      {fits
                        ? `${data.capacityPax}\u00a0${ui.pax}, ${data.capacityBags}\u00a0${ui.bags}`
                        : ui.maxPax.replace("{n}", data.capacityPax)}
                    </small>
                    {routeLoading ? (
                      <span className="tf-skel tf-skel--tile-price" aria-hidden="true" />
                    ) : (
                      <strong>{priceText(quote?.allVehiclePrices[key])}</strong>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="gt-route-details">
              <div>
                <label className="tf-label" htmlFor="tf-date">{t("transfersPage.dateLabel") || "მგზავრობის თარიღი"}</label>
                <DatePicker
                  id="tf-date"
                  value={transferDate}
                  onChange={(dStr) => setTransferDate(dStr)}
                  placeholder={t("transfersPage.datePlaceholder") || "აირჩიეთ თარიღი"}
                  direction="down"
                />
              </div>

              <div>
                <label className="tf-label" htmlFor="tf-time">{t("transfersPage.timeLabel") || "მგზავრობის / ფრენის დრო"}</label>
                <input
                  id="tf-time"
                  type="time"
                  value={transferTime}
                  onChange={(e) => setTransferTime(e.target.value)}
                  className="tf-input-styled"
                />
              </div>

              <div>
                <label className="tf-label" htmlFor="tf-name">{t("tourDetail.yourName") || "თქვენი სახელი"}</label>
                <input
                  id="tf-name"
                  type="text"
                  autoComplete="name"
                  placeholder={t("tourDetail.namePlaceholder") || "მაგ: გიორგი"}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="tf-input-styled"
                />
              </div>

              <div>
                <label className="tf-label" htmlFor="tf-phone">{t("transfersPage.phoneLabel") || "ტელეფონის ნომერი / WhatsApp"}</label>
                <input
                  id="tf-phone"
                  ref={phoneInputRef}
                  type="tel"
                  autoComplete="tel"
                  placeholder={t("transfersPage.phonePlaceholder") || "+995 5XX XX XX XX"}
                  value={contactPhone}
                  onChange={(e) => {
                    setContactPhone(e.target.value);
                    if (phoneError) setPhoneError("");
                  }}
                  required
                  aria-invalid={!!phoneError}
                  aria-describedby={phoneError ? "tf-phone-error" : undefined}
                  className={`tf-input-styled${phoneError ? " has-error" : ""}`}
                />
                {phoneError && (
                  <p id="tf-phone-error" className="tf-input-error" role="alert">
                    {phoneError}
                  </p>
                )}
              </div>

              <div className="tf-field-full">
                <label className="tf-label" htmlFor="tf-notes">{t("transfersPage.flightLabel") || "ფრენის ნომერი / შენიშვნა"}</label>
                <input
                  id="tf-notes"
                  type="text"
                  placeholder={t("transfersPage.flightPlaceholder") || "მაგ: ფრენის ნომერი TK382, 3 ჩემოდანი..."}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="tf-input-styled"
                />
              </div>
            </div>

            <div className="gt-route-book">
              <div className="gt-route-trip">
                <b>{from.name || "—"} – {to.name || "—"}</b>
                <span>
                  {[selectedVehicleName, `${passengers}\u00a0${ui.pax}`, formatTripDate(transferDate, lang), transferTime].filter(Boolean).join(", ")}
                </span>
              </div>
              <div className="gt-route-total" aria-live="polite">
                <span className="gt-sr-only">{ui.totalPrice}</span>
                {routeLoading ? (
                  <span className="tf-skel tf-skel--price" aria-hidden="true" />
                ) : (
                  <span key={`${quote?.priceGEL}-${selectedVehicleKey}`} className="gt-route-price">
                    <strong>{priceText(quote?.priceGEL)}</strong>
                    {quote?.priceGEL != null && currency !== "GEL" && (
                      <small>≈ {formatCurrency(quote.priceGEL, lang)}</small>
                    )}
                  </span>
                )}
              </div>
              <button type="submit" className="gt-route-submit" disabled={isSubmitting} aria-busy={isSubmitting}>
                <WhatsAppIcon />
                <span>{isSubmitting ? t("tourDetail.sending") : t("transfersPage.submitBtn") || "დაჯავშნა WhatsApp-ზე"}</span>
              </button>
              {!routeLoading && quote?.kind && quote.kind !== "fixed" ? (
                <p className="gt-route-note">
                  {quote.kind === "estimate" ? ui.estimateNote : quote.kind === "operator" ? ui.operatorNote : ui.notServedNote}
                </p>
              ) : null}
            </div>

            <ul className="gt-route-promises">
              {[ui.cancellation, ui.payOnArrival, ui.confirmed, ui.privateCar].map((text) => (
                <li key={text}><CheckIcon size={18} /> <span>{text}</span></li>
              ))}
            </ul>
          </div>
        </form>
      </section>

      {/* Server-rendered routes and prices from the page. */}
      {children}

      {/* Fleet: the four vehicles on one line, at their real relative sizes */}
      <section className="gt-lineup" aria-labelledby="fleet-title">
        <div className="gt-container">
          <div className="gt-lineup-head">
            <div>
              <h2 id="fleet-title">{t("transfersPage.fleetTitle")}</h2>
              <p>{t("transfersPage.fleetDesc")}</p>
            </div>
            {quote ? (
              <p className="gt-lineup-note">
                {ui.fleetPrice} <span>{from.name} – {to.name}</span>
              </p>
            ) : null}
          </div>
          <ul className="gt-lineup-cars">
            {VEHICLES_BY_CAPACITY.map((key) => {
              const data = TRANSFER_VEHICLES[key];
              const name = ui.fleetNames[key];
              const [width, height] = FLEET_PHOTO_SIZE[key];

              return (
                <li key={key}>
                  <div className="gt-lineup-photo">
                    <Image src={`/fleet/${key}.webp`} alt="" width={width} height={height} sizes="360px" />
                  </div>
                  <div className="gt-lineup-info">
                    <h3>{name}</h3>
                    <p><UsersIcon size={20} /> {ui.fleetPax.replace("{n}", data.capacityPax)}</p>
                    <p><LuggageIcon size={20} /> {ui.fleetBags.replace("{n}", data.capacityBags)}</p>
                    <div className="gt-lineup-foot">
                      {routeLoading ? (
                        <span className="tf-skel tf-skel--tile-price" aria-hidden="true" />
                      ) : (
                        <strong>{priceText(quote?.allVehiclePrices[key])}</strong>
                      )}
                      <button
                        type="button"
                        aria-label={`${t("transfersPage.selectVehicle")}: ${name}`}
                        onClick={() => {
                          handleSelectVehicle(key);
                          document.getElementById("transfer-calculator")?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        {t("transfersPage.selectVehicle")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <WhyTransfers photo={whyPhoto} />

      {/* Server-rendered questions and answers from the page. */}
      {afterPerks}

      <Footer />
    </div>
  );
}
