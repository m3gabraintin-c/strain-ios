// Shared by every screen: storage, the model, formatting, the h() DOM helper, the sheet and common cards.
import * as E from "./engine.js";
import { HISTORY_DAYS } from "./health.js";
import { message, messageText } from "./messages.js";
import { refresh } from "./app.js";

const REF = 978307200;                       // Swift's reference date (2001-01-01) in Unix seconds
export const nowRef = () => Date.now() / 1000 - REF;
export const refToMs = r => (r + REF) * 1000;
export const msToRef = ms => ms / 1000 - REF;
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16))).toUpperCase();
const K = { data: "strain.web.data", meta: "strain.web.meta", health: "strain.web.health", prefs: "strain.web.prefs", food: "strain.web.food" };
export const WEEK = 7 * 864e5, NAG_AFTER = 5;
export const VERSION = 21;   // goes up with every release that changes docs/, together with CACHE in sw.js
export const REPO = "https://github.com/m3gabraintin-c/strain-ios#readme";
export const $ = id => document.getElementById(id);

// ============================================================ storage

function fresh() {
  const t = nowRef();
  const ex = (name, kind, perArm = false) => ({ id: uuid(), name, kind, perArm, isArchived: false, createdAt: t });
  return { format: "strain-backup", version: 1, exportedAt: t, sleepTargetHours: 8.5,
           exercises: [ex("Push-ups", "bodyweight"), ex("Pull-ups", "bodyweight"), ex("Bicep curls", "weighted", true)], sessions: [] };
}
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
export let db, meta, health, prefs, food;
function load() {
  db = read(K.data, null);
  if (!db || db.format !== "strain-backup") db = fresh();
  meta = read(K.meta, {});                       // { dismissedAt, unexported, lastExport }
  health = read(K.health, { imported: null, manual: {} });
  health.manual ??= {};
  prefs = read(K.prefs, { sickDay: "" });
  // Calorie tracker (Food tab): profile { startWeightKg, heightCm, setAt }, targets { kcal, proteinG, carbsG, fatG }, foods, entries, exercise, weighIns,
  // favourites (starred foods' keys: an entry's source, or its name when it has none).
  food = read(K.food, {});
  food.profile ??= null; food.targets ??= {}; food.energyUnit ??= "kcal"; food.exerciseInBudget ??= false;
  for (const k of ["foods", "entries", "exercise", "weighIns", "favourites"]) food[k] ??= [];
  db.checkIns ??= [];
  db.routines ??= [];                            // [{ id, name, exerciseIDs, createdAt }] (Routine in Models.swift)                            // [{ day, sleepQuality, energy, soreness }], ratings 1–5 (CheckIn.swift)
  prefs.restSeconds ??= 90;
  prefs.unit ??= /^en-(US|LR|MM)$/.test(navigator.language) ? "lb" : "kg";
  // People who already use Strain skip the welcome.
  prefs.welcomed ??= db.sessions.length > 0 || !!health.imported || Object.keys(health.manual).length > 0;
}
load();
/** Puts back a copy of the log taken earlier: a restore that failed half way. */
export function setData(d, hl, f) { db = d; health = hl; food = f; }
export function save() {
  try { for (const [k, v] of [[K.data, db], [K.meta, meta], [K.health, health], [K.prefs, prefs], [K.food, food]]) localStorage.setItem(k, JSON.stringify(v)); }
  catch { toast("Couldn't save in this browser (storage full or blocked). Save a backup now.", 6000); }
}
/** Saves, counts the change toward the backup reminder and redraws. */
export function changed(countsAsEntry = true) {
  if (countsAsEntry) meta.unexported = (meta.unexported || 0) + 1;
  save(); refresh();
}
navigator.storage?.persist?.();               // best effort: asks the browser not to evict our data
addEventListener("storage", e => { if (Object.values(K).includes(e.key)) { load(); refresh(); } });

// ============================================================ model

