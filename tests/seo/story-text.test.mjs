import test from "node:test";
import assert from "node:assert/strict";
import { FEELINGS, feelingKey, splitStory, storyDate, storyLanguage } from "../../app/lib/storyText.js";

test("a short first line becomes the heading, without its emoji", () => {
  assert.deepEqual(splitStory({ content: "🏞️ მირვეთი და ჭოროხის ხეობა\n\nპირველი აბზაცი.\n\nმეორე." }), {
    heading: "მირვეთი და ჭოროხის ხეობა",
    body: "პირველი აბზაცი.\n\nმეორე.",
  });
  assert.equal(splitStory({ content: "2000 years\nStill standing" }).heading, "2000 years");
});

test("one paragraph, a long first line or an emoji line stay plain text", () => {
  assert.deepEqual(splitStory({ content: "Great trip!" }), { heading: "", body: "Great trip!" });
  const long = `${"a".repeat(121)}\nrest`;
  assert.deepEqual(splitStory({ content: long }), { heading: "", body: long });
  assert.equal(splitStory({ content: "😍😍\nGreat trip!" }).heading, "");
  assert.deepEqual(splitStory({ content: "", poll: { question: "Where next?" }, title: "x" }), { heading: "", body: "" });
});

test("dates read the same on the server and in every browser", () => {
  assert.equal(storyDate("15.9.2026", "ka"), "15 სექტემბერი, 2026");
  assert.equal(storyDate("05.01.2027", "en"), "5 January 2027");
  assert.equal(storyDate("15.9.2026", "ru"), "15 сентября 2026");
  assert.equal(storyDate("ახლახან", "ka"), "ახლახან");
});

test("every stored feeling has a key", () => {
  for (const [key, stored] of Object.entries(FEELINGS)) assert.equal(feelingKey(stored), key);
  assert.equal(feelingKey(""), "");
});

test("a story's language is read from its letters", () => {
  assert.equal(storyLanguage({ content: "ბათუმი საღამოს" }), "ka");
  assert.equal(storyLanguage({ content: "Батуми вечером" }), "ru");
  assert.equal(storyLanguage({ content: "باتومي في المساء" }), "ar");
  assert.equal(storyLanguage({ content: "Batum'da akşam çok güzeldi, ışıklar" }), "tr");
  assert.equal(storyLanguage({ content: "Batumi in the evening" }), "en");
});
