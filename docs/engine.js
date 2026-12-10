// JavaScript port of Packages/StrainCore (StrainCore.swift, ProgressMath.swift, SleepMath.swift)
// plus the Baseline and load-gauge helpers from Strain/Shared/DesignSystem.swift.
// Keep in step with the Swift: web-tests/engine.test.js compares both on generated cases.
// Days are local calendar days written "YYYY-MM-DD"; `days` maps such keys to DayMetrics objects:
// { hrvMs, restingHR, sleepHours, activeEnergyKcal, strengthLoad, heartRate, feel }, null/undefined = no data.

export const BASELINE_DAYS = 28, MIN_BASELINE_DAYS = 14, MIN_LOG_HISTORY_DAYS = 14;
export const KINDS = ["hrv", "restingHR", "sleep", "feel"];
export const WEIGHT = { hrv: 0.4, restingHR: 0.3, sleep: 0.3, feel: 0.3 };
export const KIND_NAME = { hrv: "Heart rate variability", restingHR: "Resting heart rate", sleep: "Sleep", feel: "How you feel" };
const lowerFirst = t => t[0].toLowerCase() + t.slice(1);
/** Check-in answers, each 1-5, as a 0-100 score. Soreness counts against you. */
export const feelScore = (sleepQuality, energy, soreness) => clamp(((sleepQuality - 1) + (energy - 1) + (5 - soreness)) / 12 * 100);
export const ADVICE = { doMore: "Do more", keepSteady: "Keep it steady", doLess: "Do less", rest: "Rest today" };

// ---------- days ----------

const pad = n => String(n).padStart(2, "0");
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parts = k => k.split("-").map(Number);
export const keyToDate = k => { const [y, m, d] = parts(k); return new Date(y, m - 1, d); };
export function shiftKey(k, n) {
  const [y, m, d] = parts(k);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  const [y1, m1, d1] = parts(a), [y2, m2, d2] = parts(b);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
}
/** `count` day keys ending today, oldest first. */
export const lastDays = (today, count) => Array.from({ length: count }, (_, i) => shiftKey(today, i - count + 1));

// ---------- maths ----------

export const clamp = x => Math.min(100, Math.max(0, x));
export const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Sample standard deviation (n - 1). One value gives 0. */
export function standardDeviation(xs, m) {
  if (xs.length < 2) return 0;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) * (x - m), 0) / (xs.length - 1));
}
export const fmt = (x, digits) => x.toFixed(digits);
const has = v => v !== null && v !== undefined;
const componentCount = m => [m.hrvMs, m.restingHR, m.sleepHours].filter(has).length;
const easier = a => (a === "doMore" ? "keepSteady" : a === "rest" ? "rest" : "doLess");
export const loadRatio = l => {
  const r = [l.activityRatio, l.strengthRatio].filter(has);
  return r.length ? Math.max(...r) : null;
};

// ---------- recommendation engine ----------

/** Load ratio from complete days ending the day before `today`. */
export function loadResult(today, days, firstLogDay) {
  const last7 = Array.from({ length: 7 }, (_, i) => shiftKey(today, -(i + 1)));
  const last28 = Array.from({ length: 28 }, (_, i) => shiftKey(today, -(i + 1)));

  // Active energy: days without data are skipped (watch not worn), not counted as 0.
  let activityRatio = null;
  const e7 = last7.map(d => days[d]?.activeEnergyKcal).filter(has);
  const e28 = last28.map(d => days[d]?.activeEnergyKcal).filter(has);
  if (e7.length && e28.length && mean(e28) > 0) activityRatio = mean(e7) / mean(e28);

  // Strength: rest days count as 0. Needs 14 days of log history ending yesterday.
  let strengthRatio = null;
  if (firstLogDay) {
    const historyDays = daysBetween(firstLogDay, today);
    if (historyDays >= MIN_LOG_HISTORY_DAYS) {
      const span = Math.min(historyDays, 28);
      const s7 = last7.reduce((a, d) => a + (days[d]?.strengthLoad ?? 0), 0) / 7;
      const s28 = last28.slice(0, span).reduce((a, d) => a + (days[d]?.strengthLoad ?? 0), 0) / span;
      if (s28 > 0) strengthRatio = s7 / s28;
    }
  }
  return { activityRatio, strengthRatio };
}

function zScored(kind, value, base, inverted) {
  if (!base.length) return null;
  const m = mean(base), sd = standardDeviation(base, m);
  const z = sd > 0 ? (value - m) / sd : 0;   // SD 0 scores 50
  return { kind, value, baselineMean: m, baselineSD: sd, score: clamp(50 + (inverted ? -25 : 25) * z) };
}

