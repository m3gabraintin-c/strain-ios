// JavaScript port of Packages/StrainCore (StrainCore.swift, ProgressMath.swift, SleepMath.swift)
// plus the Baseline and load-gauge helpers from Strain/Shared/DesignSystem.swift.
// Keep in step with the Swift: web-tests/engine.test.js compares both on generated cases.
// Days are local calendar days written "YYYY-MM-DD"; `days` maps such keys to DayMetrics objects:
// { hrvMs, restingHR, sleepHours, activeEnergyKcal, strengthLoad, heartRate, feel, sleepNight }, null/undefined = no data.
// sleepNight: { start, end, hours: { deep, rem, core, unspecified, awake } } from sleepNightsByWakeDay.
import { message, messageText } from "./messages.js";

export const BASELINE_DAYS = 28, MIN_BASELINE_DAYS = 14, MIN_LOG_HISTORY_DAYS = 14;
export const KINDS = ["hrv", "restingHR", "sleep", "feel"];
export const WEIGHT = { hrv: 0.4, restingHR: 0.3, sleep: 0.3, feel: 0.3 };
export const KIND_NAME = Object.fromEntries(KINDS.map(k => [k, messageText(message(`measure.${k}`))]));
/** Check-in answers, each 1-5, as a 0-100 score. Soreness counts against you. */
export const feelScore = (sleepQuality, energy, soreness) => clamp(((sleepQuality - 1) + (energy - 1) + (5 - soreness)) / 12 * 100);
export const ADVICE = Object.fromEntries(["doMore", "keepSteady", "doLess", "rest"].map(k => [k, messageText(message(`advice.${k}`))]));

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
    return message(c.sleepQuality != null ? "reason.sleepQuality" : "reason.sleep", fmt(c.value, 1), fmt(c.value / sleepTarget * 100, 0),
                   fmt(sleepTarget, 1), ...(c.sleepQuality != null ? [fmt(c.sleepQuality, 0)] : []));
  if (c.kind === "feel") {
    const word = c.score >= 80 ? "great" : c.score >= 60 ? "good" : c.score >= 40 ? "okay" : c.score >= 20 ? "tired" : "rough";
    return message(`reason.feel.${word}`);
  }
  const m = c.baselineMean ?? 0, sd = c.baselineSD ?? 0;
  const say = variant => message(`reason.${c.kind}.${variant}`, fmt(c.value, 0), fmt(m, 0));
  if (!(sd > 0)) return say("noSpread");
  const z = Math.abs(c.value - m) / sd;
  if (z < 0.5) return say("usual");
  const degree = z < 1 ? "little" : z < 2 ? "clearly" : "far";
  return say(`${degree}.${c.value > m ? "higher" : "lower"}`);
}

function reasons(components, load, sleepTarget) {
  const candidates = components.map(c => ({ impact: WEIGHT[c.kind] * Math.abs(c.score - 50), text: describe(c, sleepTarget) }));
  const ratio = loadRatio(load);
  if (ratio !== null) {
    const what = ratio === load.activityRatio ? "activity" : "strength";
    const impact = ratio > 1.5 ? 1000 : ratio > 1.3 ? 500 : Math.abs(ratio - 1) * 50;
    const pct = (ratio - 1) * 100;
    const text = Math.abs(pct) < 5 ? message(`reason.load.${what}.same`)
      : message(`reason.load.${what}.${pct > 0 ? "more" : "less"}`, fmt(Math.abs(pct), 0));
    candidates.push({ impact, text });
  }
  return candidates.sort((a, b) => b.impact - a.impact).slice(0, 2).map(c => c.text);
}

/**
 * Returns { status: "recommendation" | "buildingBaseline" | "notEnoughData", advice, baselineDays,
 *           recovery, components, load, reasonTexts, noteTexts, reasons, notes }.
 * reasonTexts and noteTexts are messages (messages.js); reasons and notes are the same in English.
 */
