import { test } from "node:test";
import assert from "node:assert/strict";
import { asksFor, georgianDate, missingQuestion, otherWords, tripFacts } from "../tripFacts.ts";

const NOW = Date.UTC(2026, 11, 27, 10, 14); // 14:14 in Batumi
const read = (...texts: string[]) => {
  const { date, time, people } = tripFacts(texts.map((text) => ({ text, timestamp: NOW })), NOW);
  return [date, time, people];
};

test("facts: the real chat of 27 December, and what people write in other languages", () => {
  assert.deepEqual(read("ხვალ 3 ადამიანი"), ["2026-12-28", "", 3]);
  assert.deepEqual(read("ხვალისტვის მჭირდება სა ვართ 3 ადამიანიი"), ["2026-12-28", "", 3]);
  assert.deepEqual(read("ზეგ 10 საათზე, ორნი ვართ"), ["2026-12-29", "10:00", 2]);
  assert.deepEqual(read("5 იანვარს 14:30-ზე 4 კაცი"), ["2027-01-05", "14:30", 4]);
  assert.deepEqual(read("Tomorrow at 3:10 PM, we are 3"), ["2026-12-28", "15:10", 3]);
  assert.deepEqual(read("Sunday, 7 February 2027, 12 passengers"), ["2027-02-07", "", 12]);
  assert.deepEqual(read("December 30, two adults, flight TK 386"), ["2026-12-30", "TK 386", 2]);
  assert.deepEqual(read("Завтра в 10 утра, нас 4"), ["2026-12-28", "10:00", 4]);
  assert.deepEqual(read("послезавтра, 2 человека"), ["2026-12-29", "", 2]);
  assert.deepEqual(read("yarın saat 9, 3 kişi"), ["2026-12-28", "09:00", 3]);
  assert.deepEqual(read("غدا ٣ أشخاص"), ["2026-12-28", "", 3]);
  assert.deepEqual(read("30.12 at 18:00"), ["2026-12-30", "18:00", 0]);
});

test("facts: no guesses; a later message wins; a day that is over does not count", () => {
  assert.deepEqual(read("გამარჯობა, რა ღირს ბათუმიდან თბილისამდე?"), ["", "", 0]);
  assert.deepEqual(read("a 3 day tour, 2-3 hours by car"), ["", "", 0]);
  assert.deepEqual(read("We are at the 3 Novotel, 2 Marriott rooms"), ["", "", 0]);
  assert.deepEqual(read("pick us up at 3"), ["", "3", 0]);
  assert.deepEqual(read("3 საათიანი ტური გაქვთ?"), ["", "", 0]);
  assert.deepEqual(read("tomorrow, 3 people", "sorry, 5 people on 30 December"), ["2026-12-30", "", 5]);
  assert.equal(tripFacts([{ text: "ხვალ", timestamp: NOW - 3 * 86400000 }], NOW).date, "");
  assert.equal(tripFacts([{ text: "3", timestamp: NOW, answers: ["people"] }], NOW).people, 3);
  assert.equal(tripFacts([{ text: "15", timestamp: NOW, answers: ["time"] }], NOW).time, "15:00");
  assert.equal(tripFacts([{ text: "3", timestamp: NOW, answers: ["date", "people"] }], NOW).people, 0);
});

test("questions: what a reply asks for, and the fixed question for what is missing", () => {
  assert.deepEqual(asksFor("მოგვწერეთ თარიღი და მგზავრების რაოდენობა, რომ დეტალები შევათანხმოთ!"), ["date", "people"]);
  assert.deepEqual(asksFor("Great, 3 people! On what date?"), ["date"]);
  assert.deepEqual(asksFor("On 28 December for 3 people it is 50 ₾. What time do you land?"), ["time"]);
  assert.deepEqual(asksFor("თარიღი ჩავინიშნეთ, გმადლობთ."), []);
  assert.deepEqual(asksFor("Сколько вас человек?"), ["people"]);
  for (const l of ["ka", "en", "ru", "tr", "ar", "uk", "he"]) {
    assert.deepEqual(asksFor(missingQuestion(l, ["date", "people"])), ["date", "people"], l);
    assert.ok(asksFor(missingQuestion(l, ["flight"])).includes("time"), l);
  }
  assert.equal(missingQuestion("Georgian", ["flight"]), "გთხოვთ, მოგვწეროთ ჩამოფრენის დრო და რეისის ნომერი.");
  assert.equal(georgianDate("2026-12-28"), "28 დეკემბერი 2026");
});

test("a message that only repeats the date and the people says nothing new", () => {
  assert.equal(otherWords("ხვალისტვის მჭირდება სა ვართ 3 ადამიანიი"), 0);
  assert.ok(otherWords("ბავშვის სავარძელი გვჭირდება და დიდი ბარგი გვაქვს") >= 3);
});
