// Run with: TZ=UTC node --test web-tests/*.test.js
// Data helpers in docs/ui.js, on a small made-up log. Made-up data only.
//
// docs/ui.js is browser code, so the smallest stand-ins let the page's modules load in Node.
// app.js is imported first because that is the entry point index.html loads (ui.js imports from it).
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
function fakeEl() {
  const target = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [], value: "", open: false, hidden: false, textContent: "" };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === "symbol" || k === "then") return undefined;
      if (k === "firstChild" || k === "lastChild") return fakeEl();
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
globalThis.document = {
  title: "", visibilityState: "visible", activeElement: null,
  getElementById: () => fakeEl(), querySelectorAll: () => [],
  createElement: () => fakeEl(), createElementNS: () => fakeEl(), createTextNode: () => ({}), addEventListener() {},
};
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
};
Object.defineProperty(globalThis, "navigator", { value: { language: "en-AU", onLine: false }, configurable: true });
globalThis.location = { hash: "", protocol: "http:", origin: "http://localhost", reload() {} };
globalThis.history = { replaceState() {} };
globalThis.scrollY = 0;
globalThis.scrollTo = () => {};
globalThis.addEventListener = () => {};
const realSetInterval = globalThis.setInterval, realFetch = globalThis.fetch;
globalThis.setInterval = () => 0;
globalThis.fetch = async () => { throw new Error("no network in tests"); };
await import("../docs/app.js");
const ui = await import("../docs/ui.js");
globalThis.setInterval = realSetInterval;
globalThis.fetch = realFetch;

// ------------------------------------------------------------ made-up data

const REF0 = 978307200;                                   // 2001-01-01T00:00:00Z in Swift reference seconds
const refAt = iso => Date.parse(iso) / 1000 - REF0;       // "2026-03-02T18:05:00Z" -> reference seconds

const db = {
  format: "strain-backup", version: 1, sleepTargetHours: 8.5,
  exercises: [
    { id: "ex-squat", name: "Squat", kind: "weighted", perArm: false, isArchived: false, createdAt: 0 },
    { id: "ex-pull", name: "Pull-up", kind: "bodyweight", perArm: false, isArchived: false, createdAt: 0 },
    { id: "ex-plank", name: "Plank", kind: "bodyweight", perArm: false, isArchived: false, createdAt: 0 },
  ],
  sessions: [
    { id: "s1", date: refAt("2026-03-02T18:00:00Z"), durationMinutes: 50, effort: 7, sets: [
      { exerciseID: "ex-squat", reps: 5, weightKg: 80, createdAt: refAt("2026-03-02T18:05:00Z") },
      { exerciseID: "ex-squat", reps: 5, weightKg: 85, createdAt: refAt("2026-03-02T18:10:00Z") },
      { exerciseID: "ex-pull", reps: 8, weightKg: 0, createdAt: refAt("2026-03-02T18:15:00Z") },
    ] },
    { id: "s2", date: refAt("2026-03-05T07:30:00Z"), duration: 30, durationMinutes: 30, effort: null, sets: [
      { exerciseID: "ex-squat", reps: 3, weightKg: 90, createdAt: refAt("2026-03-05T07:40:00Z") },
      { exerciseID: "ex-pull", reps: 6, weightKg: 0, createdAt: refAt("2026-03-05T07:45:00Z") },
    ] },
    { id: "s3", date: refAt("2026-03-06T09:00:00Z"), effort: 5, sets: [] },          // no duration recorded
    { id: "s4", date: refAt("2026-03-06T10:00:00Z"), durationMinutes: 20, sets: [] }, // no effort recorded
    { id: "s5", date: refAt("2026-03-08T08:00:00Z"), durationMinutes: 40, effort: 6, sets: [] },
  ],
  checkIns: [], routines: [],
};

const health = {
  imported: {
    days: {}, sleepNights: {},
    workouts: [
      { name: "Morning run", start: Date.parse("2026-03-05T06:00:00Z"), energyKcal: 320 },
      { name: "Evening walk", start: Date.parse("2026-03-05T21:30:00Z"), energyKcal: 140 },
      { name: "Swim", start: Date.parse("2026-03-06T00:10:00Z"), energyKcal: 60 },
      { name: "Late cycle", start: Date.parse("2026-03-07T23:59:00Z"), energyKcal: 75 },
    ],
  },
  manual: {},
};