export function assess({ today, days, firstLogDay = null, sick = false, sleepTarget = 8.5 }) {
  const load = loadResult(today, days, firstLogDay);
  const result = (status, { reasonTexts = [], noteTexts = [], ...extra }) => ({
    status, advice: null, baselineDays: null, recovery: null, components: [], load, ...extra,
    reasonTexts, noteTexts, reasons: reasonTexts.map(m => messageText(m)), notes: noteTexts.map(m => messageText(m)) });
  if (sick) return result("recommendation", { advice: "rest", reasonTexts: [message("reason.sick")] });

  const baseline = [];
  for (let i = 1; i <= BASELINE_DAYS; i++) { const m = days[shiftKey(today, -i)]; if (m) baseline.push(m); }
  const usable = baseline.filter(m => componentCount(m) >= 2).length;
  const ready = usable >= MIN_BASELINE_DAYS;

  // HRV and resting heart rate wait for the baseline; sleep and the check-in are scored on their own.
  const t = days[today];
  const components = [];
  if (ready && has(t?.hrvMs)) { const c = zScored("hrv", t.hrvMs, baseline.map(m => m.hrvMs).filter(has), false); if (c) components.push(c); }
  if (ready && has(t?.restingHR)) { const c = zScored("restingHR", t.restingHR, baseline.map(m => m.restingHR).filter(has), true); if (c) components.push(c); }
  if (has(t?.sleepHours) && sleepTarget > 0) {
    // A night with stages scores by quality (duration is 40% of it); otherwise by hours alone.
    const q = t.sleepNight && hasStages(t.sleepNight) ? sleepQuality(t.sleepNight, sleepTarget).score : null;
    components.push({ kind: "sleep", value: t.sleepHours, baselineMean: null, baselineSD: null,
                      score: q ?? clamp(t.sleepHours / sleepTarget * 100), sleepQuality: q });
  }
  if (has(t?.feel)) components.push({ kind: "feel", value: t.feel, baselineMean: null, baselineSD: null, score: clamp(t.feel) });
  const missing = ["hrv", "restingHR", "sleep"].filter(k => !components.some(c => c.kind === k)).map(k => message(`measure.inline.${k}`));

  if (components.length < 2) {
    if (!ready) return result("buildingBaseline", { baselineDays: usable });
    return result("notEnoughData", { components, noteTexts: [message("note.missing", { list: missing, separator: "list.comma" })] });
  }

  const totalWeight = components.reduce((a, c) => a + WEIGHT[c.kind], 0);
  const recovery = components.reduce((a, c) => a + c.score * WEIGHT[c.kind], 0) / totalWeight;

  let advice = recovery >= 67 ? "doMore" : recovery >= 34 ? "keepSteady" : "doLess";
  const noteTexts = [];
  const ratio = loadRatio(load);
  if (ratio !== null) {
    if (ratio > 1.5) advice = "doLess"; else if (ratio > 1.3) advice = easier(advice);
  } else {
    noteTexts.push(message("note.noHistory"));
  }
  if (!ready) {
    if (usable > 0) noteTexts.push(message("note.baseline", String(usable)));
  } else if (missing.length) noteTexts.push(message("note.absent", { list: missing, separator: "list.or" }));
  return result("recommendation", { advice, recovery, components, reasonTexts: reasons(components, load, sleepTarget), noteTexts });
}

// ---------- set types (SetType.swift) ----------

export const SET_TYPES = ["normal", "warmup", "drop", "failure"];   // a set without a type is normal
/** Warm-ups stay in the log but don't count towards progress, records or load. */
export const setCounts = type => type !== "warmup";
/** A session of nothing but warm-ups has no strength load; one with no sets still counts. */
export const sessionCounts = types => !types.length || types.some(setCounts);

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

// ---------- sleep stages and quality (SleepQuality.swift) ----------

/** Lower index wins where records overlap: a watch's stages beat a phone's plain "asleep", any asleep beats awake. */
export const SLEEP_STAGES = ["deep", "rem", "core", "unspecified", "awake"];
export const asleepHours = n => SLEEP_STAGES.slice(0, 4).reduce((a, k) => a + (n.hours[k] ?? 0), 0);
export const hasStages = n => (n.hours.deep ?? 0) + (n.hours.rem ?? 0) + (n.hours.core ?? 0) > 0;

/**
 * Nights per wake day: { day: { start, end, hours: { deep, rem, core, unspecified, awake } } }.
 * A day's hours include naps; start and end are the main sleep's, so an afternoon nap isn't a wake time.
 * `samples`: [{ stage, start, end }] in ms. Grouped like sleepHoursByWakeDay; awake time counts only inside a sleep.
 */
