import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMessage, MAX_LENGTH, UNSURE, URGENT, validateMessage } from "../server/rules.js";

test("validação da mensagem", () => {
  assert.equal(validateMessage("   ").ok, false);
  assert.equal(validateMessage(null).ok, false);
  assert.equal(validateMessage("a".repeat(MAX_LENGTH)).ok, true);
  assert.equal(validateMessage("a".repeat(MAX_LENGTH + 1)).ok, false);
});

for (const text of [
  "I have severe tooth pain",
  "The pain is unbearable",
  "I'm in a lot of pain",
  "My face is swollen",
  "My gum won't stop bleeding",
  "I can\u2019t breathe well",
  "I have trouble swallowing",
  "My son's tooth got knocked out",
  "I think I have an abscess",
  "I broke a tooth",
  "Please cancel my visit, my jaw is swollen"
]) {
  test(`urgente: ${text}`, () => {
    const { topic, reply } = analyzeMessage(text);
    assert.equal(topic, URGENT);
    assert.equal(reply, null);
  });
}

for (const [text, topic] of [
  ["I need to cancel my visit", "Cancellation"],
  ["Sorry, I can\u2019t make it tomorrow", "Cancellation"],
  ["What is your cancellation policy?", "General question"],
  ["Can we reschedule?", "Reschedule"],
  ["Can I cancel Monday and get another day?", "Reschedule"],
  ["How much does a cleaning cost?", "Insurance and billing"],
  ["I'd like to book a check-up", "New appointment"],
  ["Is whitening painful?", UNSURE],
  ["Where can I park?", UNSURE]
]) {
  test(`assunto: ${text}`, () => assert.equal(analyzeMessage(text).topic, topic));
}
