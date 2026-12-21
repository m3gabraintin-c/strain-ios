// Maths helpers in docs/engine.js. Run with: TZ=UTC node --test web-tests/*.test.js
// Boundaries are read off the code; each test says which line of engine.js it comes from.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clamp, mean, standardDeviation, fmt, loadRatio, loadResult, isBetter, direction, loadState, band,
  asleepHours, hasStages, shiftKey,
} from "../docs/engine.js";

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what ?? ""}: ${a} vs ${b}`);

test("clamp keeps scores between 0 and 100", () => {
  assert.equal(clamp(-5), 0);
  assert.equal(clamp(0), 0);
  assert.equal(clamp(42.5), 42.5);
  assert.equal(clamp(100), 100);
  assert.equal(clamp(250), 100);
});

test("mean of a list", () => {
  assert.equal(mean([4]), 4, "single value");
  assert.equal(mean([1, 2, 3, 4]), 2.5);
  assert.equal(mean([-2, 2]), 0);
  // An empty list has no mean: NaN, never a made-up 0. Callers check the length first.
  assert.ok(Number.isNaN(mean([])));
});

test("standardDeviation is the sample SD (n - 1)", () => {
  assert.equal(standardDeviation([], 0), 0, "empty: the code returns 0 below two values");
  assert.equal(standardDeviation([7], 7), 0, "single value");
  near(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9], 5), Math.sqrt(32 / 7));
  assert.equal(standardDeviation([3, 3, 3], 3), 0, "no spread");
  near(standardDeviation([1, 3], 2), Math.SQRT2);
});

test("fmt rounds to a fixed number of digits", () => {
  assert.equal(fmt(7.25, 1), "7.3");
  assert.equal(fmt(42, 0), "42");
  assert.equal(fmt(2.5, 0), "3", "halves round up");
  assert.equal(fmt(8.5, 1), "8.5");
  assert.equal(fmt(0, 2), "0.00");
  assert.equal(fmt(-0.4, 0), "-0", "toFixed keeps the sign, like Swift's %.0f");
});

test("loadRatio takes the larger of the two ratios and keeps 'no data'", () => {
  assert.equal(loadRatio({ activityRatio: null, strengthRatio: null }), null, "both missing stays no data, not 0");
  assert.equal(loadRatio({}), null, "undefined is no data too");
  assert.equal(loadRatio({ activityRatio: 1.2, strengthRatio: null }), 1.2);
  assert.equal(loadRatio({ activityRatio: null, strengthRatio: 0.7 }), 0.7);
  assert.equal(loadRatio({ activityRatio: 0.9, strengthRatio: 1.4 }), 1.4);
  assert.equal(loadRatio({ activityRatio: 0, strengthRatio: null }), 0, "a real 0 is kept");
});

// loadResult: today is never counted; last 7 and last 28 days end yesterday.
const TODAY = "2026-07-29";
const back = n => shiftKey(TODAY, -n);
function daysWith(fn, count = 28) {
  const days = {};
  for (let i = 1; i <= count; i++) { const m = fn(i); if (m) days[back(i)] = m; }
  return days;
}

test("loadResult: no data gives no ratios", () => {
  assert.deepEqual(loadResult(TODAY, {}, null), { activityRatio: null, strengthRatio: null });
  assert.deepEqual(loadResult(TODAY, {}, back(28)), { activityRatio: null, strengthRatio: null }, "rest days only: 28-day mean 0, so no ratio");
});

test("loadResult: active energy skips missing days instead of counting 0", () => {
  // Watch worn only on days 1-3 at 600 kcal and days 8-28 at 300 kcal.
  const days = daysWith(i => (i <= 3 ? { activeEnergyKcal: 600 } : i <= 7 ? {} : { activeEnergyKcal: 300 }));
  const r = loadResult(TODAY, days, null);
  near(r.activityRatio, 600 / ((3 * 600 + 21 * 300) / 24));
  assert.equal(r.strengthRatio, null, "no first log day, no strength ratio");
  // Today's numbers are ignored.
  days[TODAY] = { activeEnergyKcal: 10000 };
  near(loadResult(TODAY, days, null).activityRatio, r.activityRatio);
});

test("loadResult: activity needs a day in the last 7 and a non-zero 28-day mean", () => {
  const old = daysWith(i => (i > 7 ? { activeEnergyKcal: 400 } : null));
  assert.equal(loadResult(TODAY, old, null).activityRatio, null, "nothing in the last 7 days");
  const zeros = daysWith(() => ({ activeEnergyKcal: 0 }));
  assert.equal(loadResult(TODAY, zeros, null).activityRatio, null, "28-day mean of 0 gives no ratio, not a divide by zero");
});

test("loadResult: strength counts rest days as 0 and needs 14 days of history (line 68)", () => {
  const days = daysWith(i => (i % 2 ? { strengthLoad: 1000 } : null)); // every other day
  assert.equal(loadResult(TODAY, days, back(13)).strengthRatio, null, "13 days of history: not yet");
  const r14 = loadResult(TODAY, days, back(14)).strengthRatio;
  // 7 days: days 1,3,5,7 = 4000 / 7. 14-day span: 7 sessions = 7000 / 14.
  near(r14, (4000 / 7) / (7000 / 14), "14 days uses a 14-day span");
  const r40 = loadResult(TODAY, days, back(40)).strengthRatio;
  near(r40, (4000 / 7) / (14000 / 28), "more than 28 days caps the span at 28");
});

test("loadResult: strength with no sessions in 28 days gives no ratio", () => {
  assert.equal(loadResult(TODAY, daysWith(() => ({ strengthLoad: 0 })), back(30)).strengthRatio, null);
});

test("isBetter: weighted sets rank by kg, then reps", () => {
  assert.equal(isBetter({ weightKg: 100, reps: 3 }, { weightKg: 90, reps: 10 }, false), true);
  assert.equal(isBetter({ weightKg: 100, reps: 6 }, { weightKg: 100, reps: 5 }, false), true);
  assert.equal(isBetter({ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }, false), false, "a tie is not better");
  assert.equal(isBetter({ weightKg: 95, reps: 20 }, { weightKg: 100, reps: 1 }, false), false);
});

test("isBetter: bodyweight sets rank by reps, then added kg", () => {
  assert.equal(isBetter({ weightKg: 0, reps: 12 }, { weightKg: 10, reps: 11 }, true), true);
  assert.equal(isBetter({ weightKg: 5, reps: 10 }, { weightKg: 0, reps: 10 }, true), true);
  assert.equal(isBetter({ weightKg: 0, reps: 10 }, { weightKg: 0, reps: 10 }, true), false, "a tie is not better");
  assert.equal(isBetter({ weightKg: 20, reps: 9 }, { weightKg: 0, reps: 10 }, true), false);
});

// direction (line 318): usual is within half an SD of the mean, or 5% of the mean without an SD. Both edges count as usual.
test("direction with an SD: half an SD either side is usual", () => {
  const base = { mean: 100, sd: 10 };
  assert.equal(direction(base, 100), 0);
  assert.equal(direction(base, 105), 0, "exactly half an SD above is still usual");
  assert.equal(direction(base, 105.01), 1);
  assert.equal(direction(base, 95), 0, "exactly half an SD below is still usual");
  assert.equal(direction(base, 94.99), -1);
});

test("direction without an SD falls back to 5% of the mean", () => {
  for (const sd of [null, undefined, 0]) {
    const base = { mean: 80, sd };
    assert.equal(direction(base, 84), 0, `sd ${sd}: 5% of 80 is 4`);
    assert.equal(direction(base, 84.01), 1, `sd ${sd}`);
    assert.equal(direction(base, 76), 0, `sd ${sd}`);
    assert.equal(direction(base, 75.99), -1, `sd ${sd}`);
  }
  assert.equal(direction({ mean: 0, sd: null }, 0), 0, "mean 0: no tolerance, equal is usual");
  assert.equal(direction({ mean: 0, sd: null }, 0.01), 1);
});

// loadState (line 322): > 1.5 well above, > 1.3 above, < 0.8 lighter, otherwise balanced.
test("loadState changes at 1.5, 1.3 and 0.8", () => {
  assert.deepEqual(loadState(1.51), { text: "Well above usual", tone: "low" });
  assert.deepEqual(loadState(1.5), { text: "Above usual", tone: "okay" }, "1.5 itself is not 'well above'");
  assert.deepEqual(loadState(1.31), { text: "Above usual", tone: "okay" });
  assert.deepEqual(loadState(1.3), { text: "Balanced", tone: "good" }, "1.3 itself is balanced");
  assert.deepEqual(loadState(1), { text: "Balanced", tone: "good" });
  assert.deepEqual(loadState(0.8), { text: "Balanced", tone: "good" }, "0.8 itself is balanced");
  assert.deepEqual(loadState(0.79), { text: "Lighter than usual", tone: "good" });
  assert.deepEqual(loadState(0), { text: "Lighter than usual", tone: "good" });
});

// band (line 325): 67 and up good, 34 and up okay, below low. Same cut-offs as the advice in assess().
test("band changes at 67 and 34", () => {
  assert.equal(band(100), "good");
  assert.equal(band(67), "good");
  assert.equal(band(66.99), "okay");
  assert.equal(band(34), "okay");
  assert.equal(band(33.99), "low");
  assert.equal(band(0), "low");
});

test("asleepHours adds deep, REM, core and unspecified, not awake", () => {
  assert.equal(asleepHours({ hours: { deep: 1, rem: 1.5, core: 4, unspecified: 0.5, awake: 0.75 } }), 7);
  assert.equal(asleepHours({ hours: { unspecified: 6.5 } }), 6.5, "phone-only night: missing stages add nothing");
  assert.equal(asleepHours({ hours: { awake: 2 } }), 0);
  assert.equal(asleepHours({ hours: {} }), 0);
});

test("hasStages is true only with deep, REM or core time", () => {
  assert.equal(hasStages({ hours: { deep: 0.5 } }), true);
  assert.equal(hasStages({ hours: { core: 3, rem: 0, deep: 0 } }), true);
  assert.equal(hasStages({ hours: { unspecified: 7, awake: 1 } }), false, "plain 'asleep' is not stages");
  assert.equal(hasStages({ hours: { deep: 0, rem: 0, core: 0 } }), false);
  assert.equal(hasStages({ hours: {} }), false);
});
