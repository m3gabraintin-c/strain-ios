// Same cases as SleepConsistencyTests.swift. Run with TZ=UTC; the daylight saving case switches to Melbourne and back.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../docs/engine.js";

/** A night ending on y-m-d (local time), bed and wake as clock hours (bed can be negative: -1 = 11 pm the evening before). */
const night = (y, m, d, bed, wake) => {
  const clock = h => { const base = h < 0 ? d - 1 : d, hh = h < 0 ? h + 24 : h; return new Date(y, m - 1, base, Math.floor(hh), Math.round((hh % 1) * 60)).getTime(); };
  return { start: clock(bed), end: clock(wake) };
};

test("same clock times every night are steady", () => {
  const t = E.sleepTiming(Array.from({ length: 14 }, (_, i) => night(2026, 5, i + 1, -1, 7)));
  assert.equal(t.bedtime, 660); assert.equal(t.bedtimeSD, 0);
  assert.equal(t.wake, 1140); assert.equal(t.wakeSD, 0);
  assert.equal(t.variation, 0); assert.equal(t.word, "Steady");
  assert.equal(t.sentence, "Over 14 nights, your bedtime varied by about 0 min and your wake time by about 0 min, so your sleep times are steady.");
});

test("missing nights are left out, not counted as zero", () => {
  const sparse = [1, 5, 9, 14].map(d => night(2026, 5, d, -0.5, 6.5));
  const t = E.sleepTiming(sparse);
  assert.equal(t.nights, 4); assert.equal(t.bedtimeSD, 0); assert.equal(t.bedtime, 690);
  assert.equal(E.sleepTiming(sparse.slice(0, 2)), null);
  assert.equal(E.sleepTiming([]), null);
});

test("bedtimes either side of midnight average to midnight", () => {
  const t = E.sleepTiming([night(2026, 5, 1, -1.5, 6), night(2026, 5, 2, 1.5, 9), night(2026, 5, 3, 0, 7.5)]);
  assert.equal(t.bedtime, 720); assert.equal(t.bedtimeSD, 90);
  assert.equal(t.wake, 1170); assert.equal(t.wakeSD, 90);
  assert.equal(t.word, "Irregular");
  assert.ok(t.sentence.endsWith("by about 90 min, so your sleep times are irregular."));
});

test("word boundaries: 30 and 60 minutes", () => {
  // Three nights with bedtimes 0, +d, -d minutes from midnight and the same wake: bedtime SD = d, wake SD = 0, variation = d / 2.
  const word = d => E.sleepTiming([0, d, -d].map((m, i) => ({ start: Date.UTC(2026, 4, 2 + i) + m * 6e4, end: Date.UTC(2026, 4, 2 + i, 7) }))).word;
  assert.equal(word(60), "Steady");          // 30
  assert.equal(word(61), "Fairly steady");
  assert.equal(word(120), "Fairly steady");  // 60
  assert.equal(word(121), "Irregular");
});

test("daylight saving days in Melbourne use the clock", () => {
  const was = process.env.TZ;
  process.env.TZ = "Australia/Melbourne";
  try {
    // Clocks go back on Sunday 5 April 2026 and forward on Sunday 4 October 2026.
    const nights = [night(2026, 4, 4, -1, 7), night(2026, 4, 5, -1, 7), night(2026, 4, 6, -1, 7), night(2026, 10, 4, -1, 7)];
    assert.equal(new Date(nights[1].end).getHours(), 7, "TZ change took effect");
    const t = E.sleepTiming(nights);
    assert.equal(t.wake, 1140); assert.equal(t.wakeSD, 0);
    assert.equal(t.bedtime, 660); assert.equal(t.bedtimeSD, 0);
  } finally {
    process.env.TZ = was;
  }
});
