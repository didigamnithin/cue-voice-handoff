import test from "node:test";
import assert from "node:assert/strict";
import { route } from "../docs/sessions.js";

const desk = { language: "en", pending: [], active: null, seen: {} };
test("ambiguous checkout and noisy input never open a session", () => {
  assert.deepEqual(route("Checkout fix ka kya hua?", desk).choices, [
    "store",
    "payments",
  ]);
  assert.equal(route("...background noise...", desk).id, undefined);
});
test("correcting the project replaces the target; the next open uses that target", () => {
  const selected = route("No, Payments API", {
    ...desk,
    active: "store",
    pending: ["store", "payments"],
  });
  assert.equal(selected.id, "payments");
  const opened = route("open that session", { ...desk, active: selected.id });
  assert.equal(opened.id, "payments");
  assert.equal(opened.open, true);
});
test("no stale evidence is reported as a fresh update", () => {
  const summary = route("Storefront", desk);
  assert.match(summary.message, /Refund test failed/);
  const next = route("what changed?", {
    ...desk,
    active: summary.id,
    seen: { store: summary.read },
  });
  assert.match(next.message, /No new events/);
});
test("Hindi clarification, open, and cancellation", () => {
  const hi = { ...desk, language: "hi" };
  assert.equal(route("चेकआउट का क्या हुआ?", hi).choices.length, 2);
  assert.equal(route("पेमेंट वाला", hi).id, "payments");
  assert.equal(route("सेशन खोलो", { ...hi, active: "mobile" }).open, true);
  assert.equal(route("रद्द", hi).clear, true);
});
