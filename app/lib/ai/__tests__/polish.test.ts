import { test } from "node:test";
import assert from "node:assert/strict";
import { mixedScript, polish } from "../polish.ts";
import { greetingWithIntro, languageCode, quickReply, requestReceivedText } from "../quick.ts";

test("polish: brand name, one emoji, no markdown, tidy spaces", () => {
  assert.equal(polish("გსურთ ტური GeorgiaPrips-თან ერთად? ✨🌟"), "გსურთ ტური Georgia Trips-თან ერთად? ✨");
  assert.equal(polish("**Price** is here , see [site](https://www.georgiatrips.ge/en)"), "Price is here, see site (https://www.georgiatrips.ge/en)");
  assert.equal(polish("Open https://www.georgiatrips.ge at 10:30"), "Open https://www.georgiatrips.ge at 10:30");
  assert.equal(polish("Georgia Trips 🇬🇪 team 🙏"), "Georgia Trips 🇬🇪 team");
  assert.equal(polish("Welcome to GeorgiaTrips! Write to infogeorgiatrips@gmail.com or @GeorgiaTrips"), "Welcome to Georgia Trips! Write to infogeorgiatrips@gmail.com or @GeorgiaTrips");
  assert.equal(polish("Джорджия Трипс и Georgian Trips"), "Georgia Trips и Georgia Trips");
  assert.equal(polish("our Georgia trips are fun"), "our Georgia trips are fun");
});

test("mixed scripts are noticed; Latin names are fine", () => {
  assert.equal(mixedScript("გმადლობთ, спасибо"), true);
  assert.equal(mixedScript("გმადლობთ! მოგვწერეთ WhatsApp-ზე, GeorgiaTrips."), false);
  assert.equal(mixedScript("Спасибо! Напишите нам в WhatsApp."), false);
});

test("fixed inbox texts", () => {
  assert.match(greetingWithIntro(quickReply("Hello 👋")!).reply, /virtual assistant/);
  assert.equal(languageCode("Georgian"), "ka");
  assert.equal(languageCode("ru"), "ru");
  assert.match(requestReceivedText("Russian", true)!, /Уточняем цену/);
  assert.equal(requestReceivedText("German", true), null);
});