export const today = () => E.dayKey();
export const exById = id => db.exercises.find(e => e.id === id);
export const sessionDay = s => E.dayKey(new Date(refToMs(s.date)));
export const todaySession = () => db.sessions.find(s => sessionDay(s) === today());
export const setsOf = exId => db.sessions.flatMap(s => s.sets).filter(x => x.exerciseID === exId);
export const lastSetOf = exId => setsOf(exId).sort((a, b) => b.createdAt - a.createdAt)[0];
/** What the Log screen pre-fills from: the last set that wasn't a warm-up, or the last warm-up if that's all there is. */
export const prefillSetOf = exId => setsOf(exId).filter(x => E.setCounts(x.type)).sort((a, b) => b.createdAt - a.createdAt)[0] ?? lastSetOf(exId);
/** Every set that counts towards progress and records, so not warm-ups. */
export const records = exId => setsOf(exId).filter(x => E.setCounts(x.type)).map(x => ({ date: refToMs(x.createdAt), reps: x.reps, weightKg: x.weightKg }));
/** False when every set was a warm-up, so the session adds no strength load. */
export const countsTowardLoad = s => E.sessionCounts((s.sets ?? []).map(x => x.type));
export const sessionLoad = s => (countsTowardLoad(s) && s.durationMinutes != null && s.effort != null ? s.durationMinutes * s.effort : null);
export const sleepTarget = () => db.sleepTargetHours ?? 8.5;
export const isSick = () => prefs.sickDay === today();

/** Health values per day: the Apple Health import, overridden field by field by manual check-ins. */
export function healthDays() {
  const out = {};
  for (const [k, v] of Object.entries(health.imported?.days ?? {})) out[k] = { ...v };
  for (const [k, v] of Object.entries(health.manual ?? {}))
    for (const [f, x] of Object.entries(v)) if (x != null) (out[k] ??= {})[f] = x;
  // Stages count toward recovery only when the hours are Apple Health's own, not typed over.
  for (const [k, n] of Object.entries(health.imported?.sleepNights ?? {}))
    if (out[k]?.sleepHours != null && health.manual?.[k]?.sleepHours == null) out[k].sleepNight = n;
  return out;
}
export function strengthInput() {
  const loadByDay = {};
  let first = null;
  for (const s of db.sessions) {
    const d = sessionDay(s), l = sessionLoad(s);
    if (l != null) loadByDay[d] = (loadByDay[d] ?? 0) + l;
    if (s.sets.length && countsTowardLoad(s) && (first === null || d < first)) first = d;
  }
  return { loadByDay, firstLogDay: first };
}
export function allDays() {
  const days = healthDays();
  const { loadByDay } = strengthInput();
  for (const [d, l] of Object.entries(loadByDay)) (days[d] ??= {}).strengthLoad = l;
  for (const c of db.checkIns) (days[c.day] ??= {}).feel = E.feelScore(c.sleepQuality, c.energy, c.soreness);
  return days;
}
export const checkInFor = day => db.checkIns.find(c => c.day === day);
export const assessNow = () => E.assess({ today: today(), days: allDays(), firstLogDay: strengthInput().firstLogDay, sick: isSick(), sleepTarget: sleepTarget() });
export const hasAny = field => Object.values(healthDays()).some(d => d[field] != null);
export const workouts = () => health.imported?.workouts ?? [];

// ============================================================ formatting