export function sleepNightsByWakeDay(samples, gapMs = 2 * 3600e3, nightGapMs = 4 * 3600e3) {
  const events = [];
  for (const x of samples) if (x.end > x.start) events.push([x.start, SLEEP_STAGES.indexOf(x.stage), 1], [x.end, SLEEP_STAGES.indexOf(x.stage), -1]);
  events.sort((a, b) => a[0] - b[0]);
  const active = SLEEP_STAGES.map(() => 0), segments = [];
  for (let i = 0; i < events.length;) {
    const t = events[i][0];
    while (i < events.length && events[i][0] === t) { active[events[i][1]] += events[i][2]; i++; }
    const win = active.findIndex(c => c > 0);
    if (i < events.length && win >= 0) segments.push({ stage: SLEEP_STAGES[win], start: t, end: events[i][0] });
  }
  const sleeps = [];
  for (const g of segments) {
    if (g.stage === "awake") continue;
    const last = sleeps[sleeps.length - 1], h = (g.end - g.start) / 3600e3;
    if (last && g.start - last.end <= gapMs) { last.end = g.end; last.hours[g.stage] = (last.hours[g.stage] ?? 0) + h; }
    else sleeps.push({ start: g.start, end: g.end, hours: { [g.stage]: h } });
  }
  for (const g of segments) {
    if (g.stage !== "awake") continue;
    const s = sleeps.find(s => g.start >= s.start && g.end <= s.end);
    if (s) s.hours.awake = (s.hours.awake ?? 0) + (g.end - g.start) / 3600e3;
  }
  const out = {};
  for (const s of sleeps) {
    const k = dayKey(new Date(s.end)), n = out[k];
    if (!n) { out[k] = s; continue; }
    if (s.start - n.end <= nightGapMs) n.end = s.end;                                   // a long time awake in the night
    else if (s.end - s.start > n.end - n.start) { n.start = s.start; n.end = s.end; }   // else the longer one is the night
    for (const [st, v] of Object.entries(s.hours)) n.hours[st] = (n.hours[st] ?? 0) + v;
  }
  return out;
}

/** The thresholds behind the sleep quality score (SleepQualityRules). Deep and REM: share of asleep time. */
export const SLEEP_RULES = { durationWeight: 0.4, deepWeight: 0.2, remWeight: 0.2, continuityWeight: 0.2,
  deepShare: [0.13, 0.23], remShare: [0.20, 0.25], goodEfficiency: 0.90, poorEfficiency: 0.70 };

const shareScore = (share, [low]) => (share >= low ? 100 : clamp(share / low * 100));

