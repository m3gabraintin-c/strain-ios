// Run with: TZ=UTC node --test web-tests/*.test.js
// The rest of the helpers exported from docs/ui.js (ui-format and ui-data cover the others). Made-up data only.
//
// Same smallest browser stand-ins as ui-data.test.js, so the page's modules load in Node.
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

const REF0 = 978307200;                                   // 2001-01-01T00:00:00Z in Swift reference seconds
const refAt = iso => Date.parse(iso) / 1000 - REF0;
const TODAY = ui.today();

const db = {
  format: "strain-backup", version: 1, sleepTargetHours: 7.5,
  exercises: [
    { id: "ex-squat", name: "Squat", kind: "weighted", perArm: false, isArchived: false, createdAt: 0 },
    { id: "ex-curl", name: "Curl", kind: "weighted", perArm: true, isArchived: false, createdAt: 0 },
    { id: "ex-pull", name: "Pull-up", kind: "bodyweight", perArm: false, isArchived: false, createdAt: 0 },
  ],
  sessions: [
    { id: "s1", date: refAt("2026-03-02T18:00:00Z"), durationMinutes: 50, effort: 7, sets: [
      { exerciseID: "ex-squat", reps: 5, weightKg: 80, createdAt: refAt("2026-03-02T18:05:00Z") },
    ] },
    { id: "s2", date: refAt("2026-03-02T20:00:00Z"), durationMinutes: 20, effort: 5, sets: [] },   // same day, no sets
    { id: "s3", date: refAt("2026-03-05T07:30:00Z"), durationMinutes: 30, effort: null, sets: [   // effort missing: no load
      { exerciseID: "ex-pull", reps: 8, weightKg: 0, createdAt: refAt("2026-03-05T07:40:00Z") },
    ] },
    { id: "s4", date: refAt("2026-02-27T08:00:00Z"), durationMinutes: 15, effort: 4, sets: [] },   // earlier, but no sets
  ],
  checkIns: [
    { day: "2026-03-05", sleepQuality: 5, energy: 5, soreness: 1 },
    { day: "2026-03-06", sleepQuality: 1, energy: 1, soreness: 5 },
  ],
  routines: [],
};

const health = {
  imported: {
    days: {
      "2026-03-04": { hrvMs: 55, restingHR: 52, sleepHours: 7.2 },
      "2026-03-05": { hrvMs: 60, restingHR: null, sleepHours: 6.8, activeEnergyKcal: 410 },
    },
    sleepNights: {
      "2026-03-05": { start: Date.parse("2026-03-04T12:30:00Z"), end: Date.parse("2026-03-04T19:30:00Z"), hours: { deep: 1, rem: 1.5, core: 4.3, awake: 0.2 } },
      "2026-03-04": { start: Date.parse("2026-03-03T12:00:00Z"), end: Date.parse("2026-03-03T19:20:00Z"), hours: { deep: 1, rem: 1.2, core: 5, awake: 0.1 } },
    },
    workouts: [{ name: "Morning run", start: Date.parse("2026-03-05T06:00:00Z"), energyKcal: 320 }],
  },
  manual: {
    "2026-03-04": { sleepHours: 8 },                  // typed over Apple Health's sleep
    "2026-03-05": { restingHR: 50, hrvMs: null },     // fills a gap; null does not wipe imported HRV
    "2026-03-07": { hrvMs: 48 },                      // a day only typed in
  },
};

const food = { profile: null, targets: {}, energyUnit: "kcal", exerciseInBudget: false, foods: [], weighIns: [], entries: [], exercise: [] };

const emptyDb = { format: "strain-backup", version: 1, exercises: [], sessions: [], checkIns: [], routines: [] };
const emptyHealth = { imported: null, manual: {} };
const emptyFood = { profile: null, targets: {}, energyUnit: "kcal", exerciseInBudget: false, foods: [], weighIns: [], entries: [], exercise: [] };

const withData = fn => () => { ui.setData(db, health, food); fn(); };
const withEmpty = fn => () => { ui.setData(emptyDb, emptyHealth, emptyFood); fn(); };

// ------------------------------------------------------------ text

