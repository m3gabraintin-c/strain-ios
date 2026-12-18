// Run with: TZ=UTC node --test web-tests/*.test.js
// Formatting and unit helpers in docs/ui.js. Made-up data only.
//
// docs/ui.js is browser code: it reads localStorage, navigator and the DOM when it loads, and the page
// boots through app.js (ui.js imports refresh from app.js, so importing ui.js first leaves $ unset).
// The stand-ins below are just big enough for the modules to load; nothing here touches docs/.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../docs/engine.js";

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
await import("../docs/app.js");   // the entry point index.html loads
const ui = await import("../docs/ui.js");
globalThis.setInterval = realSetInterval;
globalThis.fetch = realFetch;

const closeTo = (a, b, what = "", eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} vs ${b}`);
/** Runs fn with the unit preference set to `u` (kg or lb), then puts it back. */
function withUnit(u, fn) {
  const old = ui.prefs.unit;
  ui.prefs.unit = u;
  try { fn(); } finally { ui.prefs.unit = old; }
}

// ------------------------------------------------------------ numbers and units

test("num fixes the decimal places and groups thousands", () => {
  assert.equal(ui.num(1234.5, 2), "1,234.50");
  assert.equal(ui.num(0, 2), "0.00");
  assert.equal(ui.num(0, 0), "0");
  assert.equal(ui.num(7, 1), "7.0");
  assert.equal(ui.num(-42.126, 2), "-42.13");
  assert.equal(ui.num(-0.5, 0), "-1");
  assert.equal(ui.num(1234567.891, 3), "1,234,567.891");
});

test("formatted shows a dash for missing values and a unit otherwise", () => {
  for (const v of [null, undefined, NaN, Infinity, -Infinity]) assert.equal(ui.formatted(v, 1, "kg"), "—", String(v));
  assert.equal(ui.formatted(0, 1, "kg"), "0.0 kg");
  assert.equal(ui.formatted(12.345, 2, "kg"), "12.35 kg");
  assert.equal(ui.formatted(-2.5, 1, "h"), "-2.5 h");
  assert.equal(ui.formatted(1500, 0, "kcal"), "1,500 kcal");
});

test("unit preference controls toUnit, fromUnit and unitStep", () => {
  withUnit("kg", () => {
    assert.equal(ui.unit(), "kg");
    assert.equal(ui.toUnit(10), 10);
    assert.equal(ui.fromUnit(10), 10);
    assert.equal(ui.unitStep(), 0.5);
  });
  withUnit("lb", () => {
    assert.equal(ui.unit(), "lb");
    closeTo(ui.toUnit(10), 22.046226218, "10 kg in lb");
    closeTo(ui.fromUnit(2.2046226218), 1, "2.2046 lb in kg");
    assert.equal(ui.unitStep(), 2.5);
    assert.equal(ui.toUnit(0), 0);
    assert.equal(ui.fromUnit(0), 0);
  });
});

test("kg to lb and back returns the same weight", () => {
  withUnit("lb", () => {
    for (const kg of [0, 0.5, 2.5, 20, 62.5, 100, 147.42, 300]) closeTo(ui.fromUnit(ui.toUnit(kg)), kg, `${kg} kg round trip`);
    for (const lb of [-5, 0, 2.5, 45, 225]) closeTo(ui.toUnit(ui.fromUnit(lb)), lb, `${lb} lb round trip`);
    closeTo(ui.toUnit(ui.fromUnit(-5)), -5, "negative weights round trip");
  });
  withUnit("kg", () => {
    closeTo(ui.fromUnit(ui.toUnit(72.5)), 72.5, "kg round trip in kg mode");
    closeTo(ui.fromUnit(ui.toUnit(-3)), -3, "negative kg round trip in kg mode");
  });
});

test("kgText rounds for display: 2 decimals in kg, 1 in lb", () => {
  withUnit("kg", () => {
    assert.equal(ui.kgText(0), "0 kg");
    assert.equal(ui.kgText(5), "5 kg");
    assert.equal(ui.kgText(12.345), "12.35 kg");
    assert.equal(ui.kgText(12.344), "12.34 kg");
    assert.equal(ui.kgText(1000), "1,000 kg");
    assert.equal(ui.kgText(-2.5), "-2.5 kg");
  });
  withUnit("lb", () => {
    assert.equal(ui.kgText(0), "0 lb");
    assert.equal(ui.kgText(10), "22 lb");        // 22.046 -> 22.0
    assert.equal(ui.kgText(10.02), "22.1 lb");   // 22.090 -> 22.1
    assert.equal(ui.kgText(100), "220.5 lb");    // 220.462 -> 220.5
  });
});

test("changeText describes a load ratio in words", () => {
  assert.equal(ui.changeText(1), "about the same as usual");
  assert.equal(ui.changeText(1.049), "about the same as usual");
  assert.equal(ui.changeText(0.951), "about the same as usual");
  assert.equal(ui.changeText(1.05), "5% more than usual");
  assert.equal(ui.changeText(0.95), "5% less than usual");
  assert.equal(ui.changeText(1.42), "42% more than usual");
  assert.equal(ui.changeText(1.424), "42% more than usual");
  assert.equal(ui.changeText(0.8), "20% less than usual");
  assert.equal(ui.changeText(2), "100% more than usual");
  assert.equal(ui.changeText(0.5), "50% less than usual");
  assert.equal(ui.changeText(0), "100% less than usual");
});

test("plural adds s except for exactly one", () => {
  assert.equal(ui.plural(1, "rep"), "1 rep");
  assert.equal(ui.plural(0, "rep"), "0 reps");
  assert.equal(ui.plural(2, "set"), "2 sets");
  assert.equal(ui.plural(-1, "rep"), "-1 reps");
  assert.equal(ui.plural(1.5, "hour"), "1.5 hours");
});

test("durationText splits hours and minutes", () => {
  assert.equal(ui.durationText(0), "0 min");
  assert.equal(ui.durationText(45), "45 min");
  assert.equal(ui.durationText(60), "1 hr 0 min");
  assert.equal(ui.durationText(90), "1 hr 30 min");
  assert.equal(ui.durationText(125), "2 hr 5 min");
  assert.equal(ui.durationText(45.4), "45 min");
  assert.equal(ui.durationText(60.6), "1 hr 1 min");
  assert.equal(ui.durationText(135.6), "2 hr 16 min");
});

// ------------------------------------------------------------ exercises

const exercises = [
  { id: "ex-squat", name: "Squat", kind: "weighted", perArm: false, isArchived: false, createdAt: 0 },
  { id: "ex-pull", name: "Pull-up", kind: "bodyweight", perArm: false, isArchived: false, createdAt: 0 },
  { id: "ex-curl", name: "Curl", kind: "weighted", perArm: true, isArchived: false, createdAt: 0 },
];
const emptyFood = { foods: [], entries: [], exercise: [], weighIns: [], targets: {}, energyUnit: "kcal", profile: null };
const emptyHealth = { imported: null, manual: {} };
const useDb = () => ui.setData({ format: "strain-backup", version: 1, exercises, sessions: [] }, emptyHealth, emptyFood);

test("weightText covers bodyweight, added weight, weighted and per-arm sets", () => {
  useDb();
  withUnit("kg", () => {
    assert.equal(ui.weightText({ exerciseID: "ex-pull", weightKg: 0, reps: 8 }), "bodyweight");
    assert.equal(ui.weightText({ exerciseID: "ex-pull", weightKg: 5, reps: 8 }), "bodyweight +5 kg");
    assert.equal(ui.weightText({ exerciseID: "ex-pull", weightKg: 2.5, reps: 8 }), "bodyweight +2.5 kg");
    assert.equal(ui.weightText({ exerciseID: "ex-squat", weightKg: 60, reps: 5 }), "60 kg");
    assert.equal(ui.weightText({ exerciseID: "ex-squat", weightKg: 62.25, reps: 5 }), "62.25 kg");
    assert.equal(ui.weightText({ exerciseID: "ex-curl", weightKg: 60, reps: 10 }), "60 kg per arm");
    // An exercise that is no longer in the log: show the weight without a suffix.
    assert.equal(ui.weightText({ exerciseID: "ex-gone", weightKg: 40, reps: 5 }), "40 kg");
  });
  withUnit("lb", () => {
    assert.equal(ui.weightText({ exerciseID: "ex-curl", weightKg: 100, reps: 10 }), "220.5 lb per arm");
    assert.equal(ui.weightText({ exerciseID: "ex-pull", weightKg: 0, reps: 8 }), "bodyweight");
    assert.equal(ui.weightText({ exerciseID: "ex-pull", weightKg: 10, reps: 8 }), "bodyweight +22 lb");
  });
});

// ------------------------------------------------------------ dates and times
// The expected strings are built with the same Intl options the helper promises, so the tests check
// which date is formatted and which fields are asked for without depending on the machine's locale.

const dayOpts = { weekday: "short", day: "numeric", month: "short" };

test("dayText formats a day key with weekday, day and short month", () => {
  assert.equal(ui.dayText("2026-03-09"), new Date(2026, 2, 9).toLocaleDateString(undefined, dayOpts));
  assert.equal(ui.dayText("2025-12-31"), new Date(2025, 11, 31).toLocaleDateString(undefined, dayOpts));
  assert.ok(ui.dayText("2026-03-09").includes("9"));
  assert.ok(ui.dayText("2026-03-09").includes("Mar"));
  assert.equal(ui.dayText("2026-03-09"), E.keyToDate("2026-03-09").toLocaleDateString(undefined, dayOpts));
});

test("longDate, shortDate and timeText format Unix milliseconds", () => {
  const ms = Date.UTC(2026, 2, 9, 14, 5);   // tests run with TZ=UTC
  assert.equal(ui.longDate(ms), new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  assert.equal(ui.shortDate(ms), new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }));
  assert.equal(ui.timeText(ms), new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
  assert.ok(ui.longDate(ms).includes("2026") && ui.longDate(ms).includes("March"));
  assert.ok(ui.shortDate(ms).includes("Mar") && ui.shortDate(ms).includes("2026"));
  assert.ok(ui.timeText(ms).includes("05"));      // minutes are always two digits
  // The epoch is a real date, not "no data".
  assert.equal(ui.shortDate(0), new Date(0).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }));
  // Different times on the same day format differently.
  assert.notEqual(ui.timeText(Date.UTC(2026, 2, 9, 9, 5)), ui.timeText(Date.UTC(2026, 2, 9, 21, 5)));
});

test("heightText uses cm in metric and feet and inches in imperial", () => {
  withUnit("kg", () => {
    assert.equal(ui.heightText(175), "175 cm");
    assert.equal(ui.heightText(175.4), "175 cm");
    assert.equal(ui.heightText(174.6), "175 cm");
    assert.equal(ui.heightText(0), "0 cm");
  });
  withUnit("lb", () => {
    assert.equal(ui.heightText(175), "5 ft 9 in");    // 68.9 in -> 69 in
    assert.equal(ui.heightText(152.4), "5 ft 0 in");  // 60 in
    assert.equal(ui.heightText(182.9), "6 ft 0 in");  // 72 in
    assert.equal(ui.heightText(30), "1 ft 0 in");     // 11.8 in -> 12 in
    assert.equal(ui.heightText(0), "0 ft 0 in");
  });
});

// ------------------------------------------------------------ food amounts and energy

test("portionText describes weighed amounts and named portions", () => {
  // No nutrient data per 100 g/ml: nothing to describe.
  assert.equal(ui.portionText({ qty: 1, portionAmount: 100, unit: "g" }), null);
  assert.equal(ui.portionText({ per100: false, qty: 1, portionAmount: 100, unit: "g" }), null);
  // Plain weight or volume.
  assert.equal(ui.portionText({ per100: true, qty: 1.5, portionAmount: 100, unit: "g" }), "150 g");
  assert.equal(ui.portionText({ per100: true, qty: 1, portionAmount: 250, unit: "ml" }), "250 mL");
  assert.equal(ui.portionText({ per100: true, qty: 12, portionAmount: 100, unit: "g" }), "1,200 g");
  assert.equal(ui.portionText({ per100: true, qty: 0.5, portionAmount: 100, unit: "g", portion: "" }), "50 g");
  // Named portions: singular qty has no multiplier.
  assert.equal(ui.portionText({ per100: true, qty: 1, portionAmount: 127, unit: "g", portion: "1 medium banana" }), "1 medium banana (127 g)");
  assert.equal(ui.portionText({ per100: true, qty: 2, portionAmount: 30, unit: "g", portion: "1 slice" }), "2 × 1 slice (60 g)");
  assert.equal(ui.portionText({ per100: true, qty: 1.5, portionAmount: 80, unit: "g", portion: "1 cup" }), "1.5 × 1 cup (120 g)");
  assert.equal(ui.portionText({ per100: true, qty: 1.333, portionAmount: 100, unit: "ml", portion: "1 glass" }), "1.33 × 1 glass (133 mL)");
});

test("energyNum and energyText follow the kJ setting", () => {
  const old = ui.food.energyUnit;
  try {
    ui.food.energyUnit = "kcal";
    assert.equal(ui.energyNum(100), "100");
    assert.equal(ui.energyNum(1234.6), "1,235");
    assert.equal(ui.energyNum(0), "0");
    assert.equal(ui.energyText(100), "100 kcal");
    assert.equal(ui.energyText(0), "0 kcal");
    ui.food.energyUnit = "kJ";
    assert.equal(ui.energyNum(100), "418");         // 100 x 4.184 = 418.4
    assert.equal(ui.energyNum(250), "1,046");       // 250 x 4.184 = 1046
    assert.equal(ui.energyNum(0), "0");
    assert.equal(ui.energyText(100), "418 kJ");
    assert.equal(ui.energyText(0), "0 kJ");
  } finally {
    ui.food.energyUnit = old;
  }
});

test("numberOrNull treats blank input as no value but keeps zero", () => {
  for (const v of ["", "   ", null, undefined]) assert.equal(ui.numberOrNull(v), null, JSON.stringify(v));
  assert.equal(ui.numberOrNull("12"), 12);
  assert.equal(ui.numberOrNull(" 3.5 "), 3.5);
  assert.equal(ui.numberOrNull("0"), 0);
  assert.equal(ui.numberOrNull(0), 0);
  assert.equal(ui.numberOrNull("-2"), -2);
  assert.equal(ui.numberOrNull("1e3"), 1000);
  assert.notEqual(ui.numberOrNull("0"), null);
});

// ------------------------------------------------------------ Swift reference dates

test("refToMs and msToRef convert between Swift reference seconds and Unix milliseconds", () => {
  assert.equal(ui.refToMs(0), 978307200000);                      // 2001-01-01T00:00:00Z
  assert.equal(new Date(ui.refToMs(0)).toISOString(), "2001-01-01T00:00:00.000Z");
  assert.equal(ui.msToRef(978307200000), 0);
  assert.equal(ui.refToMs(-978307200), 0);                        // 1970-01-01T00:00:00Z
  assert.equal(ui.msToRef(0), -978307200);
  const ms = Date.UTC(2026, 2, 9, 12, 0, 0);
  closeTo(ui.msToRef(ms), (ms - 978307200000) / 1000, "2026-03-09 in reference seconds");
  // Floats hold about 15 significant digits, so a 2026 date in milliseconds comes back to within a fraction of a millisecond.
  for (const s of [-12345.67, -1, 0, 1, 794, 794000000.123]) closeTo(ui.msToRef(ui.refToMs(s)), s, `round trip ${s}`, 1e-5);
  for (const m of [-5000.5, 0, 978307200000, ms]) closeTo(ui.refToMs(ui.msToRef(m)), m, `round trip ${m}`, 1e-2);
});
