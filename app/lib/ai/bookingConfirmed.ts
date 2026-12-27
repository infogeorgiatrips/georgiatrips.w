// The one message a customer gets when their booking is confirmed: that it is,
// and the few facts of the trip. Fixed words, never the model's: on 2026-12-27
// a customer was told twice, each time with other details, and was then asked
// to confirm what they had ordered themselves.

import { georgianDate } from "./tripFacts.ts";
import { CAR_NAMES } from "./tourOffer.ts";

export interface ConfirmedTrip {
  type: string;
  tourTitle?: string;
  pickup?: string;
  dropoff?: string;
  vehicle?: string;
  date: string;
  time?: string;
  adults?: number | string;
  children?: number | string;
  price?: number | string;
  currency?: string;
}

type Words = Record<"done" | "tour" | "transfer" | "date" | "people" | "pickup" | "car" | "price" | "bye", string>;
const T: Record<string, Words> = {
  ka: { done: "თქვენი ჯავშანი დადასტურდა! ✅", tour: "ტური", transfer: "ტრანსფერი", date: "თარიღი", people: "ადამიანების რაოდენობა", pickup: "აყვანა", car: "მანქანა", price: "ფასი", bye: "გმადლობთ, რომ Georgia Trips აირჩიეთ!" },
  en: { done: "Your booking is confirmed! ✅", tour: "Tour", transfer: "Transfer", date: "Date", people: "People", pickup: "Pickup", car: "Car", price: "Price", bye: "Thank you for choosing Georgia Trips!" },
  ru: { done: "Ваше бронирование подтверждено! ✅", tour: "Тур", transfer: "Трансфер", date: "Дата", people: "Количество человек", pickup: "Откуда забираем", car: "Автомобиль", price: "Цена", bye: "Спасибо, что выбрали Georgia Trips!" },
  uk: { done: "Ваше бронювання підтверджено! ✅", tour: "Тур", transfer: "Трансфер", date: "Дата", people: "Кількість осіб", pickup: "Звідки забираємо", car: "Автомобіль", price: "Ціна", bye: "Дякуємо, що обрали Georgia Trips!" },
  tr: { done: "Rezervasyonunuz onaylandı! ✅", tour: "Tur", transfer: "Transfer", date: "Tarih", people: "Kişi sayısı", pickup: "Alınış yeri", car: "Araç", price: "Fiyat", bye: "Georgia Trips'i seçtiğiniz için teşekkürler!" },
  ar: { done: "تم تأكيد حجزكم! ✅", tour: "الجولة", transfer: "النقل", date: "التاريخ", people: "عدد الأشخاص", pickup: "مكان الانطلاق", car: "السيارة", price: "السعر", bye: "شكرًا لاختياركم Georgia Trips!" },
  he: { done: "ההזמנה שלכם אושרה! ✅", tour: "טיול", transfer: "הסעה", date: "תאריך", people: "מספר אנשים", pickup: "מקום איסוף", car: "רכב", price: "מחיר", bye: "תודה שבחרתם ב-Georgia Trips!" },
};
const INTL: Record<string, string> = { en: "en-GB", ru: "ru-RU", uk: "uk-UA", tr: "tr-TR", ar: "ar-u-nu-latn", he: "he-IL" };
const SIGNS: Record<string, string> = { GEL: "₾", USD: "$", EUR: "€", GBP: "£" };

export function bookingConfirmedText(trip: ConfirmedTrip, language: string): string {
  const code = T[language] ? language : "en";
  const t = T[code];
  const day = code === "ka" ? georgianDate(trip.date) : new Date(`${trip.date}T12:00:00Z`).toLocaleDateString(INTL[code], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const people = (Number(trip.adults) || 0) + (Number(trip.children) || 0);
  const car = trip.vehicle && CAR_NAMES[code][trip.vehicle as keyof (typeof CAR_NAMES)[string]];
  const transfer = trip.type === "transfer";
  const lines = [
    transfer ? `${t.transfer}: ${trip.pickup} → ${trip.dropoff}` : `${t.tour}: ${trip.tourTitle}`,
    `${t.date}: ${day}${trip.time ? `, ${trip.time}` : ""}`,
    people > 0 && `${t.people}: ${people}`,
    !transfer && trip.pickup && `${t.pickup}: ${trip.pickup}`,
    car && `${t.car}: ${car}`,
    Number(trip.price) > 0 && `${t.price}: ${trip.price} ${SIGNS[trip.currency || "GEL"] || trip.currency}`,
  ].filter(Boolean);
  return `${t.done}\n\n${lines.map((l) => `• ${l}`).join("\n")}\n\n${t.bye}`;
}

// ── What the model must not add to it ────────────────────────────────

// Says (again) that the booking is confirmed, or asks the customer to confirm.
const CONFIRMING = /დასტურ|dadast|confirm|подтвер|підтвер|onayla|تأكيد|تؤكد|مؤكد|אישר|אשר|מאושר/iu;
const ASKING = /(?:გთხოვ\p{L}*,?\s+(?:რომ\s+)?და\p{L}*დასტურ|დაადასტურ(?:ოთ|ეთ|ებთ))|(?:please|kindly|can you|could you)[^.!?]*\bconfirm\b|подтвердите|підтвердіть|onaylay|يرجى[^.!?؟]*(?:تأكيد|التأكيد)|אנא אשר/iu;
const sentences = (text: string) => text.split(/(?<=[.!?؟])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const without = (text: string, pattern: RegExp) => {
  const all = sentences(text);
  const rest = all.filter((s) => !pattern.test(s));
  return rest.length === all.length ? text.trim() : rest.join(" ");
};
/** The manager's words for the customer besides the confirmation ("bring warm clothes"). */
export const besidesConfirmation = (reply: string) => without(String(reply || ""), CONFIRMING);
/** The same reply without "please confirm": the trip is confirmed already. */
export const withoutAsking = (reply: string) => without(String(reply || ""), ASKING);