const food = {
  profile: { startWeightKg: 70, heightCm: 175, setAt: 0 },
  targets: { kcal: 2200, proteinG: 130 },
  energyUnit: "kcal", exerciseInBudget: false, foods: [], weighIns: [],
  entries: [
    { id: "e1", day: "2026-03-05", name: "Oats", kcal: 300, proteinG: 12, carbsG: 50, fatG: 6 },
    { id: "e2", day: "2026-03-05", name: "Mystery soup", kcal: 180 },          // protein, carbs and fat missing
    { id: "e3", day: "2026-03-06", name: "Banana", kcal: 100, proteinG: 1.2 }, // carbs and fat missing
    { id: "e4", day: "2026-03-04", name: "Boiled egg", kcal: 70, proteinG: 6 },
  ],
  exercise: [
    { id: "x1", day: "2026-03-05", name: "Gym", kcal: 250 },
    { id: "x2", day: "2026-03-06", name: "Walk", kcal: 90 },
  ],
};

ui.setData(db, health, food);
const session = id => db.sessions.find(s => s.id === id);

// ------------------------------------------------------------ lifting

test("setsOf collects only that exercise's sets, across sessions", () => {
  const squats = ui.setsOf("ex-squat");
  assert.equal(squats.length, 3);
  assert.deepEqual(squats.map(x => x.weightKg), [80, 85, 90]);
  assert.deepEqual(squats.map(x => x.reps), [5, 5, 3]);
  assert.deepEqual(ui.setsOf("ex-pull").map(x => x.reps), [8, 6]);
  // An exercise with no sets logged has no data, not an empty set.
  assert.deepEqual(ui.setsOf("ex-plank"), []);
  assert.deepEqual(ui.setsOf("ex-not-a-real-exercise"), []);
});

test("lastSetOf picks the most recent set, or nothing when there is no data", () => {
  const last = ui.lastSetOf("ex-squat");
  assert.equal(last.weightKg, 90);
  assert.equal(last.reps, 3);
  assert.equal(last.createdAt, refAt("2026-03-05T07:40:00Z"));
  assert.equal(ui.lastSetOf("ex-pull").createdAt, refAt("2026-03-05T07:45:00Z"));
  assert.equal(ui.lastSetOf("ex-plank"), undefined);
  assert.equal(ui.lastSetOf("ex-not-a-real-exercise"), undefined);
});

test("records turns sets into dated reps and weights", () => {
  assert.deepEqual(ui.records("ex-squat"), [
    { date: Date.parse("2026-03-02T18:05:00Z"), reps: 5, weightKg: 80 },
    { date: Date.parse("2026-03-02T18:10:00Z"), reps: 5, weightKg: 85 },
    { date: Date.parse("2026-03-05T07:40:00Z"), reps: 3, weightKg: 90 },
  ]);
  assert.deepEqual(ui.records("ex-plank"), []);
  // The date is Unix milliseconds, ready for new Date(...).
  assert.equal(new Date(ui.records("ex-squat")[0].date).toISOString(), "2026-03-02T18:05:00.000Z");
});

test("sessionLoad is duration times effort, and null when either is missing", () => {
  assert.equal(ui.sessionLoad(session("s1")), 350);   // 50 min x 7
  assert.equal(ui.sessionLoad(session("s5")), 240);   // 40 min x 6
  assert.equal(ui.sessionLoad(session("s2")), null);  // effort recorded as null: no data, not 0
  assert.equal(ui.sessionLoad(session("s3")), null);  // no duration
  assert.equal(ui.sessionLoad(session("s4")), null);  // no effort
  assert.equal(ui.sessionLoad({}), null);
  // A zero that was actually recorded is data.
  assert.equal(ui.sessionLoad({ durationMinutes: 20, effort: 0 }), 0);
  assert.equal(ui.sessionLoad({ durationMinutes: 0, effort: 5 }), 0);
});

// ------------------------------------------------------------ food

