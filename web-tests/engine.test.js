// Run with: TZ=UTC node --test web-tests/   (golden.json comes from the real Swift StrainCore, in UTC)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as E from "../docs/engine.js";

const golden = JSON.parse(readFileSync(new URL("golden.json", import.meta.url)));
const near = (a, b, what) => (a === null || b === null) ? assert.equal(a, b, what) : assert.ok(Math.abs(a - b) < 1e-5, `${what}: ${a} vs ${b}`);

function sameAssessment(input, x, i) {
  const a = E.assess(input);
  assert.equal(a.status, x.status, `case ${i} status`);
  assert.equal(a.advice, x.advice, `case ${i} advice`);
  assert.equal(a.baselineDays, x.baselineDays, `case ${i} baseline days`);
  near(a.recovery, x.recovery, `case ${i} recovery`);
  near(a.load.activityRatio, x.activityRatio, `case ${i} activity`);
  near(a.load.strengthRatio, x.strengthRatio, `case ${i} strength`);
  assert.equal(a.components.length, x.components.length, `case ${i} components`);
  a.components.forEach((c, j) => { assert.equal(c.kind, x.components[j].kind, `case ${i} kind`); near(c.score, x.components[j].score, `case ${i} score`); });
  assert.deepEqual(a.reasons, x.reasons, `case ${i} reasons`);
  assert.deepEqual(a.notes, x.notes, `case ${i} notes`);
}

test("engine matches Swift", () => {
  golden.engine.forEach(({ input, expected: x }, i) => sameAssessment(input, x, i));
});

test("check-in score matches Swift", () => {
  for (const { input: [q, e, s], score } of golden.feel) near(E.feelScore(q, e, s), score, `${q}${e}${s}`);
});

test("sleep merging matches Swift", () => {
  for (const c of golden.sleep) {
    const got = E.sleepHoursByWakeDay(c.intervals);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(c.expected).sort());
    for (const k in got) near(got[k], c.expected[k], k);
  }
});

test("sleep stages and quality match Swift", () => {
  for (const c of golden.stages) {
    const got = E.sleepNightsByWakeDay(c.samples);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(c.expected).sort());
    for (const [k, x] of Object.entries(c.expected)) {
      const n = got[k], q = E.sleepQuality(n, c.target);
      assert.equal(n.start, x.start); assert.equal(n.end, x.end);
      assert.deepEqual(Object.keys(n.hours).sort(), Object.keys(x.hours).sort(), `${k} stages`);
      for (const st in x.hours) near(n.hours[st], x.hours[st], `${k} ${st}`);
      near(q.score, x.score, `${k} score`);
      assert.equal(q.word, x.word); assert.equal(q.feeling, x.feeling);
      assert.deepEqual(q.notes, x.notes, `${k} notes`);
      assert.deepEqual(q.parts.map(p => p.detail), x.parts.map(p => p.detail), `${k} details`);
      q.parts.forEach((p, i) => near(p.score, x.parts[i].score, `${k} ${p.name}`));
    }
  }
});

test("progress maths matches Swift", () => {
  for (const c of golden.progress) {
    assert.deepEqual(E.best(c.sets, c.repsFirst), c.best);
    assert.deepEqual(E.personalBests(c.sets, c.repsFirst), c.personalBests);
    const w = E.weeklyVolume(c.sets, c.repsFirst, 1);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(c.weeklyVolume).sort());
    for (const k in w) near(w[k], c.weeklyVolume[k], k);
  }
});

test("sleep consistency matches Swift", () => {
  assert.ok(golden.timing?.length >= 100, "golden.json has sleep consistency cases");
  for (const [i, c] of golden.timing.entries()) {
    const t = E.sleepTiming(c.nights);
    if (c.expected === null) { assert.equal(t, null, `case ${i}`); continue; }
    for (const k of ["bedtime", "wake", "bedtimeSD", "wakeSD"]) near(t[k], c.expected[k], `case ${i} ${k}`);
    assert.equal(t.nights, c.expected.nights); assert.equal(t.word, c.expected.word, `case ${i}`); assert.equal(t.sentence, c.expected.sentence, `case ${i}`);
  }
});