test("cap capitalises the first letter only", () => {
  assert.equal(ui.cap("about the same as usual"), "About the same as usual");
  assert.equal(ui.cap("42% more than usual"), "42% more than usual");
  assert.equal(ui.cap("a"), "A");
});

test("describeRecord: weighted, per arm and bodyweight", withData(() => {
  assert.equal(ui.prefs.unit, "kg", "en-AU defaults to kg");
  assert.equal(ui.describeRecord(ui.exById("ex-squat"), { reps: 5, weightKg: 100 }), "100 kg × 5");
  assert.equal(ui.describeRecord(ui.exById("ex-curl"), { reps: 10, weightKg: 12.5 }), "12.5 kg per arm × 10");
  assert.equal(ui.describeRecord(ui.exById("ex-pull"), { reps: 12, weightKg: 0 }), "12 reps");
  assert.equal(ui.describeRecord(ui.exById("ex-pull"), { reps: 6, weightKg: 10 }), "6 reps +10 kg");
}));

test("firstWeekday comes from the browser's language", () => {
  // en-AU weeks start on Monday (1). Whatever the locale, it is a day number 1-7.
  assert.equal(ui.firstWeekday, 1);
  assert.ok(Number.isInteger(ui.firstWeekday) && ui.firstWeekday >= 1 && ui.firstWeekday <= 7);
});

test("kj and energyUnitName follow the food energy setting", () => {
  const f = { ...emptyFood };
  ui.setData(emptyDb, emptyHealth, f);
  assert.equal(ui.kj(), false);
  assert.equal(ui.energyUnitName(), "kcal");
  f.energyUnit = "kJ";
  assert.equal(ui.kj(), true);
  assert.equal(ui.energyUnitName(), "kJ");
  f.energyUnit = "kcal";
  assert.equal(ui.energyUnitName(), "kcal");
});

// ------------------------------------------------------------ exercises and sessions

test("exById finds an exercise, or nothing", withData(() => {
  assert.equal(ui.exById("ex-curl").name, "Curl");
  assert.equal(ui.exById("ex-nope"), undefined);
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.equal(ui.exById("ex-curl"), undefined);
}));

test("sessionDay is the local day the session started", withData(() => {
  // Tests run in UTC.
  assert.equal(ui.sessionDay(db.sessions[0]), "2026-03-02");
  assert.equal(ui.sessionDay({ date: refAt("2026-03-05T23:59:59Z") }), "2026-03-05");
  assert.equal(ui.sessionDay({ date: refAt("2026-03-06T00:00:00Z") }), "2026-03-06");
  assert.equal(ui.sessionDay({ date: 0 }), "2001-01-01", "reference date zero is 1 Jan 2001");
}));

test("todaySession finds a session started today, or nothing", () => {
  ui.setData(db, health, food);
  assert.equal(ui.todaySession(), undefined, "the made-up sessions are all in March 2026");
  const now = { id: "now", date: ui.nowRef(), durationMinutes: null, effort: null, sets: [] };
  const d = { ...db, sessions: [...db.sessions, now] };
  ui.setData(d, health, food);
  if (ui.sessionDay(now) === TODAY) assert.equal(ui.todaySession().id, "now"); // skips only if the clock passed midnight mid-test
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.equal(ui.todaySession(), undefined);
});

test("sleepTarget uses the saved target, else 8.5 hours", () => {
  ui.setData(db, health, food);
  assert.equal(ui.sleepTarget(), 7.5);
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.equal(ui.sleepTarget(), 8.5);
  ui.setData({ ...emptyDb, sleepTargetHours: null }, emptyHealth, emptyFood);
  assert.equal(ui.sleepTarget(), 8.5);
});

test("isSick is true only when the sick day is today", () => {
  const before = ui.prefs.sickDay;
  try {
    ui.prefs.sickDay = TODAY;
    assert.equal(ui.isSick(), true);
    ui.prefs.sickDay = "2026-03-05";
    assert.equal(ui.isSick(), TODAY === "2026-03-05");
    ui.prefs.sickDay = "";
    assert.equal(ui.isSick(), false);
  } finally { ui.prefs.sickDay = before; }
});