function describe(c, sleepTarget) {
  if (c.kind === "sleep")
    return `You slept ${fmt(c.value, 1)} h, ${fmt(c.value / sleepTarget * 100, 0)}% of your ${fmt(sleepTarget, 1)} h target.`;
  if (c.kind === "feel") {
    const word = c.score >= 80 ? "great" : c.score >= 60 ? "good" : c.score >= 40 ? "okay" : c.score >= 20 ? "tired" : "rough";
    return `Your check-in says you feel ${word} today.`;
  }
  const unit = c.kind === "hrv" ? "ms" : "bpm";
  const m = c.baselineMean ?? 0, sd = c.baselineSD ?? 0;
  const now = `${KIND_NAME[c.kind]} is ${fmt(c.value, 0)} ${unit}`;
  if (!(sd > 0)) return `${now}; your usual is ${fmt(m, 0)} ${unit}.`;
  const z = Math.abs(c.value - m) / sd;
  if (z < 0.5) return `${now}, close to your usual ${fmt(m, 0)} ${unit}.`;
  const degree = z < 1 ? "a little" : z < 2 ? "clearly" : "far";
  return `${now}, ${degree} ${c.value > m ? "higher" : "lower"} than your usual ${fmt(m, 0)} ${unit}.`;
}

function reasons(components, load, sleepTarget) {
  const candidates = components.map(c => ({ impact: WEIGHT[c.kind] * Math.abs(c.score - 50), text: describe(c, sleepTarget) }));
  const ratio = loadRatio(load);
  if (ratio !== null) {
    const what = ratio === load.activityRatio ? "activity" : "strength training";
    const impact = ratio > 1.5 ? 1000 : ratio > 1.3 ? 500 : Math.abs(ratio - 1) * 50;
    const pct = (ratio - 1) * 100;
    const amount = Math.abs(pct) < 5 ? "about the same as usual" : `${fmt(Math.abs(pct), 0)}% ${pct > 0 ? "more" : "less"} than usual`;
    candidates.push({ impact, text: `Your ${what} over the last 7 days was ${amount}.` });
  }
  return candidates.sort((a, b) => b.impact - a.impact).slice(0, 2).map(c => c.text);
}

/**
 * Returns { status: "recommendation" | "buildingBaseline" | "notEnoughData", advice, baselineDays,
 *           recovery, components, load, reasons, notes }.
 */
export function assess({ today, days, firstLogDay = null, sick = false, sleepTarget = 8.5 }) {
  const load = loadResult(today, days, firstLogDay);
  const result = (status, extra) => ({ status, advice: null, baselineDays: null, recovery: null, components: [],
                                       load, reasons: [], notes: [], ...extra });
  if (sick) return result("recommendation", { advice: "rest", reasons: ["You marked yourself sick, sore or injured."] });

  const baseline = [];
  for (let i = 1; i <= BASELINE_DAYS; i++) { const m = days[shiftKey(today, -i)]; if (m) baseline.push(m); }
  const usable = baseline.filter(m => componentCount(m) >= 2).length;
  const ready = usable >= MIN_BASELINE_DAYS;

  // HRV and resting heart rate wait for the baseline; sleep and the check-in are scored on their own.
  const t = days[today];
  const components = [];
  if (ready && has(t?.hrvMs)) { const c = zScored("hrv", t.hrvMs, baseline.map(m => m.hrvMs).filter(has), false); if (c) components.push(c); }
  if (ready && has(t?.restingHR)) { const c = zScored("restingHR", t.restingHR, baseline.map(m => m.restingHR).filter(has), true); if (c) components.push(c); }
  if (has(t?.sleepHours) && sleepTarget > 0)
    components.push({ kind: "sleep", value: t.sleepHours, baselineMean: null, baselineSD: null, score: clamp(t.sleepHours / sleepTarget * 100) });
  if (has(t?.feel)) components.push({ kind: "feel", value: t.feel, baselineMean: null, baselineSD: null, score: clamp(t.feel) });
  const missing = ["hrv", "restingHR", "sleep"].filter(k => !components.some(c => c.kind === k)).map(k => lowerFirst(KIND_NAME[k]));

  if (components.length < 2) {
    if (!ready) return result("buildingBaseline", { baselineDays: usable });
    return result("notEnoughData", { components, notes: ["Missing today: " + missing.join(", ") + ". Add a check-in, or wear your watch tonight."] });
  }

  const totalWeight = components.reduce((a, c) => a + WEIGHT[c.kind], 0);
  const recovery = components.reduce((a, c) => a + c.score * WEIGHT[c.kind], 0) / totalWeight;

  let advice = recovery >= 67 ? "doMore" : recovery >= 34 ? "keepSteady" : "doLess";
  const notes = [];
  const ratio = loadRatio(load);
  if (ratio !== null) {
    if (ratio > 1.5) advice = "doLess"; else if (ratio > 1.3) advice = easier(advice);
  } else {
    notes.push("No training history yet, so this is based on recovery only.");
  }
  if (!ready) {
    if (usable > 0) notes.push(`Heart rate variability and resting heart rate count once there are 14 days of watch data (${usable}/14).`);
  } else if (missing.length) notes.push(`No ${missing.join(" or ")} today, so the other measures count more.`);
  return result("recommendation", { advice, recovery, components, reasons: reasons(components, load, sleepTarget), notes });
}

