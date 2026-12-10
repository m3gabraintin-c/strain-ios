// Run with: TZ=UTC node --test web-tests/   (golden.json comes from the real Swift StrainCore, in UTC)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as E from "../docs/engine.js";

const golden = JSON.parse(readFileSync(new URL("golden.json", import.meta.url)));
const near = (a, b, what) => (a === null || b === null) ? assert.equal(a, b, what) : assert.ok(Math.abs(a - b) < 1e-5, `${what}: ${a} vs ${b}`);

test("engine matches Swift", () => {
  golden.engine.forEach(({ input, expected: x }, i) => {
    const a = E.assess(input);
    assert.equal(a.status, x.status, `case ${i} status`);
    assert.equal(a.advice, x.advice, `case ${i} advice`);
    assert.equal(a.baselineDays, x.baselineDays, `case ${i} baseline days`);
    near(a.recovery, x.recovery, `case ${i} recovery`);
    near(a.load.activityRatio, x.activityRatio, `case ${i} activity`);
    near(a.load.strengthRatio, x.strengthRatio, `case ${i} strength`);
    assert.equal(a.components.length, x.components.length, `case ${i} components`);
    a.components.forEach((c, j) => { assert.equal(c.kind, x.components[j].kind); near(c.score, x.components[j].score, `case ${i} score`); });
    assert.deepEqual(a.reasons, x.reasons, `case ${i} reasons`);
    assert.deepEqual(a.notes, x.notes, `case ${i} notes`);
  });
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