// ------------------------------------------------------------ health and load

test("healthDays merges manual values over the import, field by field", withData(() => {
  const days = ui.healthDays();
  assert.deepEqual(Object.keys(days).sort(), ["2026-03-04", "2026-03-05", "2026-03-07"]);
  assert.equal(days["2026-03-04"].sleepHours, 8, "typed sleep wins");
  assert.equal(days["2026-03-04"].hrvMs, 55);
  assert.equal(days["2026-03-05"].restingHR, 50, "typed value fills a gap");
  assert.equal(days["2026-03-05"].hrvMs, 60, "a typed null doesn't wipe the imported value");
  assert.deepEqual(days["2026-03-07"], { hrvMs: 48 });
  // Sleep stages only stay with Apple Health's own hours.
  assert.equal(days["2026-03-04"].sleepNight, undefined, "hours typed over: stages dropped");
  assert.equal(days["2026-03-05"].sleepNight, health.imported.sleepNights["2026-03-05"]);
  // It copies: the import itself is not changed.
  assert.equal(health.imported.days["2026-03-04"].sleepHours, 7.2);
  assert.equal(health.imported.days["2026-03-05"].restingHR, null);
}));

test("healthDays with no data is empty", withEmpty(() => {
  assert.deepEqual(ui.healthDays(), {});
}));

test("strengthInput sums load per day and finds the first day with sets", withData(() => {
  const { loadByDay, firstLogDay } = ui.strengthInput();
  // 2 Mar: 50 x 7 + 20 x 5. 5 Mar: effort missing, so no load at all (not 0). 27 Feb: 15 x 4.
  assert.deepEqual(loadByDay, { "2026-03-02": 450, "2026-02-27": 60 });
  assert.equal(firstLogDay, "2026-03-02", "a session with no sets doesn't start the log");
}));

test("strengthInput with no sessions", withEmpty(() => {
  assert.deepEqual(ui.strengthInput(), { loadByDay: {}, firstLogDay: null });
}));

test("allDays adds strength load and check-in scores to the health days", withData(() => {
  const days = ui.allDays();
  assert.equal(days["2026-03-02"].strengthLoad, 450);
  assert.equal(days["2026-02-27"].strengthLoad, 60);
  assert.equal(days["2026-03-05"].strengthLoad, undefined, "no load recorded stays missing");
  assert.equal(days["2026-03-05"].feel, 100);
  assert.equal(days["2026-03-06"].feel, 0, "a real check-in of 0 is data");
  assert.equal(days["2026-03-05"].hrvMs, 60);
  assert.equal(days["2026-03-07"].feel, undefined);
}));

test("allDays with no data is empty", withEmpty(() => {
  assert.deepEqual(ui.allDays(), {});
}));

test("checkInFor finds that day's check-in, or nothing", withData(() => {
  assert.equal(ui.checkInFor("2026-03-05").energy, 5);
  assert.equal(ui.checkInFor("2026-03-06").soreness, 5);
  assert.equal(ui.checkInFor("2026-03-07"), undefined);
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.equal(ui.checkInFor("2026-03-05"), undefined);
}));

test("hasAny is true when any day has that field", withData(() => {
  assert.equal(ui.hasAny("hrvMs"), true);
  assert.equal(ui.hasAny("restingHR"), true);
  assert.equal(ui.hasAny("activeEnergyKcal"), true);
  assert.equal(ui.hasAny("weightKg"), false);
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.equal(ui.hasAny("hrvMs"), false);
  ui.setData(emptyDb, { imported: { days: { "2026-03-01": { hrvMs: null } } }, manual: {} }, emptyFood);
  assert.equal(ui.hasAny("hrvMs"), false, "null is no data");
}));

test("workouts lists imported workouts, or none", withData(() => {
  assert.deepEqual(ui.workouts().map(w => w.name), ["Morning run"]);
  ui.setData(emptyDb, emptyHealth, emptyFood);
  assert.deepEqual(ui.workouts(), []);
  ui.setData(emptyDb, { imported: { days: {} }, manual: {} }, emptyFood);
  assert.deepEqual(ui.workouts(), [], "an import without workouts");
}));