// Same cases as timingAveragesAcrossMidnight and oneRepMaxOnlyInReliableRange in SleepQualityTests.swift (tests run with TZ=UTC).
test("sleep timing, debt and one-rep max match Swift", () => {
  const base = Date.UTC(2026, 2, 1);
  const nights = [[-60, 420], [60, 480], [0, 450]].map(([s, e], i) => ({ start: base + i * 864e5 + s * 6e4, end: base + i * 864e5 + e * 6e4 }));
  const t = E.sleepTiming(nights);
  assert.equal(t.bedtime, 720); assert.equal(t.bedtimeSD, 60);
  assert.equal(t.wake, 1170); assert.equal(t.wakeSD, 30);
  assert.equal(t.word, "Fairly steady");
  assert.equal(E.sleepTiming(nights.slice(0, 2)), null);
  assert.equal(E.sleepDebt([7, 9, 6.5], 8), 2.5);
  assert.equal(E.estimatedOneRepMax(100, 1), 100);
  assert.equal(E.estimatedOneRepMax(90, 10), 120);
  assert.equal(E.estimatedOneRepMax(50, 20), null);
  assert.equal(E.estimatedOneRepMax(0, 5), null);
});

test("food maths match Swift (FoodMathTests.swift)", () => {
  assert.equal(E.checkProfile(70, 175), null);
  assert.equal(E.checkProfile(null, 175), "weight");
  assert.equal(E.checkProfile(0, 175), "weight");
  assert.equal(E.checkProfile(500, 175), "weight");
  assert.equal(E.checkProfile(70, 5.9), "height");
  assert.equal(E.checkProfile(70, NaN), "height");
  assert.ok(Math.abs(E.bmi(70, 175) - 22.857) < 0.001);
  assert.ok(Math.abs(E.scaled(95.4, 127.4) - 121.54) < 0.01);
  assert.equal(E.remaining(2000, 121, 300, false), 1879);
  assert.equal(E.remaining(2000, 121, 300, true), 2179);
  const s = E.daySummary([{ kcal: 500, proteinG: 30 }, { kcal: 300, proteinG: null }, { kcal: 200, proteinG: 12.5 }], 300, 2000, 120, true);
  assert.equal(s.proteinG, 42.5); assert.equal(s.proteinTargetG, 120); assert.ok(Math.abs(s.proteinShare - 42.5 / 120) < 1e-9); assert.equal(s.kcalLeft, 1300);
  const unset = E.daySummary([], 0, 2000, 0, false);
  assert.equal(unset.proteinTargetG, null); assert.equal(unset.proteinShare, null); assert.equal(unset.kcalLeft, 2000);
  assert.equal(E.daySummary([], 0, 2000, undefined, false).proteinTargetG, null);
  const over = E.daySummary([{ kcal: 2500, proteinG: 150 }], 300, 2000, 120, false);
  assert.equal(over.proteinShare, 1); assert.equal(over.kcalLeft, -500);
  const t = E.weightTrend([80, 79, 81]);
  assert.equal(t[0], 80); assert.ok(Math.abs(t[1] - 79.9) < 1e-9); assert.ok(Math.abs(t[2] - 80.01) < 1e-9);
  assert.equal(E.trendPerWeek([{ day: "2026-03-01", kg: 80 }, { day: "2026-03-05", kg: 79 }]), null);
  assert.ok(Math.abs(E.trendPerWeek([{ day: "2026-03-01", kg: 80 }, { day: "2026-03-15", kg: 78 }, { day: "2026-01-01", kg: 90 }]) - -0.55) < 1e-9);
  const days = new Set(["2026-02-27", "2026-02-28", "2026-03-01"]);
  assert.equal(E.loggingStreak(days, "2026-03-01"), 3);
  assert.equal(E.loggingStreak(days, "2026-03-02"), 3);
  assert.equal(E.loggingStreak(days, "2026-03-03"), 0);
});