// ---------- progress ----------
// A set record is { date (ms), reps, weightKg }.

const tupleGreater = (a1, a2, b1, b2) => a1 > b1 || (a1 === b1 && a2 > b2);
/** Bodyweight exercises rank by reps first (added kg breaks ties); weighted ones by kg first. */
export const isBetter = (a, b, repsFirst) =>
  repsFirst ? tupleGreater(a.reps, a.weightKg, b.reps, b.weightKg) : tupleGreater(a.weightKg, a.reps, b.weightKg, b.reps);
export const best = (sets, repsFirst) => sets.reduce((b, s) => (b === null ? s : isBetter(s, b, repsFirst) ? s : b), null);
/** Sets that beat every earlier set, oldest first. */
export function personalBests(sets, repsFirst) {
  const out = [];
  for (const s of [...sets].sort((a, b) => a.date - b.date))
    if (!out.length || isBetter(s, out[out.length - 1], repsFirst)) out.push(s);
  return out;
}
/** Start of the week containing `date`, as a day key. `firstDay`: 1 = Monday ... 7 = Sunday. */
export function weekStart(date, firstDay) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const back = (d.getDay() - (firstDay % 7) + 7) % 7;
  d.setDate(d.getDate() - back);
  return dayKey(d);
}
/** Weekly totals keyed by week start: reps for bodyweight, reps x kg for weighted. */
export function weeklyVolume(sets, repsOnly, firstDay) {
  const out = {};
  for (const s of sets) {
    const w = weekStart(new Date(s.date), firstDay);
    out[w] = (out[w] ?? 0) + (repsOnly ? s.reps : s.reps * s.weightKg);
  }
  return out;
}

// ---------- sleep ----------

/**
 * Total asleep hours per wake day. `intervals`: [{ start, end }] in ms, asleep stages only, every source.
 * Overlaps are merged; blocks less than `gapMs` apart form one sleep, assigned to the local day it ends.
 */
export function sleepHoursByWakeDay(intervals, gapMs = 2 * 3600e3) {
  const merged = [];
  for (const i of [...intervals].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else merged.push({ start: i.start, end: i.end });
  }
  const out = {};
  let seconds = 0, end = null;
  const close = () => { if (end !== null) { const k = dayKey(new Date(end)); out[k] = (out[k] ?? 0) + seconds / 3600; } };
  for (const b of merged) {
    if (end !== null && b.start - end > gapMs) { close(); seconds = 0; }
    seconds += (b.end - b.start) / 1000;
    end = b.end;
  }
  close();
  return out;
}

// ---------- display helpers (DesignSystem.swift) ----------

/** Mean and sample SD (null below two values), or null with no values. */
export function baseline(values) {
  if (!values.length) return null;
  const m = mean(values);
  return { mean: m, sd: values.length > 1 ? standardDeviation(values, m) : null };
}
/** -1 below, 0 usual, 1 above. "Usual" is within half an SD (or 5 % without an SD). */
export function direction(base, value) {
  const tol = (base.sd ?? 0) > 0 ? base.sd * 0.5 : Math.abs(base.mean) * 0.05;
  return value > base.mean + tol ? 1 : value < base.mean - tol ? -1 : 0;
}
export const loadState = r =>
  r > 1.5 ? { text: "Well above usual", tone: "low" } : r > 1.3 ? { text: "Above usual", tone: "okay" }
  : r < 0.8 ? { text: "Lighter than usual", tone: "good" } : { text: "Balanced", tone: "good" };
export const band = score => (score >= 67 ? "good" : score >= 34 ? "okay" : "low");
