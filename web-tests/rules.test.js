// The recommendation rules from the "How this works" screen, one test per rule, checked at their exact edges.
// Same cases as Packages/StrainCore/Tests/StrainCoreTests/RuleEdgeTests.swift: if one fails, the test name
// says which rule changed. golden.json checks Swift and JS agree; these check both still follow the rules.
// Run with: TZ=UTC node --test web-tests/rules.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../docs/engine.js";

const TODAY = "2026-03-01";
const ago = n => E.shiftKey(TODAY, -n);

/** No watch: sleep at 100% of the 8.5 h target (score 100) or 0 h (score 0), plus a check-in. Recovery = (sleep + feel) / 2. */
const dayOne = (sleepHours, feel) => ({ [TODAY]: { sleepHours, feel } });
/** 14 days of logs: load `recent` on days 1-7, `older` on days 8-14. Strength ratio = 2 * recent / (recent + older). */
const logs = (recent, older) =>
  Object.fromEntries(Array.from({ length: 14 }, (_, i) => [ago(i + 1), { strengthLoad: i < 7 ? recent : older }]));

test("recovery of exactly 67 is Do more, 66.5 is Keep it steady", () => {
  // 6.7 h of a 10 h target scores 67; (67 + 67) / 2 lands on 67 with no rounding error.
  const at = E.assess({ today: TODAY, days: { [TODAY]: { sleepHours: 6.7, feel: 67 } }, sleepTarget: 10 });
  assert.equal(at.recovery, 67);
  assert.equal(at.advice, "doMore");
  assert.equal(E.assess({ today: TODAY, days: { [TODAY]: { sleepHours: 6.7, feel: 66 } }, sleepTarget: 10 }).advice, "keepSteady");
});

test("recovery of exactly 34 is Keep it steady, 33.5 is Do less", () => {
  const at = E.assess({ today: TODAY, days: dayOne(0, 68) });
  assert.equal(at.recovery, 34);
  assert.equal(at.advice, "keepSteady");
  assert.equal(E.assess({ today: TODAY, days: dayOne(0, 67) }).advice, "doLess");
});

test("load ratio of exactly 1.3 changes nothing, above 1.3 drops one level", () => {
  const advice = (recent, older) => {
    const a = E.assess({ today: TODAY, days: { ...logs(recent, older), ...dayOne(8.5, 100) }, firstLogDay: ago(14) });
    assert.equal(a.recovery, 100);
    return [a.load.strengthRatio, a.advice];
  };
  assert.deepEqual(advice(13, 7), [1.3, "doMore"]);
  assert.deepEqual(advice(131, 69), [1.31, "keepSteady"]);
});

test("load ratio of exactly 1.5 drops one level, above 1.5 is always Do less", () => {
  const advice = (recent, older) =>
    E.assess({ today: TODAY, days: { ...logs(recent, older), ...dayOne(8.5, 100) }, firstLogDay: ago(14) }).advice;
  assert.equal(advice(15, 5), "keepSteady");
  assert.equal(advice(151, 49), "doLess");
});

test("strength ratio needs 14 days of log history, not 13", () => {
  assert.equal(E.loadResult(TODAY, logs(15, 5), ago(14)).strengthRatio, 1.5);
  assert.equal(E.loadResult(TODAY, logs(15, 5), ago(13)).strengthRatio, null);
});

test("load uses the days before today, never today itself", () => {
  const days = { ...logs(10, 10), [TODAY]: { strengthLoad: 1000, activeEnergyKcal: 5000 }, [ago(1)]: { strengthLoad: 10, activeEnergyKcal: 500 } };
  const r = E.loadResult(TODAY, days, ago(14));
  assert.equal(r.strengthRatio, 1);
  assert.equal(r.activityRatio, 1);
});

test("days without active energy are skipped, not counted as 0", () => {
  // Watch worn only on day 1 (600 kcal) and day 20 (400 kcal): 600 / 500.
  const days = { [ago(1)]: { activeEnergyKcal: 600 }, [ago(20)]: { activeEnergyKcal: 400 } };
  assert.equal(E.loadResult(TODAY, days, null).activityRatio, 1.2);
});

test("baseline counts the 28 days before today, so day 29 doesn't count", () => {
  const watchDays = from => Object.fromEntries(Array.from({ length: 14 }, (_, i) =>
    [ago(from + i), { hrvMs: 50 + (i % 2) * 10, restingHR: 56, sleepHours: 8 }]));
  const t = { [TODAY]: { hrvMs: 55, restingHR: 56, sleepHours: 8.5 } };
  const inside = E.assess({ today: TODAY, days: { ...watchDays(15), ...t } });   // days 15-28
  assert.equal(inside.status, "recommendation");
  assert.deepEqual(inside.components.map(c => c.kind), ["hrv", "restingHR", "sleep"]);
  const outside = E.assess({ today: TODAY, days: { ...watchDays(16), ...t } });  // days 16-29
  assert.equal(outside.status, "buildingBaseline");
  assert.equal(outside.baselineDays, 13);
});

test("a baseline day needs two of HRV, resting HR and sleep; a check-in doesn't count", () => {
  const days = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [ago(i + 1), { hrvMs: 50, feel: 80 }]));
  const a = E.assess({ today: TODAY, days: { ...days, [TODAY]: { hrvMs: 50, restingHR: 56 } } });
  assert.equal(a.status, "buildingBaseline");
  assert.equal(a.baselineDays, 0);
});

test("day keys cross month ends and leap days", () => {
  assert.equal(E.shiftKey("2028-02-28", 1), "2028-02-29");
  assert.equal(E.shiftKey("2027-02-28", 1), "2027-03-01");
  assert.equal(E.shiftKey("2026-01-01", -1), "2025-12-31");
  assert.equal(E.daysBetween("2026-02-15", "2026-03-01"), 14);
  assert.deepEqual(E.lastDays("2026-03-02", 3), ["2026-02-28", "2026-03-01", "2026-03-02"]);
});

test("Trends bands and load gauge use the same edges as the advice", () => {
  assert.deepEqual([67, 66.9, 34, 33.9].map(E.band), ["good", "okay", "okay", "low"]);
  assert.deepEqual([1.3, 1.31, 1.5, 1.51, 0.8, 0.79].map(r => E.loadState(r).text),
    ["Balanced", "Above usual", "Above usual", "Well above usual", "Balanced", "Lighter than usual"]);
});

test("a nap counts in the day's hours but isn't the bedtime or wake time; a long time awake at night is one night", () => {
  const at = h => Date.UTC(2026, 2, 1) + h * 3600e3, core = (from, to) => ({ stage: "core", start: at(from), end: at(to) });
  const night = xs => { const n = E.sleepNightsByWakeDay(xs)[TODAY]; return [n.start, n.end, E.asleepHours(n)]; };
  assert.deepEqual(night([core(-2, 6), core(14, 15.5)]), [at(-2), at(6), 9.5], "afternoon nap");
  assert.deepEqual(night([core(0.5, 1.5), core(6, 14)]), [at(6), at(14), 9], "short sleep well before the main one");
  assert.deepEqual(night([core(-2, 1), core(5, 9)]), [at(-2), at(9), 7], "exactly 4 hours awake");
  assert.deepEqual(night([core(-2, 1), core(5.1, 9.1)]), [at(5.1), at(9.1), 7], "more than 4 hours awake");
});
