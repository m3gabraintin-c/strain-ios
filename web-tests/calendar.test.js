// Same cases as Packages/StrainCore/Tests/StrainCoreTests/TrainingCalendarTests.swift.
// Run with: TZ=Australia/Melbourne node --test web-tests/calendar.test.js (also passes with TZ=UTC)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../docs/engine.js";

test("effort bands", () => {
  assert.equal(E.effortBand(null), "unrated");
  assert.deepEqual([1, 3].map(E.effortBand), ["easy", "easy"]);
  assert.deepEqual([4, 6].map(E.effortBand), ["moderate", "moderate"]);
  assert.deepEqual([7, 8].map(E.effortBand), ["hard", "hard"]);
  assert.deepEqual([9, 10].map(E.effortBand), ["max", "max"]);
  const bands = Object.values(E.EFFORT_BANDS);
  assert.equal(new Set(bands.map(b => b.short)).size, bands.length, "every band has its own word");
  assert.deepEqual(bands.map(b => b.shade), bands.map(b => b.shade).sort((a, b) => a - b), "harder days are darker");
});

test("month grid fills whole weeks from the first weekday", () => {
  const a = E.trainingMonth(2026, 11, 1, []);   // December 2026 starts on a Tuesday and ends on a Thursday
  assert.equal(a.length, 35);
  assert.equal(a[0].key, "2026-11-30");
  assert.equal(a.at(-1).key, "2027-01-03");
  assert.equal(a.filter(d => d.inMonth).length, 31);
  assert.ok(!a[0].inMonth && a[1].inMonth && a[1].key === "2026-12-01");
  const b = E.trainingMonth(2026, 11, 7, []);
  assert.equal(b[0].key, "2026-11-29");
  assert.equal(b.at(-1).key, "2027-01-02");
  const c = E.trainingMonth(2026, 1, 7, []);    // February 2026 starts on a Sunday: exactly four weeks
  assert.equal(c.length, 28);
  assert.ok(c.every(d => d.inMonth));
});

test("days count workouts and keep the hardest effort", () => {
  const days = E.trainingMonth(2026, 11, 1, [
    { day: "2026-12-03", effort: 4 }, { day: "2026-12-03", effort: 8 }, { day: "2026-12-03", effort: null },
    { day: "2026-12-05", effort: null }, { day: "2026-11-30", effort: 10 }, { day: "2026-10-01", effort: 5 },
  ]);
  const by = Object.fromEntries(days.map(d => [d.key, d]));
  assert.deepEqual(by["2026-12-03"], { key: "2026-12-03", inMonth: true, workouts: 3, effort: 8, band: "hard" });
  assert.deepEqual(by["2026-12-05"], { key: "2026-12-05", inMonth: true, workouts: 1, effort: null, band: "unrated" });
  assert.ok(!by["2026-11-30"].inMonth && by["2026-11-30"].band === "max");
  assert.equal(by["2026-12-04"].band, null);
  assert.equal(days.reduce((a, d) => a + d.workouts, 0), 5);
});

test("daylight saving days are still one square each", () => {
  const days = E.trainingMonth(2026, 9, 1, [{ day: "2026-10-04", effort: 2 }]);   // Melbourne clocks go forward 4 October
  assert.equal(days.length, 35);
  assert.equal(new Set(days.map(d => d.key.slice(8))).size, 31);
  assert.equal(days.find(d => d.key === "2026-10-04").band, "easy");
});