export const num = (v, d) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
export const formatted = (v, d, unit) => (v == null || !isFinite(v) ? "—" : `${num(v, d)} ${unit}`);
const LB = 2.2046226218;                                   // WeightUnit in Units.swift; stored values stay in kg
export const unit = () => prefs.unit === "lb" ? "lb" : "kg";
export const toUnit = kg => unit() === "lb" ? kg * LB : kg;
export const fromUnit = v => unit() === "lb" ? v / LB : v;
/** What a weight field shows for `kg`. */
export const weightShown = kg => +toUnit(kg).toFixed(2);
/** kg from a weight field that started at `kg`. Left as it was, it keeps the exact weight: 60 kg shows as 132.28 lb, which converts back to slightly more. */
export const weightTyped = (value, kg) => value === weightShown(kg) ? kg : fromUnit(value);
export const unitStep = () => unit() === "lb" ? 2.5 : 0.5;
export const kgText = n => `${(Math.round(toUnit(n) * (unit() === "lb" ? 10 : 100)) / (unit() === "lb" ? 10 : 100)).toLocaleString()} ${unit()}`;
/** "42% more than usual" for a load ratio of 1.42 (loadChangeText in Shared.swift). */
export const changeText = r => { const p = (r - 1) * 100; return Math.abs(p) < 5 ? "about the same as usual" : `${Math.round(Math.abs(p))}% ${p > 0 ? "more" : "less"} than usual`; };
export const cap = t => t[0].toUpperCase() + t.slice(1);
export const dayText = k => E.keyToDate(k).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
export const longDate = ms => new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const shortDate = ms => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const timeText = ms => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Rounded before it is split, so 119.6 minutes is "2 hr 0 min", not "1 hr 60 min". */
export const durationText = min => { const all = Math.round(min), hr = Math.floor(all / 60), m = all % 60; return hr ? `${hr} hr ${m} min` : `${m} min`; };
export const SET_TYPE_NAME = { normal: "Normal", warmup: "Warm-up", drop: "Drop set", failure: "To failure" };
/** "Warm-up" and so on, or null for a normal set, which needs no mark in lists. */
export const typeBadge = set => (set.type && set.type !== "normal" ? SET_TYPE_NAME[set.type] ?? null : null);
export function weightText(set) {
  const ex = exById(set.exerciseID);
  if (ex?.kind === "bodyweight") return set.weightKg > 0 ? `bodyweight +${kgText(set.weightKg)}` : "bodyweight";
  return kgText(set.weightKg) + (ex?.perArm ? " per arm" : "");
}
/** Exercise.describe in ProgressScreen.swift */
export function describeRecord(ex, r) {
  return ex.kind === "bodyweight" ? `${r.reps} reps` + (r.weightKg > 0 ? ` +${kgText(r.weightKg)}` : "")
                                  : `${kgText(r.weightKg)}${ex.perArm ? " per arm" : ""} × ${r.reps}`;
}
export const firstWeekday = (() => {
  try { const l = new Intl.Locale(navigator.language); return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1; } catch { return 1; }
})();

// ============================================================ metrics (Metric enum in DetailViews.swift)

export const METRICS = {
  sleep: { field: "sleepHours", title: "Sleep", short: "Sleep", unit: "h", digits: 1, color: "sleep", polarity: 1, glyph: "☾", what: "sleep",
    about: "Asleep time only (core, deep, REM and unspecified asleep), not time in bed. Overlapping records from iPhone and Apple Watch are merged, and each night counts for the day you wake up. Nights you type in the check-in use your number. Sleep is 30% of recovery. When your Apple Health export has sleep stages for that night, the sleep quality score below counts (duration is 40% of it); otherwise hours ÷ your sleep target × 100." },
  restingHR: { field: "restingHR", title: "Resting heart rate", short: "Resting HR", unit: "bpm", digits: 0, color: "heart", polarity: -1, glyph: "♥", what: "resting heart rate",
    about: "Apple Watch's daily resting heart rate. Lower than your usual tends to mean better recovery. It is 30% of recovery: 50 at your 28-day average, ±25 per standard deviation, inverted." },
  hrv: { field: "hrvMs", title: "Heart rate variability", short: "HRV", unit: "ms", digits: 0, color: "hrv", polarity: 1, glyph: "∿", what: "heart rate variability",
    about: "How much the time between heartbeats varies (Apple Watch measures it as SDNN), averaged each day. Higher than your usual tends to mean better recovery. It is 40% of recovery once you have 14 days of watch data: 50 at your 28-day average, ±25 per standard deviation." },
  heartRate: { field: "heartRate", title: "Heart rate (daily average)", short: "Heart rate", unit: "bpm", digits: 0, color: "heart", polarity: 0, glyph: "♡", what: "heart rate",
    about: "Average of all heart rate readings that day. Shown for context only; it doesn't affect the recommendation." },
  energy: { field: "activeEnergyKcal", title: "Active energy", short: "Energy", unit: "kcal", digits: 0, color: "energy", polarity: 0, glyph: "🔥", what: "active energy", bars: true,
    about: "Active energy from iPhone and Apple Watch. The Health export lists both, so each day keeps its larger source instead of adding them. Today is a partial day. The 7-day average ÷ 28-day average is the activity load ratio." },
};
export const KIND_STYLE = { hrv: { color: "hrv", glyph: "∿", short: "HRV" }, restingHR: { color: "heart", glyph: "♥", short: "Resting HR" }, sleep: { color: "sleep", glyph: "☾", short: "Sleep" },
                     feel: { color: "recovery", glyph: "☺", short: "Feel" } };
