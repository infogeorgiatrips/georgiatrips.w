// GetYourGuide's booking e-mails → confirmed bookings (getYourGuide.js), and
// bookings the admin types in (newBookings.js). The mail has the layout of a
// real one; the customer, phone and reference are made up.
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const at = (p) => new URL(`../../app/lib/${p}`, import.meta.url).href;
let docs, down, backup, alerts, telegram;
beforeEach(() => {
  docs = new Map();
  backup = new Map();
  alerts = [];
  telegram = [];
  down = false;
});

const up = () => {
  if (down) throw new Error("Firestore down");
};
const SERVER_TIME = Symbol("time");
mock.module(at("server/serverStore.js"), {
  exports: {
    SERVER_TIME,
    createDoc: async (_c, id, data) => (up(), docs.has(id) ? false : (docs.set(id, data), true)),
    readDoc: async (_c, id) => (up(), docs.get(id) || null),
    writeDoc: async (_c, id, data) => (up(), void docs.set(id, { ...docs.get(id), ...data })),
  },
});
mock.module(at("server/bookingBackup.js"), {
  exports: { readBackup: async (id) => backup.get(id) || null, saveBackup: async (b) => (backup.set(b.bookingId, b), true) },
});
mock.module(at("server/notifyBooking.js"), {
  exports: { notifyNewBooking: async (b, note) => void alerts.push({ b, note }), sendTelegram: async (t) => void telegram.push(t) },
});

const { importPartnerMails, isFromGetYourGuide, isNewBookingMail, parseBookingText, parseDate, parsePrice } = await import("../../app/lib/server/getYourGuide.js");
const { parseManualBooking } = await import("../../app/lib/server/newBookings.js");
const { customerMessage } = await import("../../app/lib/customerMessages.js");

const REF = "GYGTEST12345";
// As copied from Gmail: icon names, a link around the reference, map links.
const COPIED = `logo
Hi Supply Partner, great news!
Your offer has been booked:
From Batumi: Goderdzi Pass & Mountain Adjara 4x4 Jeep Tour
From Batumi: Goderdzi Pass & Mountain Adjara 4x4 Jeep Tour

Shared Group Tour

ticket-booking
Reference number

[${REF}](https://mail.example.com/ls/click?upn=abc-3D)
calendar
Date

December 28, 2099, 10:00 AM
users
Number of participants

1 x Adult (Age 18 - 99)
single-person
Main customer

Jane Price
customer-abc123@reply.getyourguide.com
Phone: +27600000000
Language: English
globe
Tour language

English (Driver)
pin
Pickup

Test Hotel Block C, [Test Street, Batumi, Georgia](https://www.google.com/maps/search/x)
[Open in Google Maps](https://mail.example.com/x)
currency
Price

$ 110.00`;

// The same mail with the labels and values in one line each, as a table comes out.
const TABLE = `Hi Supply Partner, great news!
Your offer has been booked:
Goderdzi Tour
Private Tour
Reference number ${REF}
Date December 28, 2099, 2:30 PM
Number of participants 2 x Adults (Age 18 - 99) 1 x Child (Age 4 - 17)
Main customer Jane Doe
customer-abc123@reply.getyourguide.com
Phone: +27 60 000 0000
Language: Russian
Tour language English (Driver)
Pickup Test Hotel
Price € 1,110.50`;

const AUTH = "mx.google.com; dkim=pass header.i=@notification.getyourguide.com header.s=s1; spf=pass smtp.mailfrom=x; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=getyourguide.com";
const mail = (extra = {}) => ({
  id: "m1",
  threadId: "t1",
  receivedAt: 1000,
  fromEmail: "do-not-reply@notification.getyourguide.com",
  subject: `Booking - S761815 - ${REF}`,
  auth: AUTH,
  folder: "Inbox",
  texts: [COPIED],
  ...extra,
});

test("every detail of the mail is read", () => {
  assert.deepEqual(parseBookingText(COPIED), {
    reference: REF,
    title: "From Batumi: Goderdzi Pass & Mountain Adjara 4x4 Jeep Tour",
    option: "Shared Group Tour",
    date: "2099-12-28",
    time: "10:00",
    participants: "1 x Adult (Age 18 - 99)",
    adults: 1,
    children: 0,
    name: "Jane Price",
    email: "customer-abc123@reply.getyourguide.com",
    phone: "+27600000000",
    language: "English",
    tourLanguage: "English (Driver)",
    pickup: "Test Hotel Block C, Test Street, Batumi, Georgia",
    total: 110,
    currency: "USD",
  });
  const table = parseBookingText(TABLE);
  assert.equal(table.name, "Jane Doe");
  assert.equal(table.time, "14:30");
  assert.deepEqual([table.adults, table.children, table.total, table.currency], [2, 1, 1110.5, "EUR"]);
  assert.equal(parseBookingText("Hello"), null);
  assert.equal(parseBookingText(COPIED.replace("$ 110.00", "soon")), null);
});

test("prices and dates in the forms they come in", () => {
  assert.deepEqual(parsePrice("110,00 €"), { total: 110, currency: "EUR" });
  assert.deepEqual(parsePrice("USD 1,110"), { total: 1110, currency: "USD" });
  assert.equal(parsePrice("CA$ 110.00"), null);
  assert.deepEqual(parseDate("28 December 2099, 12:15 AM"), { date: "2099-12-28", time: "00:15" });
  assert.equal(parseDate("tomorrow"), null);
});

