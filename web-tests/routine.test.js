// Same cases as Packages/StrainCore/Tests/StrainCoreTests/RoutinePlanTests.swift.
// Run with: TZ=UTC node --test web-tests/routine.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../docs/engine.js";

const plan = () => E.startPlan("r", "2026-12-14", ["a", "gone", "b", "c", "a", "d"], new Set(["a", "b", "c", "d"]));

test("start keeps routine order without missing or repeated exercises", () => {
  const p = plan();
  assert.deepEqual(p, { routineID: "r", day: "2026-12-14", order: ["a", "b", "c", "d"], skipped: [] });
  assert.deepEqual(E.planRemaining(p), ["a", "b", "c", "d"]);
});

test("skip and restore", () => {
  let p = E.planSkip(E.planSkip(E.planSkip(plan(), "b"), "b"), "gone");
  assert.deepEqual(E.planRemaining(p), ["a", "c", "d"]);
  assert.deepEqual(p.skipped, ["b"]);
  p = E.planRestore(p, "b");
  assert.deepEqual(E.planRemaining(p), ["a", "b", "c", "d"]);
  assert.deepEqual(p.skipped, []);
});

test("move up and down skips over skipped exercises", () => {
  let p = E.planSkip(plan(), "b");
  p = E.planMove(p, "c", -1);
  assert.deepEqual(E.planRemaining(p), ["c", "a", "d"]);
  assert.equal(E.planMove(p, "c", -1), null);
  assert.equal(E.planMove(p, "d", 1), null);
  p = E.planMove(p, "c", 1);
  assert.deepEqual(E.planRemaining(p), ["a", "c", "d"]);
});

test("next is the first undone exercise after the current one, wrapping round", () => {
  const p = plan();
  assert.equal(E.planNext(p, null, new Set()), "a");
  assert.equal(E.planNext(p, "b", new Set(["a"])), "c");
  assert.equal(E.planNext(p, "d", new Set(["b"])), "a");
  assert.equal(E.planNext(p, "a", new Set(["a", "b", "c", "d"])), null);
  assert.equal(E.planNext(E.planSkip(p, "c"), "b", new Set()), "d");
});

test("changes never touch the saved routine", () => {
  const ids = ["a", "b", "c"], p = E.startPlan("r", "2026-12-14", ids, new Set(ids));
  E.planMove(E.planSkip(p, "a"), "c", -1);
  assert.deepEqual(ids, ["a", "b", "c"]);
  assert.deepEqual(p.order, ["a", "b", "c"]);
});