/** SleepQuality.assess: { score, word, parts: [{ name, weight, score, detail }], feeling, notes, usesStages }. */
export function sleepQuality(night, targetHours, r = SLEEP_RULES) {
  const asleep = asleepHours(night), staged = hasStages(night), parts = [], notes = [];
  const pct = x => `${fmt(x * 100, 0)}%`;
  parts.push({ name: "Duration", weight: r.durationWeight, score: clamp(asleep / targetHours * 100),
               detail: `${fmt(asleep, 1)} h of your ${fmt(targetHours, 1)} h target` });
  if (asleep < targetHours - 1) notes.push(`About ${fmt(targetHours - asleep, 1)} h short of your target.`);
  if (staged && asleep > 0) {
    const deep = (night.hours.deep ?? 0) / asleep, rem = (night.hours.rem ?? 0) / asleep;
    parts.push({ name: "Deep sleep", weight: r.deepWeight, score: shareScore(deep, r.deepShare),
                 detail: `${pct(deep)} of sleep, typical ${pct(r.deepShare[0])}–${pct(r.deepShare[1])}` });
    parts.push({ name: "REM sleep", weight: r.remWeight, score: shareScore(rem, r.remShare),
                 detail: `${pct(rem)} of sleep, typical ${pct(r.remShare[0])}–${pct(r.remShare[1])}` });
    if (deep < r.deepShare[0]) notes.push("Less deep sleep than typical, so your body may feel less recovered.");
    if (rem < r.remShare[0]) notes.push("Less REM sleep than typical, so focus and mood may feel a bit off.");
  }
  const awake = night.hours.awake ?? 0;
  if (staged || awake > 0) {
    const eff = asleep / Math.max(asleep + awake, Number.MIN_VALUE);
    parts.push({ name: "Unbroken sleep", weight: r.continuityWeight,
                 score: clamp((eff - r.poorEfficiency) / (r.goodEfficiency - r.poorEfficiency) * 100),
                 detail: `${fmt(awake * 60, 0)} min awake, ${pct(eff)} of the night asleep` });
    if (eff < r.goodEfficiency) notes.push(`Broken sleep: ${fmt(awake * 60, 0)} minutes awake.`);
  }
  const score = parts.reduce((a, p) => a + p.score * p.weight, 0) / parts.reduce((a, p) => a + p.weight, 0);
  const feeling = score >= 80 ? "You should feel well rested."
    : score >= 60 ? "Mostly rested. You may be a little slow to get going."
    : score >= 40 ? "You'll likely feel somewhat tired today."
    : "Expect to feel tired. Go easier and aim for an earlier night.";
  if (!staged) notes.push("No sleep stages were recorded, so this is based on how long you slept. An Apple Watch worn to bed records stages.");
  const word = score >= 80 ? "Good" : score >= 60 ? "Fair" : score >= 40 ? "Light" : "Poor";
  return { score, word, parts, feeling, notes, usesStages: staged };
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

// ---------- sleep timing, sleep debt, one-rep max (SleepMath.timing/debt, ProgressMath.estimatedOneRepMax) ----------

/** Minutes after noon by the clock, so bedtimes either side of midnight average sensibly (11 pm = 660, 1 am = 780). */
export const fromNoon = ms => { const d = new Date(ms), m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 6e4; return (m < 720 ? m + 1440 : m) - 720; };

/** Sleep consistency (SleepMath.timing): { bedtime, wake, bedtimeSD, wakeSD, nights, variation, word, sentence } from nights
 *  with start/end in ms. Missing nights are simply absent; null under 3 nights. */
export function sleepTiming(nights) {
  if (nights.length < 3) return null;
  const stats = xs => { const m = mean(xs); return [m, Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1))]; };
  const [bedtime, bedtimeSD] = stats(nights.map(n => fromNoon(n.start))), [wake, wakeSD] = stats(nights.map(n => fromNoon(n.end)));
  const variation = (bedtimeSD + wakeSD) / 2, word = variation <= 30 ? "Steady" : variation <= 60 ? "Fairly steady" : "Irregular";
  const sentence = `Over ${nights.length} nights, your bedtime varied by about ${Math.round(bedtimeSD)} min and your wake time by about ${Math.round(wakeSD)} min, so your sleep times are ${word.toLowerCase()}.`;
  return { bedtime, wake, bedtimeSD, wakeSD, nights: nights.length, variation, word, sentence };
}

/** Hours short of the target, added up. Nights above target don't pay debt back. */
export const sleepDebt = (hours, targetHours) => hours.reduce((a, h) => a + Math.max(0, targetHours - h), 0);

/** Epley, only for 1–12 reps with weight. */
export const estimatedOneRepMax = (weightKg, reps) => (weightKg > 0 && reps >= 1 && reps <= 12 ? (reps === 1 ? weightKg : weightKg * (1 + reps / 30)) : null);

// ============================================================ Food (FoodMath.swift)

export const KJ_PER_KCAL = 4.184;
/** Typical adult ranges; anything outside is almost certainly a typo or the wrong unit. */
export const WEIGHT_RANGE_KG = [25, 350], HEIGHT_RANGE_CM = [100, 250];
const inRange = (x, [lo, hi]) => typeof x === "number" && isFinite(x) && x >= lo && x <= hi;
/** "weight" or "height" for the first problem with a typed weight and height, or null when both are in range. */
export const checkProfile = (weightKg, heightCm) => (!inRange(weightKg, WEIGHT_RANGE_KG) ? "weight" : !inRange(heightCm, HEIGHT_RANGE_CM) ? "height" : null);
export const bmi = (weightKg, heightCm) => weightKg / (heightCm / 100) ** 2;
export const scaled = (per100, amount) => per100 * amount / 100;
/** Calories you can still eat today. Exercise counts only when you choose to add it. */
export const remaining = (targetKcal, eatenKcal, exerciseKcal, exerciseInBudget) => targetKcal + (exerciseInBudget ? exerciseKcal : 0) - eatenKcal;
/** Protein eaten against its target, and energy left, from a day's entries [{kcal, proteinG}]. A target of 0, null or undefined means not set.
 *  proteinShare is protein over target, 0..1, or null without a target. */
