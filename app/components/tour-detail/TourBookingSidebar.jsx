"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "../../lib/i18n/LanguageContext";
import { useCurrency } from "../../lib/currency/CurrencyContext";
import { asLocalizedText } from "../../lib/toursShared";
import { interpolate } from "../../lib/i18n/translateCore";
import { PHONE_DISPLAY, PHONE_TEL, whatsappHref } from "../../lib/shared";
import TourPrice from "../TourPrice";
import DatePicker from "../DatePicker";
import { GiftIcon, LocationIcon, PhoneIcon, ShieldCheckIcon, WalletIcon, WhatsAppIcon } from "../Icons";
import { VEHICLES, VEHICLE_KEYS } from "../../lib/vehicles";
import { firstBookableDate } from "../../lib/bookingLeadTime";

export default function TourBookingSidebar({
  tour,
  bookingSidebarRef,
  hasGroupSupport,
  hasPrivateSupport,
  hasGroupDates,
  groupDatesIso = [],
  tourType,
  handleTourTypeChange,
  groupUnitPrice,
  privateTotalPrice,
  vehiclePrices = {},
  selectedVehicle = "",
  setSelectedVehicle,
  bookingName,
  setBookingName,
  selectedDate,
  setSelectedDate,
  bookingPeople,
  setBookingPeople,
  peopleMin,
  peopleMax,
  freeSeatsForSelected,
  bookingPhone,
  setBookingPhone,
  phoneError,
  setPhoneError,
  messengerPref,
  setMessengerPref,
  bookingNotes,
  setBookingNotes,
  couponCodeInput,
  setCouponCodeInput,
  setCouponError,
  appliedCoupon,
  discountAmount,
  handleRemoveCoupon,
  handleApplyCoupon,
  couponError,
  couponSuccess,
  baseTotalPrice,
  totalPrice,
  peopleCount,
  bookingSubmitting,
  handleBookingSubmit,
  handleFormStart,
  handleFormInvalid,
  onWhatsappBooking,
  bookingError = "",
  dateError = "",
  setDateError,
  user,
}) {
  const { t, lang } = useLanguage();
  const { format } = useCurrency();
  const pathname = usePathname();
  const tourTitle = asLocalizedText(tour.title, lang);
  // The same request as the form, as a prefilled WhatsApp message: many
  // visitors would rather write than fill in a form.
  const waBookingText = selectedDate
    ? interpolate(t("tourDetail.bookingFallbackWa"), { title: tourTitle, date: selectedDate, people: bookingPeople || peopleMin })
    : interpolate(t("tourCard.waMessage"), { title: tourTitle });
  // Back to this form after signing in (the login page honours ?next=).
  const loginHref = `/login?next=${encodeURIComponent(`${pathname || ""}#tour-booking-form`)}`;
  // Contact channel and notes are optional: kept behind one toggle so
  // the form shows only what a booking needs. Opens by itself when in use.
  const [moreOpen, setMoreOpen] = useState(false);
  const showMore = moreOpen || Boolean(bookingNotes);
  // The coupon box took a fifth of the form for a field most bookings leave
  // empty; it now opens on request, and by itself once a code is in play.
  const [couponOpen, setCouponOpen] = useState(false);
  const offeredVehicles = VEHICLE_KEYS.filter((key) => vehiclePrices[key] != null);
  const vehicleName = (key) => t(`transfersPage.vehicles.${key}.name`) || VEHICLES[key]?.nameKa || key;

  // Every statement here matches the site FAQ and tour data. Cancellation
  // uses the FAQ's 48-hour window (the sidebar previously said 24 hours).
  const trustItems = [
    { key: "cancel", icon: <ShieldCheckIcon size={16} />, text: t("tourDetail.trustCancel") },
    { key: "pay", icon: <WalletIcon size={16} />, text: t("tourDetail.trustPay") },
    { key: "pickup", icon: <LocationIcon size={16} />, text: t("tourDetail.trustPickup") },
    { key: "confirm", icon: <WhatsAppIcon size={16} />, text: t("tourDetail.trustConfirm") },
  ];

  return (
    <aside className="tp-side" ref={bookingSidebarRef} id="mobile-booking-target">
      <div className="tp-book">
        <form
          className="tp-form"
          onSubmit={handleBookingSubmit}
          id="tour-booking-form"
          onFocusCapture={handleFormStart}
          onPointerDownCapture={handleFormStart}
          onInvalidCapture={handleFormInvalid}
        >
          <h2>{t("tourDetail.onlineBooking")}</h2>
          <p className="tp-form-sub">{t("tourDetail.formSubtitle")}</p>

          {/* The price and the group / private choice are one control. */}
          <div className="tp-field">
            <span className="tp-label" id="booking-type-label">{t("tourDetail.tourType")}</span>
            <div className="tp-types" role="radiogroup" aria-labelledby="booking-type-label">
              {hasGroupSupport && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={tourType === "group"}
                  className={`tp-option${tourType === "group" ? " is-active" : ""}`}
                  onClick={() => handleTourTypeChange("group")}
                  disabled={!hasGroupDates}
                >
                  <span className="tp-option-text">
                    <strong>{t("tourDetail.groupTour")}</strong>
                    <small>{hasGroupDates ? t("tourDetail.fixedSchedule") : t("tourDetail.notScheduled")}</small>
                  </span>
                  <span className="tp-option-price">
                    {tour.priceGroup ? <TourPrice price={tour.priceGroup} lang={lang} variant="card" /> : "—"}
                  </span>
                </button>
              )}
              {hasPrivateSupport && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={tourType === "private"}
                  className={`tp-option${tourType === "private" ? " is-active" : ""}`}
                  onClick={() => handleTourTypeChange("private")}
                >
                  <span className="tp-option-text">
                    <strong>{t("tourDetail.privateTour")}</strong>
                    <small>{t("tourDetail.onlyYourGroup")}</small>
                  </span>
                  <span className="tp-option-price">
                    {tour.pricePrivate ? <TourPrice price={tour.pricePrivate} lang={lang} variant="card" /> : t("tourDetail.byAgreement")}
                  </span>
                </button>
              )}
            </div>
          </div>

          {tourType === "private" && offeredVehicles.length > 0 && (
            <div className="tp-field">
              <span className="tp-label" id="booking-vehicle-label">{t("tourDetail.chooseVehicle")}</span>
              <div className="tp-types" role="radiogroup" aria-labelledby="booking-vehicle-label">
                {offeredVehicles.map((key) => {
                  const capacity = VEHICLES[key].capacityPax;
                  const tooSmall = peopleCount > capacity;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={selectedVehicle === key}
                      className={`tp-option tp-option--car${selectedVehicle === key ? " is-active" : ""}`}
                      onClick={() => setSelectedVehicle?.(key)}
                      disabled={tooSmall}
                      title={tooSmall ? interpolate(t("transfersPage.capacityPax"), { count: capacity }) : undefined}
                    >
                      <span className="tp-car"><Image src={VEHICLES[key].img} alt="" width={64} height={40} /></span>
                      <span className="tp-option-text">
                        <strong>{vehicleName(key)}</strong>
                        <small>{interpolate(t("transfersPage.capacityPax"), { count: capacity })}</small>
                      </span>
                      <span className="tp-option-price">{format(vehiclePrices[key], lang)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="tp-field">
            <label htmlFor="booking-date">{t("tourDetail.departureDate")}</label>
            <DatePicker
              id="booking-date"
              value={selectedDate}
              onChange={(value) => {
                setSelectedDate(value);
                setDateError?.("");
              }}
              placeholder={t("tourDetail.selectDatePlaceholder")}
              availableDates={tourType === "group" ? groupDatesIso : null}
              minDate={firstBookableDate(tour.startTime)}
              highlightDates={groupDatesIso}
              highlightLabel={t("datePicker.groupDeparture")}
              anyDayLabel={tourType === "private" ? t("datePicker.anyDay") : undefined}
            />
            {tourType === "private" && <p className="tp-hint">{t("tourDetail.privateDateHint")}</p>}
            {dateError && (
              <p role="alert" className="tp-error">
                {dateError}
              </p>
            )}
          </div>

          <div className="tp-field">
            <label htmlFor="booking-people">{t("tourDetail.peopleCount")}</label>
            <input
              id="booking-people"
              type="number"
              inputMode="numeric"
              min={peopleMin}
              max={peopleMax}
              placeholder="2"
              value={bookingPeople}
              onChange={(e) => {
                const v = e.target.value;
                const n = parseInt(v, 10);
                if (v !== "" && !isNaN(n) && n > peopleMax) setBookingPeople(String(peopleMax));
                else setBookingPeople(v);
              }}
              required
            />
            {tourType === "group" && freeSeatsForSelected != null && (
              <p className="tp-hint">
                {interpolate(t("tourDetail.groupSeatsHint"), { seats: freeSeatsForSelected, max: peopleMax })}
              </p>
            )}
          </div>

          <div className="tp-field">
            <label htmlFor="booking-phone">{t("tourDetail.phoneLabel")}</label>
            <input
              id="booking-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              placeholder="+995 5XX XX XX XX"
              value={bookingPhone}
              onChange={(e) => {
                setBookingPhone(e.target.value);
                if (phoneError) setPhoneError("");
              }}
              aria-invalid={phoneError ? "true" : undefined}
              aria-describedby={phoneError ? "booking-phone-error" : undefined}
              required
            />
            {phoneError && (
              <p id="booking-phone-error" role="alert" className="tp-error">
                {phoneError}
              </p>
            )}
          </div>

          <div className="tp-field">
            {/* Optional, so it comes after the fields a booking needs: the server
                books it as "Guest" and the team confirms by phone. */}
            <label htmlFor="booking-name">
              {t("tourDetail.yourName")} <span className="tp-optional">{t("tourDetail.nameOptional")}</span>
            </label>
            <input
              id="booking-name"
              type="text"
              autoComplete="name"
              placeholder={t("tourDetail.namePlaceholder")}
              value={bookingName}
              onChange={(e) => setBookingName(e.target.value)}
            />
          </div>

          {/* Coupons are for signed-in visitors only. A signed-out visitor saw an
              empty code field, left to look for a code and got "sign in" back;
              now they get the way to the discount instead. */}
          {!user && !appliedCoupon ? (
            <Link href={loginHref} className="tp-guest">
              <GiftIcon size={18} />
              <span>{t("tourDetail.guestCoupon")}</span>
            </Link>
          ) : (
          <details
            className="tp-more"
            open={couponOpen || Boolean(appliedCoupon || couponError || couponCodeInput)}
            onToggle={(e) => setCouponOpen(e.currentTarget.open)}
          >
            <summary>
              {t("bookingCoupon.title")}
              {appliedCoupon && <span className="tp-coupon-tag"> ✓ {appliedCoupon.discount || 10}% OFF</span>}
            </summary>
          <div className="tp-coupon">

            {appliedCoupon ? (
              <div className="tp-coupon-on">
                <div className="tp-coupon-info">
                  <span className="tp-coupon-code">{appliedCoupon.code}</span>
                  <span className="tp-coupon-desc">
                    {t("bookingCoupon.discountApplied")} (-{format(discountAmount, lang)})
                  </span>
                </div>
                <button type="button" className="tp-coupon-btn" onClick={handleRemoveCoupon}>
                  {t("bookingCoupon.remove")}
                </button>
              </div>
            ) : (
              <div className="tp-coupon-wrap">
                <div className="tp-coupon-row">
                  <input
                    id="booking-coupon"
                    type="text"
                    placeholder={t("bookingCoupon.placeholder")}
                    value={couponCodeInput}
                    onChange={(e) => {
                      setCouponCodeInput(e.target.value);
                      setCouponError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyCoupon();
                      }
                    }}
                    className="tp-coupon-input"
                  />
                  <button type="button" className="tp-coupon-btn" onClick={() => handleApplyCoupon()}>
                    {t("bookingCoupon.applyBtn")}
                  </button>
                </div>

                {user && (
                  <button type="button" className="tp-coupon-quick" onClick={() => handleApplyCoupon("WELCOME10")}>
                    <span>{t("bookingCoupon.useMyWelcome")}</span>
                    <span className="tp-coupon-tag">{t("bookingCoupon.apply")}</span>
                  </button>
                )}

                {couponError && <p className="tp-error" role="alert">{couponError}</p>}
                {couponSuccess && <p className="tp-ok">{couponSuccess}</p>}
              </div>
            )}
          </div>
          </details>
          )}

          <details className="tp-more" open={showMore} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
            <summary>{t("tourDetail.moreOptions")}</summary>

            <div className="tp-field">
              <label htmlFor="booking-contact">{t("tourDetail.preferredContact")}</label>
              <select id="booking-contact" value={messengerPref} onChange={(e) => setMessengerPref(e.target.value)}>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Viber">Viber</option>
                <option value="Telegram">Telegram</option>
                <option value="Direct Call">{t("tourDetail.phoneCall")}</option>
              </select>
            </div>

            <div className="tp-field">
              <label htmlFor="booking-notes">{t("tourDetail.notesLabel")}</label>
              <textarea
                id="booking-notes"
                rows={2}
                placeholder={t("tourDetail.notesPlaceholder")}
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
              />
            </div>
          </details>

          {baseTotalPrice > 0 && (
            <div className="tp-total">
              <div className="tp-total-label">
                <span>{t("tourDetail.totalCost")}</span>
                <small>
                  {tourType === "group"
                    ? interpolate(t("tourDetail.groupPriceCalc"), { price: groupUnitPrice, count: peopleCount })
                    : selectedVehicle
                      ? `${vehicleName(selectedVehicle)} · ${t("tourDetail.privatePriceCalc")}`
                      : t("tourDetail.privatePriceCalc")}
                </small>
              </div>
              <div className="tp-total-values">
                {appliedCoupon && discountAmount > 0 ? (
                  <div className="tp-total-off">
                    <span className="tp-total-old">{format(baseTotalPrice, lang)}</span>
                    <span className="tp-coupon-tag">-{appliedCoupon.discount || 10}%</span>
                    <strong className="tp-total-amount">{format(totalPrice, lang)}</strong>
                  </div>
                ) : (
                  <strong className="tp-total-amount">{format(totalPrice, lang)}</strong>
                )}
              </div>
            </div>
          )}

          <button type="submit" className="gt-btn gt-btn--cta gt-btn--lg gt-btn--block tp-submit" disabled={bookingSubmitting} aria-busy={bookingSubmitting || undefined}>
            <span>
              {bookingSubmitting ? t("tourDetail.sending") : `${t("tourDetail.bookNow")}${totalPrice > 0 ? ` — ${format(totalPrice, lang)}` : ""}`}
            </span>
          </button>

          <a
            href={whatsappHref(waBookingText)}
            target="_blank"
            rel="noopener noreferrer"
            className="gt-btn gt-btn--outline gt-btn--block tp-wa"
            onClick={onWhatsappBooking}
          >
            <WhatsAppIcon size={18} />
            <span>{t("tourDetail.orWhatsapp")}</span>
          </a>

          {bookingError && (
            <div className="tp-failed" role="alert">
              <strong>{t("tourDetail.bookingFailedTitle")}</strong>
              <p>{t("tourDetail.bookingFailedText")}</p>
              <a href={whatsappHref(bookingError)} target="_blank" rel="noopener noreferrer" className="gt-btn gt-btn--block gt-btn--wa">
                <WhatsAppIcon size={18} />
                {t("tourDetail.sendOnWhatsapp")}
              </a>
            </div>
          )}

          <ul className="tp-trust">
            {trustItems.map((item) => (
              <li key={item.key}>
                {item.icon}
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </form>

        <a href={`tel:${PHONE_TEL}`} className="gt-link tp-call">
          <PhoneIcon size={17} />
          <span dir="ltr">{PHONE_DISPLAY}</span>
        </a>
      </div>

      {/* Desktop only (tour-page.css): follows the reader once the form has scrolled away. */}
      <div className="tp-summary">
        <p className="tp-summary-title">{tourTitle}</p>
        {(tour.priceGroup || tour.pricePrivate) && (
          <div className="tp-summary-price">
            <small>{tourType === "private" ? t("tourCard.privateLabel") : t("tourCard.perPersonGroup")}</small>
            <TourPrice
              price={tourType === "private" ? tour.pricePrivate || tour.priceGroup : tour.priceGroup || tour.pricePrivate}
              lang={lang}
              variant="bar"
              compact
            />
          </div>
        )}
        <a href="#tour-booking-form" className="gt-btn gt-btn--gold gt-btn--block">{t("tourDetail.bookNow")}</a>
        <a
          href={whatsappHref(interpolate(t("tourCard.waMessage"), { title: tourTitle }))}
          target="_blank"
          rel="noopener noreferrer"
          className="gt-btn gt-btn--outline gt-btn--block"
        >
          <WhatsAppIcon size={18} />
          WhatsApp
        </a>
      </div>
    </aside>
  );
}