test("the mail becomes a confirmed booking with 30% taken off, once", async () => {
  assert.deepEqual([...(await importPartnerMails([mail()], "us@example.com"))], ["m1"]);
  const b = docs.get(REF);
  assert.equal(b.status, "confirmed");
  assert.equal(b.pricing.totalPrice, 110);
  assert.equal(b.pricing.currency, "USD");
  assert.equal(b.pricing.commissionPercent, 30);
  assert.equal(b.pricing.commissionAmount, 33);
  assert.equal(b.pricing.netAmount, 77);
  assert.equal(b.customer.phone, "+27600000000");
  assert.equal(b.trip.totalPeople, 1);
  assert.equal(b.source.utm_source, "getyourguide");
  assert.equal(alerts.length, 1);
  // Firestore refuses undefined values.
  const check = (v, path) => (v && typeof v === "object" ? Object.entries(v).forEach(([k, x]) => check(x, `${path}.${k}`)) : assert.notEqual(v, undefined, path));
  check(b, "booking");

  assert.equal((await importPartnerMails([mail()], "")).size, 0);
  assert.equal(alerts.length, 1);
  // Paid on GetYourGuide: the customer is not asked to pay on the day.
  assert.doesNotMatch(customerMessage("confirm", b), /Total/);
});

test("only mail Gmail verified as GetYourGuide's counts", async () => {
  for (const extra of [
    { auth: "" },
    { auth: AUTH.replace("dmarc=pass", "dmarc=fail") },
    { auth: AUTH.replace("header.from=getyourguide.com", "header.from=evil.com") },
    { auth: AUTH.replace("mx.google.com", "mx.evil.com") },
    { fromEmail: "do-not-reply@getyourguide.com.evil.com" },
    { fromEmail: "customer-abc@reply.getyourguide.com" },
    { folder: "Spam" },
  ]) {
    assert.equal(isFromGetYourGuide(mail(extra)), false, JSON.stringify(extra));
    await importPartnerMails([mail(extra)], "");
  }
  assert.equal(docs.size, 0);
});

test("a change or cancellation never creates or alters a booking, it warns", async () => {
  const cancel = mail({ id: "m2", receivedAt: 2000, subject: `Booking canceled - S761815 - ${REF}` });
  assert.equal(isNewBookingMail(cancel), false);
  assert.equal(isNewBookingMail(mail({ texts: [COPIED.replace("Your offer has been booked", "This booking was cancelled")] })), false);
  await importPartnerMails([cancel], "");
  assert.equal(docs.size, 0);
  // Given out of order, the booking still comes first.
  await importPartnerMails([cancel, mail()], "");
  assert.equal(docs.get(REF).status, "confirmed");
  assert.equal(docs.get(REF).partnerUpdate.subject, cancel.subject);
  // Read again after the admin has seen it: no new warning.
  docs.get(REF).partnerUpdate.seen = true;
  await importPartnerMails([mail(), cancel], "");
  assert.equal(docs.get(REF).partnerUpdate.seen, true);
});

test("a mail that cannot be read is reported, not guessed", async () => {
  await importPartnerMails([mail({ texts: ["Your offer has been booked: something new"] })], "");
  assert.equal(docs.size, 0);
  assert.match(telegram[0], new RegExp(REF));
});

test("Firestore down: kept in the backup, told once", async () => {
  down = true;
  await importPartnerMails([mail()], "");
  await importPartnerMails([mail()], "");
  assert.ok(backup.has(REF));
  assert.equal(alerts.length, 1);
});

test("the button adds upcoming tours only and tells what happened", async () => {
  const total = { created: 0, existing: 0, past: 0, unreadable: [] };
  const past = mail({ id: "m3", subject: "Booking - S1234 - GYGTESTOLD11", texts: [COPIED.replaceAll(REF, "GYGTESTOLD11").replace("2099", "2020")] });
  await importPartnerMails([mail(), past], "", { upcomingOnly: true, notify: false, total });
  assert.deepEqual(total, { created: 1, existing: 0, past: 1, unreadable: [] });
  assert.equal(alerts.length, 0);
});

const FORM = { type: "tour", status: "confirmed", source: "phone", tourTitle: "ტური", date: "2099-01-02", time: "09:00", adults: "2", children: "1", name: "ნინო", phone: "+995555000000", price: "250", currency: "GEL", language: "ka" };

test("a booking typed in by hand", () => {
  const tour = parseManualBooking(FORM, "a@example.com");
  assert.match(tour.bookingId, /^GT-/);
  assert.equal(tour.status, "confirmed");
  assert.equal(tour.trip.totalPeople, 3);
  assert.equal(tour.pricing.netAmount, 250);
  assert.match(customerMessage("confirm", tour), /ჯამი: ₾250/);

  const transfer = parseManualBooking({ ...FORM, type: "transfer", tourTitle: "", pickup: "A", dropoff: "B", vehicle: "sedan" }, "a");
  assert.equal(transfer.tourTitle, "Transfer: A → B");
  assert.equal(transfer.tourType, "private");

  const gyg = parseManualBooking({ ...FORM, source: "getyourguide", reference: REF.toLowerCase(), commissionPercent: "30", price: "110", currency: "USD" }, "a");
  assert.equal(gyg.bookingId, REF);
  assert.equal(gyg.pricing.netAmount, 77);
});

test("a form with something wrong is refused", () => {
  for (const extra of [{ date: "" }, { name: " " }, { phone: "12" }, { price: "-5" }, { price: "abc" }, { commissionPercent: "130" }, { tourTitle: "" }, { time: "25:00" }, { type: "transfer", pickup: "A" }]) {
    assert.throws(() => parseManualBooking({ ...FORM, ...extra }, "a"), (e) => e.status === 400, JSON.stringify(extra));
  }
});