export function daySummary(entries, exerciseKcal, targetKcal, targetProteinG, exerciseInBudget) {
  const proteinG = entries.reduce((a, e) => a + (e.proteinG ?? 0), 0), target = targetProteinG > 0 ? targetProteinG : null;
  return { proteinG, proteinTargetG: target, proteinShare: target ? Math.min(1, proteinG / target) : null,
           kcalLeft: remaining(targetKcal, entries.reduce((a, e) => a + e.kcal, 0), exerciseKcal, exerciseInBudget) };
}
/** Smoothed weight after each weigh-in, oldest first; each moves the trend 10% of the way. shortcut: gaps not interpolated. */
export function weightTrend(weights) {
  const out = [];
  for (const w of weights) out.push(out.length ? out[out.length - 1] + 0.1 * (w - out[out.length - 1]) : w);
  return out;
}
const dayNum = k => { const [y, m, d] = k.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
/** Change in trend weight per week over the last 28 days, or null with fewer than two weigh-ins a week apart. weighIns: [{day, kg}] */
export function trendPerWeek(weighIns) {
  const sorted = [...weighIns].sort((a, b) => (a.day < b.day ? -1 : 1));
  if (!sorted.length) return null;
  const trend = weightTrend(sorted.map(w => w.kg)), last = dayNum(sorted[sorted.length - 1].day);
  const first = sorted.findIndex(w => last - dayNum(w.day) <= 28);
  const span = last - dayNum(sorted[first].day);
  return span >= 7 ? (trend[trend.length - 1] - trend[first]) / span * 7 : null;
}
/** Days in a row with something logged, counting back from today, or from yesterday while today is still empty. */
export function loggingStreak(loggedDays, today) {
  let k = loggedDays.has(today) ? today : shiftKey(today, -1), n = 0;
  while (loggedDays.has(k)) { n++; k = shiftKey(k, -1); }
  return n;
}
/** The add sheet's shortcut lists, as food keys; no food is in more than one. logged: every logged food's key, newest first.
 *  favourites: starred keys, oldest star first. Favourites come last logged first, then the ones never logged; recent is the newest
 *  others; frequent is the rest logged more than once, most often first (ties: newest first). */
export function quickFoods(logged, favourites, recentLimit = 10, frequentLimit = 5) {
  const counts = new Map(), starred = new Set(favourites);
  for (const k of logged) counts.set(k, (counts.get(k) ?? 0) + 1);
  const order = [...counts.keys()], others = order.filter(k => !starred.has(k));
  return { favourites: [...order.filter(k => starred.has(k)), ...[...starred].filter(k => !counts.has(k))],
           recent: others.slice(0, recentLimit),
           frequent: others.slice(recentLimit).filter(k => counts.get(k) > 1).sort((a, b) => counts.get(b) - counts.get(a)).slice(0, frequentLimit) };
}

/** The day "Copy from a date" starts on: the latest day before `day` that has the meal, else the latest later one up to
    today, or null when no other day has it. loggedDays: the days with something logged for that meal. */
export function copySource(loggedDays, day, today) {
  const others = [...loggedDays].filter(d => d !== day && d <= today).sort();
  return others.filter(d => d < day).at(-1) ?? others.at(-1) ?? null;
}

// ============================================================ Food CSV (FoodCSV.swift)

const CSV_MEALS = ["breakfast", "lunch", "dinner", "snacks"];
/** Up to 6 decimals, so a day's rows add up to the total the app shows, with a dot and no thousands separator. */
const csvNumber = x => (x == null ? "" : x.toFixed(6).replace(/\.?0+$/, ""));
/** A CSV cell, quoted when needed. */
export const csvField = s => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** The food log as a spreadsheet file, one row per entry: by day, then meal, then the order given (pass them in the order eaten).
 *  rows: [{ day, meal, food, amount, isMl, kcal, proteinG, carbsG, fatG }]. Missing numbers are left empty, never 0. */
export function foodCSV(rows) {
  const meal = r => { const i = CSV_MEALS.indexOf(r.meal); return i < 0 ? 3 : i; };
  const sorted = [...rows].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : meal(a) - meal(b)));
  return ["date,meal,food,grams,kcal,protein_g,carbs_g,fat_g,ml",
    ...sorted.map(r => [r.day, CSV_MEALS[meal(r)], csvField(r.food), r.isMl ? "" : csvNumber(r.amount), csvNumber(r.kcal),
      csvNumber(r.proteinG), csvNumber(r.carbsG), csvNumber(r.fatG), r.isMl ? csvNumber(r.amount) : ""].join(","))].join("\n") + "\n";
}