const ADVICE_STYLE = { doMore: { tone: "good", glyph: "↑" }, keepSteady: { tone: "okay", glyph: "=" }, doLess: { tone: "low", glyph: "↓" }, rest: { tone: "rest", glyph: "☾" } };
export const mf = (m, v) => formatted(v, m.digits, m.unit);

// ============================================================ DOM helpers

export function h(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n[k] = v;
    else if (k === "class") n.className = v;
    else if (k === "style") n.style.cssText = v;
    else if (k === "value" || k === "checked" || k === "disabled" || k === "selected") n[k] = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return n;
}
const NS = "http://www.w3.org/2000/svg";
export function s(tag, attrs, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v);
  n.append(...kids.filter(Boolean));
  return n;
}
const cssColor = c => `var(--${c})`;
export function card(...kids) { return h("section", { class: "card" }, ...kids); }
export function tapCard(onclick, label, ...kids) { return h("button", { class: "card", type: "button", onclick, "aria-label": label }, ...kids); }
export function header(title, { color = "muted", glyph = "•", trailing, chevron } = {}) {
  return h("div", { class: "card-head" },
    h("span", { class: "chip-icon", style: `--c:${cssColor(color)}`, "aria-hidden": "true" }, glyph),
    h("h3", null, title), trailing && h("span", { class: "trailing" }, trailing), chevron && h("span", { class: "chev", "aria-hidden": "true" }, "›"));
}
export const caption = t => h("p", { class: "caption" }, t);
export const tile = (title, value, detail) => h("div", { class: "tile" }, h("small", null, title), h("b", null, value), detail && h("small", null, detail));
export function segmented(options, value, onpick, label) {
  return h("div", { class: "segmented", role: "group", "aria-label": label },
    options.map(([v, text]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: () => onpick(v) }, text)));
}
export function stepper(id, value, step, min, max, label) {
  const input = h("input", { id, type: "number", inputmode: step % 1 ? "decimal" : "numeric", min, max, step, value, "aria-label": label });
  const nudge = d => { input.value = String(Math.min(max, Math.max(min, Math.round(((+input.value || 0) + d) / step) * step))); input.dispatchEvent(new Event("change", { bubbles: true })); };
  return h("div", { class: "stepper" },
    h("button", { type: "button", "aria-label": `Decrease ${label}`, onclick: () => nudge(-step) }, "−"), input,
    h("button", { type: "button", "aria-label": `Increase ${label}`, onclick: () => nudge(step) }, "+"));
}
export function toast(text, ms = 2600, undo = null) {
  const t = $("toast");
  t.replaceChildren(...[h("span", null, text), undo && h("button", { type: "button", class: "link strong", onclick: () => { t.classList.remove("show"); undo(); } }, "Undo")].filter(Boolean));
  t.classList.add("show"); t.classList.toggle("has-undo", !!undo);
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove("show"), ms);
}
/** Says what was just done and offers Undo for 8 seconds (UndoCenter in Undo.swift). */
export function undoable(text, undo, undone = "Restored.") { toast(text, 8000, () => { undo(); changed(); toast(undone); }); }
/** "Show as table" under a chart, for screen readers and exact numbers. rows: [[label, value]] */
export function chartTable(rows, head = ["Day", "Value"]) {
  if (!rows.length) return null;
  return h("details", { class: "table" }, h("summary", null, "Show as table"),
    h("table", null, h("thead", null, h("tr", null, head.map(x => h("th", { scope: "col" }, x)))),
      h("tbody", null, rows.map(([a, b]) => h("tr", null, h("th", { scope: "row" }, a), h("td", null, b))))));
}

