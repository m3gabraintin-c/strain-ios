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

test("progress maths matches Swift", () => {
  for (const c of golden.progress) {
    assert.deepEqual(E.best(c.sets, c.repsFirst), c.best);
    assert.deepEqual(E.personalBests(c.sets, c.repsFirst), c.personalBests);
    const w = E.weeklyVolume(c.sets, c.repsFirst, 1);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(c.weeklyVolume).sort());
    for (const k in w) near(w[k], c.weeklyVolume[k], k);
  }
});