// ============================================================ Routines (RoutinePlan.swift)
// Today's run through a routine: its own order and skipped exercises, so changes mid-session never touch
// the saved routine. Kept in prefs for one day, not in the log or backups. Functions return new plans.

/** Starts from the routine's order, keeping only exercises in `available` (a Set of ids), once each. */
export function startPlan(routineID, day, exerciseIDs, available) {
  const seen = new Set();
  return { routineID, day, order: exerciseIDs.filter(id => available.has(id) && !seen.has(id) && seen.add(id)), skipped: [] };
}
export const planRemaining = p => p.order.filter(id => !p.skipped.includes(id));
export const planSkip = (p, id) => (p.order.includes(id) && !p.skipped.includes(id) ? { ...p, skipped: [...p.skipped, id] } : p);
export const planRestore = (p, id) => ({ ...p, skipped: p.skipped.filter(x => x !== id) });
/** Moves one exercise up (-1) or down (+1) among those still on the plan; null at either end. */
export function planMove(p, id, step) {
  const list = planRemaining(p), i = list.indexOf(id), j = i + step;
  if (i < 0 || j < 0 || j >= list.length) return null;
  const order = [...p.order], a = order.indexOf(id), b = order.indexOf(list[j]);
  [order[a], order[b]] = [order[b], order[a]];
  return { ...p, order };
}
/** The first exercise with no sets today after `current`, wrapping round; null when all are done. done: Set of ids. */
export function planNext(p, current, done) {
  const list = planRemaining(p), i = list.indexOf(current), start = i < 0 ? 0 : i + 1;
  return [...list.slice(start), ...list.slice(0, start)].find(id => !done.has(id) && id !== current) ?? null;
}

// ============================================================ Training calendar (TrainingCalendar.swift)
// Shade and word for the hardest workout of a day, so colour is never the only signal.

export const EFFORT_BANDS = {
  unrated: { short: "Done", label: "effort not entered", shade: 0.2 },
  easy: { short: "Easy", label: "easy", shade: 0.35 },
  moderate: { short: "Mod", label: "moderate", shade: 0.55 },
  hard: { short: "Hard", label: "hard", shade: 0.75 },
  max: { short: "Max", label: "maximum", shade: 1 },
};
/** Session effort 1–10: 1–3 easy, 4–6 moderate, 7–8 hard, 9–10 max. null is unrated. */
export const effortBand = e => (e == null ? "unrated" : e <= 3 ? "easy" : e <= 6 ? "moderate" : e <= 8 ? "hard" : "max");
/** Whole weeks covering month `month0` (0–11) of `year`, from `firstDay` (1 = Monday ... 7 = Sunday).
 *  entries: [{ day: "2026-12-03", effort: 1–10 | null }]. Returns [{ key, inMonth, workouts, effort, band }]. */
export function trainingMonth(year, month0, firstDay, entries) {
  const byDay = new Map();
  for (const e of entries) { if (!byDay.has(e.day)) byDay.set(e.day, []); byDay.get(e.day).push(e.effort); }
  const start = weekStart(new Date(year, month0, 1), firstDay), last = dayKey(new Date(year, month0 + 1, 0));
  const end = shiftKey(weekStart(keyToDate(last), firstDay), 6), prefix = `${year}-${pad(month0 + 1)}-`;
  const out = [];
  for (let k = start; k <= end; k = shiftKey(k, 1)) {
    const efforts = byDay.get(k) ?? [], rated = efforts.filter(e => e != null);
    const effort = rated.length ? Math.max(...rated) : null;
    out.push({ key: k, inMonth: k.startsWith(prefix), workouts: efforts.length, effort, band: efforts.length ? effortBand(effort) : null });
  }
  return out;
}