/** Progress ring; `progress` null draws an empty dashed ring. */
export function ring(progress, color, size, stroke, inner) {
  const r = 50 - stroke / 2, c = 2 * Math.PI * r;
  const svg = s("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" },
    s("circle", { cx: 50, cy: 50, r, fill: "none", stroke: cssColor(color), "stroke-opacity": progress == null ? 0.35 : 0.18, "stroke-width": stroke,
                  "stroke-dasharray": progress == null ? "3 5" : null }),
    progress != null && s("circle", { cx: 50, cy: 50, r, fill: "none", stroke: cssColor(color), "stroke-width": stroke, "stroke-linecap": "round",
                                      "stroke-dasharray": `${c * Math.min(1, Math.max(0, progress))} ${c}`, transform: "rotate(-90 50 50)" }));
  const side = `min(${(size / 17).toFixed(2)}rem, 82vw)`;   // grows with text size, never wider than the screen
  return h("div", { class: "ring", style: `width:${side};height:${side}` }, svg, h("div", { class: "inner" }, inner));
}

/**
 * Line or bar chart over `keys` (day or week keys). Tap or arrow keys select a point; the callout shows its value.
 * Options: values {key: number}, color, bars, band {mean, sd}, zones (load ratio), axes, height, format, label, title(key).
 */