test("entriesOn returns the food entries for one day, and an empty list for a day with none", () => {
  assert.deepEqual(ui.entriesOn("2026-03-05").map(e => e.id), ["e1", "e2"]);
  assert.deepEqual(ui.entriesOn("2026-03-06").map(e => e.id), ["e3"]);
  assert.deepEqual(ui.entriesOn("2026-03-04").map(e => e.id), ["e4"]);
  assert.deepEqual(ui.entriesOn("2026-03-08"), []);
  assert.deepEqual(ui.entriesOn("2026-02-01"), []);
});

test("sumOf adds one field across a list, counting a missing field as nothing in the total", () => {
  assert.equal(ui.sumOf(ui.entriesOn("2026-03-05"), "kcal"), 480);        // 300 + 180
  assert.equal(ui.sumOf(ui.entriesOn("2026-03-06"), "kcal"), 100);
  assert.ok(Math.abs(ui.sumOf(food.entries, "proteinG") - 19.2) < 1e-9);  // 12 + 6 + 1.2; the soup has none listed
  assert.equal(ui.sumOf(ui.entriesOn("2026-03-06"), "carbsG"), 0);        // banana has no carbs listed
  assert.equal(ui.sumOf([], "kcal"), 0);
  assert.equal(ui.sumOf([{ kcal: null }, { kcal: 120 }], "kcal"), 120);
  assert.equal(ui.sumOf([{ kcal: 0 }, { kcal: 120 }], "kcal"), 120);
});

test("targetOf uses the personal target, falls back to the placeholder, and keeps a recorded zero", () => {
  assert.equal(ui.targetOf("kcal"), 2200);
  assert.equal(ui.targetOf("proteinG"), 130);
  assert.equal(ui.targetOf("carbsG"), 220);   // not set: placeholder
  assert.equal(ui.targetOf("fatG"), 65);      // not set: placeholder
  assert.equal(ui.targetOf("fibreG"), undefined);   // no placeholder for this key
  try {
    food.targets.carbsG = 0;
    assert.equal(ui.targetOf("carbsG"), 0);   // an explicit 0 is a real target
    food.targets.kcal = null;
    assert.equal(ui.targetOf("kcal"), 2000);  // null means "not set", so the placeholder shows
  } finally {
    delete food.targets.carbsG;
    food.targets.kcal = 2200;
  }
});

// ------------------------------------------------------------ exercise energy

test("healthWorkoutsOn returns the imported workouts that started on that day", () => {
  assert.deepEqual(ui.healthWorkoutsOn("2026-03-05").map(w => w.name), ["Morning run", "Evening walk"]);
  assert.deepEqual(ui.healthWorkoutsOn("2026-03-06").map(w => w.name), ["Swim"]);
  assert.deepEqual(ui.healthWorkoutsOn("2026-03-07").map(w => w.name), ["Late cycle"]);
  // A day with no workouts has none, not a zero workout.
  assert.deepEqual(ui.healthWorkoutsOn("2026-03-08"), []);
  assert.deepEqual(ui.healthWorkoutsOn("2025-01-01"), []);
  // With no Health import at all, still just "none".
  ui.setData(db, { imported: null, manual: {} }, food);
  assert.deepEqual(ui.healthWorkoutsOn("2026-03-05"), []);
  ui.setData(db, health, food);
});

test("exerciseKcalOn adds logged exercise and Health workouts for the day", () => {
  assert.equal(ui.exerciseKcalOn("2026-03-05"), 710);   // gym 250 + run 320 + walk 140
  assert.equal(ui.exerciseKcalOn("2026-03-06"), 150);   // walk 90 + swim 60
  assert.equal(ui.exerciseKcalOn("2026-03-07"), 75);    // Health workout only
  assert.equal(ui.exerciseKcalOn("2026-03-04"), 0);     // nothing logged that day
  // Only a Health import, no food log entries or logged exercise.
  ui.setData(db, health, { ...food, exercise: [] });
  assert.equal(ui.exerciseKcalOn("2026-03-05"), 460);   // run 320 + walk 140
  ui.setData(db, { imported: null, manual: {} }, { ...food, exercise: [] });
  assert.equal(ui.exerciseKcalOn("2026-03-05"), 0);
  ui.setData(db, health, food);
});

test("durations round to whole minutes before they're split into hours", () => {
  assert.deepEqual([59.7, 119.6, 60, 45.2, 0].map(ui.durationText), ["1 hr 0 min", "2 hr 0 min", "1 hr 0 min", "45 min", "0 min"]);
});
