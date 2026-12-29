import assert from "node:assert/strict";
import test from "node:test";
import * as E from "../docs/engine.js";

// StrainCoreTests/SetTypeTests.swift checks the same cases.
test("only warm-ups don't count", () => {
  assert.deepEqual(E.SET_TYPES, ["normal", "warmup", "drop", "failure"]);
  assert.deepEqual(E.SET_TYPES.map(E.setCounts), [true, false, true, true]);
  assert.equal(E.setCounts(undefined), true, "a set from before set types is normal");
});

test("a session counts unless it is all warm-ups", () => {
  assert.equal(E.sessionCounts([]), true);
  assert.equal(E.sessionCounts(["warmup", "warmup"]), false);
  assert.equal(E.sessionCounts(["warmup", "normal"]), true);
  assert.equal(E.sessionCounts(["warmup", undefined]), true);
  assert.equal(E.sessionCounts(["drop"]), true);
});