test("quick foods rank favourites, recent and frequent like Swift (FoodMathTests.swift)", () => {
  const logged = [..."abcdefghijkl", "l", "l", "k", "a"];
  assert.deepEqual(E.quickFoods(logged, []), { favourites: [], recent: [..."abcdefghij"], frequent: ["l", "k"] });
  assert.deepEqual(E.quickFoods(logged, ["z", "l", "b", "y", "z"]), { favourites: ["b", "l", "z", "y"], recent: [..."acdefghijk"], frequent: [] });
  assert.deepEqual(E.quickFoods(["a", "b", "c", "d", "d", "c", "b"], [], 1, 2), { favourites: [], recent: ["a"], frequent: ["b", "c"] });
  assert.deepEqual(E.quickFoods([], []), { favourites: [], recent: [], frequent: [] });
});

test("copying a meal starts from the latest other day, like Swift (FoodMathTests.swift)", () => {
  assert.equal(E.copySource(new Set(["2026-02-27", "2026-03-01", "2026-03-04"]), "2026-03-03", "2026-03-05"), "2026-03-01");   // the latest day before, not a nearer later one
  assert.equal(E.copySource(new Set(["2026-02-27", "2026-03-03"]), "2026-03-03", "2026-03-05"), "2026-02-27");   // never the day itself
  assert.equal(E.copySource(new Set(["2026-03-02", "2026-03-04", "2026-03-06"]), "2026-03-01", "2026-03-05"), "2026-03-04");   // nothing before: the latest later day, but none after today
  assert.equal(E.copySource(new Set(["2026-03-03", "2026-03-09"]), "2026-03-03", "2026-03-05"), null);   // only the day itself and a day after today
  assert.equal(E.copySource(new Set([]), "2026-03-03", "2026-03-05"), null);   // nothing logged
});

// golden.edges: targeted cases (missing HRV, short history, sick, zero sleep, load spikes, kJ and lb entries, Melbourne
// daylight saving). Each case names the time zone Swift used; Node picks up a change to process.env.TZ straight away.
function inTimeZone(tz, run) {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try { run(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
}

test("edge cases cover every scenario, 500 or more in all", () => {
  const e = golden.edges;
  assert.ok(e, "golden.json has an edges section");
  const total = e.engine.length + e.sleep.length + e.timing.length + e.progress.length;
  assert.ok(total >= 500, `only ${total} edge cases`);
  const seen = new Set(e.engine.map(c => c.scenario));
  for (const s of ["missingHRV", "shortHistory", "sick", "zeroSleep", "loadSpike", "units", "melbourneDST"]) assert.ok(seen.has(s), s);
  assert.ok(e.engine.some(c => c.tz === "Australia/Melbourne") && e.sleep.length && e.timing.length, "Melbourne cases");
});

test("edge cases: engine matches Swift", () => {
  golden.edges.engine.forEach(({ scenario, tz, input, expected: x }, i) => inTimeZone(tz, () => sameAssessment(input, x, `${i} (${scenario})`)));
});

test("edge cases: sleep across daylight saving changes matches Swift", () => {
  golden.edges.sleep.forEach((c, i) => inTimeZone(c.tz, () => {
    const got = E.sleepHoursByWakeDay(c.intervals);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(c.expected).sort(), `case ${i} days`);
    for (const k in got) near(got[k], c.expected[k], `case ${i} ${k}`);
  }));
  golden.edges.timing.forEach((c, i) => inTimeZone(c.tz, () => {
    const t = E.sleepTiming(c.nights);
    if (c.expected === null) return assert.equal(t, null, `timing ${i}`);
    for (const k of ["bedtime", "wake", "bedtimeSD", "wakeSD"]) near(t[k], c.expected[k], `timing ${i} ${k}`);
    assert.equal(t.nights, c.expected.nights);
    assert.equal(t.sentence, c.expected.sentence, `timing ${i}`);
  }));
});

test("edge cases: progress with pounds and kilograms mixed matches Swift", () => {
  golden.edges.progress.forEach((c, i) => inTimeZone(c.tz, () => {
    assert.deepEqual(E.best(c.sets, c.repsFirst), c.best, `case ${i} best`);
    assert.deepEqual(E.personalBests(c.sets, c.repsFirst), c.personalBests, `case ${i} personal bests`);
    const w = E.weeklyVolume(c.sets, c.repsFirst, 1);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(c.weeklyVolume).sort(), `case ${i} weeks`);
    for (const k in w) near(w[k], c.weeklyVolume[k], `case ${i} ${k}`);
  }));
});