export function chart(o) {
  const W = 340, H = o.height ?? 56, left = o.axes ? 34 : 2, right = 4, top = 8, bottom = o.axes ? 18 : 2;
  const pts = o.keys.map((k, i) => ({ k, i, v: o.values[k] })).filter(p => p.v != null && isFinite(p.v));
  const vs = pts.map(p => p.v);
  let lo, hi;
  if (o.zones) { lo = 0; hi = Math.max(2, Math.max(...vs) + 0.1); }
  else if (o.bars) { lo = 0; hi = Math.max(...vs, 0) * 1.1 || 1; }
  else {
    const ext = [...vs];
    if (o.band?.sd) ext.push(o.band.mean - o.band.sd, o.band.mean + o.band.sd);
    lo = Math.min(...ext); hi = Math.max(...ext);
    const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.05 || 1;
    lo -= pad; hi += pad;
  }
  const step = (W - left - right) / Math.max(o.keys.length, 1);
  const x = i => left + step * (i + 0.5);
  const y = v => top + (H - top - bottom) * (1 - (v - lo) / (hi - lo));
  const color = cssColor(o.color);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, tabindex: "0", role: "img", "aria-label": `${o.label}. Tap or use arrow keys for values.` });
  if (o.zones) for (const [a, b, c] of [[0, 1.3, "good"], [1.3, 1.5, "okay"], [1.5, hi, "low"]])
    svg.append(s("rect", { x: left, width: W - left - right, y: y(Math.min(b, hi)), height: Math.max(0, y(a) - y(Math.min(b, hi))), fill: cssColor(c), "fill-opacity": 0.12 }));
  if (o.band?.sd && !o.bars)
    svg.append(s("rect", { x: left, width: W - left - right, y: y(o.band.mean + o.band.sd), height: y(o.band.mean - o.band.sd) - y(o.band.mean + o.band.sd), fill: color, "fill-opacity": 0.14, rx: 4 }));
  if (o.bars) {
    const bw = Math.max(step * 0.62, 1.5);
    for (const p of pts) svg.append(s("rect", { x: x(p.i) - bw / 2, y: y(p.v), width: bw, height: Math.max(0.5, y(lo) - y(p.v)), rx: Math.min(3, bw / 2), fill: color,
                                                "fill-opacity": o.dimAllButLast && p.i < o.keys.length - 1 ? 0.55 : 1 }));
  } else if (pts.length) {
    svg.append(s("path", { d: pts.map((p, j) => `${j ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(""), fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    if (pts.length <= 31) for (const p of pts) svg.append(s("circle", { cx: x(p.i), cy: y(p.v), r: 2.4, fill: color }));
  }
  if (o.axes && pts.length) {
    const fmtAxis = v => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString();
    for (const v of o.zones ? [1, 1.5] : [Math.min(...vs), Math.max(...vs)])
      svg.append(s("text", { x: left - 4, y: y(v) + 3, "text-anchor": "end" }, document.createTextNode(fmtAxis(v))));
    const label = k => E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    svg.append(s("text", { x: x(0), y: H - 4, "text-anchor": "start" }, document.createTextNode(label(o.keys[0]))));
    svg.append(s("text", { x: x(o.keys.length - 1), y: H - 4, "text-anchor": "end" }, document.createTextNode(label(o.keys[o.keys.length - 1]))));
  }
  const sel = s("g", { visibility: "hidden" },
    s("line", { y1: top, y2: H - bottom, stroke: color, "stroke-width": 1.5, "stroke-dasharray": "3 3" }),
    s("circle", { r: 5, fill: color, stroke: "var(--card)", "stroke-width": 2 }));
  svg.append(sel);
  const hint = o.hint ?? "Tap a day for its value.";
  const callout = h("p", { class: "callout", "aria-live": "polite" }, o.axes ? hint : "");
  let current = -1;
  function pick(j) {
    current = j;
    if (j < 0) { sel.setAttribute("visibility", "hidden"); callout.textContent = o.axes ? hint : ""; return; }
    const p = pts[j];
    sel.setAttribute("visibility", "visible");
    sel.firstChild.setAttribute("x1", x(p.i)); sel.firstChild.setAttribute("x2", x(p.i));
    sel.lastChild.setAttribute("cx", x(p.i)); sel.lastChild.setAttribute("cy", y(p.v));
    callout.textContent = `${(o.title ?? dayText)(p.k)}: ${o.format(p.v)}`;
  }
  if (o.axes) {   // small charts sit inside tappable cards, where a tap opens the detail page instead
    svg.addEventListener("click", ev => {
      if (!pts.length) return;
      const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      let j = 0;
      pts.forEach((p, k) => { if (Math.abs(x(p.i) - px) < Math.abs(x(pts[j].i) - px)) j = k; });
      pick(j === current ? -1 : j);
    });
    svg.addEventListener("keydown", ev => {
      if (!pts.length) return;
      if (ev.key === "ArrowRight") { pick(Math.min(pts.length - 1, current + 1)); ev.preventDefault(); }
      if (ev.key === "ArrowLeft") { pick(current < 0 ? pts.length - 1 : Math.max(0, current - 1)); ev.preventDefault(); }
      if (ev.key === "Escape") pick(-1);
    });
  } else {
    svg.removeAttribute("tabindex");
    svg.setAttribute("aria-hidden", "true");
  }
  return h("div", { class: "chart" }, svg, o.axes && callout);
}

/** Load ratio on a 0–2 scale with green/yellow/red zones (LoadGauge). */
function gauge(ratio) {
  const pct = v => `${Math.min(100, v / 2 * 100)}%`;
  return h("div", { class: "gauge-wrap", "aria-hidden": "true" },
    h("div", { class: "gauge" }, h("i", { style: "width:65%;background:var(--good)" }), h("i", { style: "width:10%;background:var(--okay)" }), h("i", { style: "width:25%;background:var(--low)" })),
    h("div", { class: "gauge-marker", style: `left:${pct(ratio)}` }),
    h("div", { class: "gauge-labels" }, h("span", null, "0"), h("span", null, "1.3"), h("span", null, "2×")));
}

// ============================================================ sheet (a stack of detail pages in one <dialog>)

const sheet = { stack: [] };
export function openSheet(title, render) {
  sheet.stack.push({ title, render });
  drawSheet();
  if (!$("sheet").open) $("sheet").showModal();
  $("sheet").scrollTop = 0;
}
export function drawSheet() {
  const top = sheet.stack[sheet.stack.length - 1];
  if (!top) return;
  $("sheet-title").textContent = top.title;
  $("sheet-back").style.visibility = sheet.stack.length < 2 ? "hidden" : "visible";   // keeps its grid slot so the title stays centred
  const scroll = $("sheet").scrollTop;
  $("sheet-body").replaceChildren(h("div", { class: "stack" }, top.render()));
  $("sheet").scrollTop = scroll;
}
export function replaceSheet(render, title) { const top = sheet.stack[sheet.stack.length - 1]; if (top) { top.render = render; if (title) top.title = title; drawSheet(); } }
export function popSheet() {
  sheet.stack.pop();
  if (sheet.stack.length) drawSheet(); else $("sheet").close();
}
$("sheet-back").onclick = popSheet;
$("sheet-done").onclick = () => $("sheet").close();
$("sheet").addEventListener("close", () => { if (!$("sheet").open) sheet.stack = []; });   // fires async; a sheet may have reopened
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").close(); });   // tap on the backdrop

// ============================================================ shared cards

export function recommendationCard(a, onopen) {
  let r, title, glyph, color, detail = null;
  if (a.status === "recommendation") {
    const st = ADVICE_STYLE[a.advice];
    color = a.advice === "rest" ? "rest" : a.recovery != null ? E.band(a.recovery) : st.tone;
    r = a.recovery != null ? a.recovery / 100 : 1; title = E.ADVICE[a.advice]; glyph = st.glyph;
    if (a.recovery != null) detail = `Recovery ${Math.round(a.recovery)}`;
  } else if (a.status === "buildingBaseline") {
    color = "sleep"; r = a.baselineDays / 14; title = messageText(message("status.buildingBaseline")); glyph = "⧗"; detail = `${a.baselineDays}/14 days`;
  } else {
    color = "muted"; r = null; title = messageText(message("status.notEnoughData")); glyph = "?";
  }
  const label = a.status === "recommendation" ? `Recommendation: ${title}` + (detail ? `. ${detail} out of 100` : "") : title + (detail ? ` (${detail})` : "");
  const kids = [
    h("div", { style: "display:flex;justify-content:center", role: "img", "aria-label": label },
      ring(r, color, 210, 9, [h("span", { class: "glyph", style: `color:${cssColor(color)}` }, glyph), h("span", { class: "big" }, title), detail && caption(detail)])),
    a.status === "buildingBaseline" && caption(`To get advice today, do the check-in and add last night's sleep. With an Apple Watch, heart measures join after 14 days (${a.baselineDays} so far): import your Apple Health data to get there at once.`),
    a.status === "notEnoughData" && caption("Do today's check-in and add last night's sleep, and you'll get advice."),
    a.reasons.map(t => h("p", { class: "reason" }, h("span", { class: "mark", "aria-hidden": "true" }, "↳"), t)),
    a.notes.map(t => h("p", { class: "note" }, h("span", { "aria-hidden": "true" }, "ⓘ"), t)),
    onopen && h("span", { class: "see", "aria-hidden": "true" }, "See breakdown ›"),
  ];
  return onopen ? tapCard(onopen, `${label}. Shows details`, kids) : card(kids);
}

export function componentRings(components, onopen) {
  const word = sc => (sc >= 67 ? "Strong" : sc >= 34 ? "Fair" : "Low") + ` · ${Math.round(sc)}`;
  return tapCard(onopen, "Recovery parts. Shows details",
    header("Recovery", { color: "recovery", glyph: "⚡", chevron: true }),
    h("div", { class: "rings" }, E.KINDS.map(k => {
      const c = components.find(x => x.kind === k), st = KIND_STYLE[k];
      return h("div", null,
        ring(c ? c.score / 100 : null, st.color, 60, 10, h("span", { style: `color:${cssColor(st.color)};font-size:1.15rem` }, st.glyph)),
        h("b", { style: "font-size:.8rem" }, st.short), caption(c ? word(c.score) : "No data"));
    })));
}

export function loadCard(load, onopen) {
  const ratio = E.loadRatio(load);
  const source = load.strengthRatio == null ? "activity" : load.activityRatio == null ? "strength log" : load.strengthRatio > load.activityRatio ? "strength log" : "activity";
  const kids = [header("Training load", { color: "load", glyph: "🔥", trailing: "last 7 days vs 4 weeks", chevron: !!onopen })];
  if (ratio != null) {
    const st = E.loadState(ratio);
    kids.push(gauge(ratio), h("p", { style: `text-align:center;font-weight:700;color:${cssColor(st.tone)}` }, st.text),
              h("p", { class: "caption", style: "text-align:center" }, `Last 7 days: ${changeText(ratio)} · from ${source}`));
  } else {
    kids.push(h("p", { style: "font-weight:700" }, "No load data yet"), caption("Needs active energy data or 14 days of strength log history."));
  }
  return onopen ? tapCard(onopen, `Training load${ratio != null ? `: ${E.loadState(ratio).text}` : ""}. Shows details`, kids) : card(kids);
}

export function noDataHelp(what) {
  return h("div", null, h("b", { style: "font-size:.9rem" }, "No data found"),
    caption(`No ${what} in the last ${HISTORY_DAYS} days. Import your Apple Health export in Settings, or type it in the check-in on Today.`));
}

// ============================================================ food amounts and energy (Food, Settings and Today)

/** Used, and labelled as such, until you type your own targets. */
export const PLACEHOLDER = { kcal: 2000, proteinG: 120, carbsG: 220, fatG: 65 };
export const kj = () => food.energyUnit === "kJ";
export const energyUnitName = () => (kj() ? "kJ" : "kcal");
export const energyNum = kcal => Math.round(kj() ? kcal * E.KJ_PER_KCAL : kcal).toLocaleString();
export const energyText = kcal => `${energyNum(kcal)} ${energyUnitName()}`;
export const targetOf = k => food.targets[k] ?? PLACEHOLDER[k];
export const entriesOn = day => food.entries.filter(e => e.day === day);
export const sumOf = (list, k) => list.reduce((a, e) => a + (e[k] ?? 0), 0);
export const healthWorkoutsOn = day => workouts().filter(w => E.dayKey(new Date(w.start)) === day);
export const exerciseKcalOn = day => sumOf(food.exercise.filter(x => x.day === day), "kcal") + sumOf(healthWorkoutsOn(day), "energyKcal");
export const heightText = cm => {
  if (unit() === "kg") return `${Math.round(cm)} cm`;
  const inch = Math.round(cm / 2.54);
  return `${Math.floor(inch / 12)} ft ${inch % 12} in`;
};
/** "1 medium banana (127 g)", "2 × 1 slice (60 g)" or "150 g". */
export function portionText(e) {
  if (!e.per100) return null;
  const total = `${Math.round(e.qty * e.portionAmount).toLocaleString()} ${e.unit === "ml" ? "mL" : "g"}`;
  if (!e.portion) return total;
  return `${e.qty === 1 ? "" : `${+e.qty.toFixed(2)} × `}${e.portion} (${total})`;
}
export const numberOrNull = v => (String(v ?? "").trim() === "" ? null : Number(v));
