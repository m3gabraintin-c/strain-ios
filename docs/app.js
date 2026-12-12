// Strain web: the iPhone app's six screens in a browser. The maths is engine.js (a tested port of
// StrainCore); the log is stored in the app's own backup format so a web export restores in the app.
import * as E from "./engine.js";
import { importHealthExport, parseHealthCSV, checkHealthCSV, HISTORY_DAYS } from "./health.js";

const REF = 978307200;                       // Swift's reference date (2001-01-01) in Unix seconds
const nowRef = () => Date.now() / 1000 - REF;
const refToMs = r => (r + REF) * 1000;
const msToRef = ms => ms / 1000 - REF;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16))).toUpperCase();
const K = { data: "strain.web.data", meta: "strain.web.meta", health: "strain.web.health", prefs: "strain.web.prefs", food: "strain.web.food" };
const WEEK = 7 * 864e5, NAG_AFTER = 5;
const REPO = "https://github.com/m3gabraintin-c/strain-ios#readme";
const $ = id => document.getElementById(id);

// ============================================================ storage

function fresh() {
  const t = nowRef();
  const ex = (name, kind, perArm = false) => ({ id: uuid(), name, kind, perArm, isArchived: false, createdAt: t });
  return { format: "strain-backup", version: 1, exportedAt: t, sleepTargetHours: 8.5,
           exercises: [ex("Push-ups", "bodyweight"), ex("Pull-ups", "bodyweight"), ex("Bicep curls", "weighted", true)], sessions: [] };
}
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let db, meta, health, prefs, food;
function load() {
  db = read(K.data, null);
  if (!db || db.format !== "strain-backup") db = fresh();
  meta = read(K.meta, {});                       // { dismissedAt, unexported, lastExport }
  health = read(K.health, { imported: null, manual: {} });
  health.manual ??= {};
  prefs = read(K.prefs, { sickDay: "" });
  // Calorie tracker (Food tab): profile { startWeightKg, heightCm, setAt }, targets { kcal, proteinG, carbsG, fatG }, foods, entries, exercise, weighIns.
  food = read(K.food, {});
  food.profile ??= null; food.targets ??= {}; food.energyUnit ??= "kcal"; food.exerciseInBudget ??= false;
  for (const k of ["foods", "entries", "exercise", "weighIns"]) food[k] ??= [];
  db.checkIns ??= [];
  db.routines ??= [];                            // [{ id, name, exerciseIDs, createdAt }] (Routine in Models.swift)                            // [{ day, sleepQuality, energy, soreness }], ratings 1–5 (CheckIn.swift)
  prefs.restSeconds ??= 90;
  prefs.unit ??= /^en-(US|LR|MM)$/.test(navigator.language) ? "lb" : "kg";
  // People who already use Strain skip the welcome.
  prefs.welcomed ??= db.sessions.length > 0 || !!health.imported || Object.keys(health.manual).length > 0;
}
load();
function save() {
  try { for (const [k, v] of [[K.data, db], [K.meta, meta], [K.health, health], [K.prefs, prefs], [K.food, food]]) localStorage.setItem(k, JSON.stringify(v)); }
  catch { toast("Couldn't save in this browser (storage full or blocked). Save a backup now.", 6000); }
}
/** Saves, counts the change toward the backup reminder and redraws. */
function changed(countsAsEntry = true) {
  if (countsAsEntry) meta.unexported = (meta.unexported || 0) + 1;
  save(); refresh();
}
navigator.storage?.persist?.();               // best effort: asks the browser not to evict our data
addEventListener("storage", e => { if (Object.values(K).includes(e.key)) { load(); refresh(); } });

// ============================================================ model

const today = () => E.dayKey();
const exById = id => db.exercises.find(e => e.id === id);
const sessionDay = s => E.dayKey(new Date(refToMs(s.date)));
const todaySession = () => db.sessions.find(s => sessionDay(s) === today());
const setsOf = exId => db.sessions.flatMap(s => s.sets).filter(x => x.exerciseID === exId);
const lastSetOf = exId => setsOf(exId).sort((a, b) => b.createdAt - a.createdAt)[0];
const records = exId => db.sessions.flatMap(s => s.sets.filter(x => x.exerciseID === exId)
  .map(x => ({ date: refToMs(x.createdAt), reps: x.reps, weightKg: x.weightKg, session: s.id })));
const RECORD_LABEL = { weight: "heaviest weight", reps: "most reps", repsAtWeight: "most reps at this weight",
                       sessionVolume: "best session", oneRepMax: "estimated one-rep max" };
const recordLabels = kinds => new Intl.ListFormat(undefined, { type: "conjunction" }).format(kinds.map(k => RECORD_LABEL[k]));
/** Records a set beats against the exercise's earlier sets (Exercise.newRecords). */
const newRecordsOf = (ex, rec) => E.newRecords(rec, records(ex.id).filter(r => r.date < rec.date), ex.kind === "bodyweight");
const sessionLoad = s => (s.durationMinutes != null && s.effort != null ? s.durationMinutes * s.effort : null);
const sleepTarget = () => db.sleepTargetHours ?? 8.5;
const isSick = () => prefs.sickDay === today();

/** Health values per day: the Apple Health import, overridden field by field by manual check-ins. */
function healthDays() {
  const out = {};
  for (const [k, v] of Object.entries(health.imported?.days ?? {})) out[k] = { ...v };
  for (const [k, v] of Object.entries(health.manual ?? {}))
    for (const [f, x] of Object.entries(v)) if (x != null) (out[k] ??= {})[f] = x;
  // Stages count toward recovery only when the hours are Apple Health's own, not typed over.
  for (const [k, n] of Object.entries(health.imported?.sleepNights ?? {}))
    if (out[k]?.sleepHours != null && health.manual?.[k]?.sleepHours == null) out[k].sleepNight = n;
  return out;
}
function strengthInput() {
  const loadByDay = {};
  let first = null;
  for (const s of db.sessions) {
    const d = sessionDay(s), l = sessionLoad(s);
    if (l != null) loadByDay[d] = (loadByDay[d] ?? 0) + l;
    if (s.sets.length && (first === null || d < first)) first = d;
  }
  return { loadByDay, firstLogDay: first };
}
function allDays() {
  const days = healthDays();
  const { loadByDay } = strengthInput();
  for (const [d, l] of Object.entries(loadByDay)) (days[d] ??= {}).strengthLoad = l;
  for (const c of db.checkIns) (days[c.day] ??= {}).feel = E.feelScore(c.sleepQuality, c.energy, c.soreness);
  return days;
}
const checkInFor = day => db.checkIns.find(c => c.day === day);
const assessNow = () => E.assess({ today: today(), days: allDays(), firstLogDay: strengthInput().firstLogDay, sick: isSick(), sleepTarget: sleepTarget() });
const hasAny = field => Object.values(healthDays()).some(d => d[field] != null);
const workouts = () => health.imported?.workouts ?? [];

// ============================================================ formatting

const num = (v, d) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const formatted = (v, d, unit) => (v == null || !isFinite(v) ? "—" : `${num(v, d)} ${unit}`);
const LB = 2.2046226218;                                   // WeightUnit in Units.swift; stored values stay in kg
const unit = () => prefs.unit === "lb" ? "lb" : "kg";
const toUnit = kg => unit() === "lb" ? kg * LB : kg;
const fromUnit = v => unit() === "lb" ? v / LB : v;
const unitStep = () => unit() === "lb" ? 2.5 : 0.5;
const kgText = n => `${(Math.round(toUnit(n) * (unit() === "lb" ? 10 : 100)) / (unit() === "lb" ? 10 : 100)).toLocaleString()} ${unit()}`;
/** "42% more than usual" for a load ratio of 1.42 (loadChangeText in Shared.swift). */
const changeText = r => { const p = (r - 1) * 100; return Math.abs(p) < 5 ? "about the same as usual" : `${Math.round(Math.abs(p))}% ${p > 0 ? "more" : "less"} than usual`; };
const cap = t => t[0].toUpperCase() + t.slice(1);
const dayText = k => E.keyToDate(k).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const longDate = ms => new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDate = ms => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const timeText = ms => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const durationText = min => { const hr = Math.floor(min / 60), m = Math.round(min % 60); return hr ? `${hr} hr ${m} min` : `${m} min`; };
function weightText(set) {
  const ex = exById(set.exerciseID);
  if (ex?.kind === "bodyweight") return set.weightKg > 0 ? `bodyweight +${kgText(set.weightKg)}` : "bodyweight";
  return kgText(set.weightKg) + (ex?.perArm ? " per arm" : "");
}
/** Exercise.describe in ProgressScreen.swift */
function describeRecord(ex, r) {
  return ex.kind === "bodyweight" ? `${r.reps} reps` + (r.weightKg > 0 ? ` +${kgText(r.weightKg)}` : "")
                                  : `${kgText(r.weightKg)}${ex.perArm ? " per arm" : ""} × ${r.reps}`;
}
const firstWeekday = (() => {
  try { const l = new Intl.Locale(navigator.language); return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1; } catch { return 1; }
})();

// ============================================================ metrics (Metric enum in DetailViews.swift)

const METRICS = {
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
const KIND_STYLE = { hrv: { color: "hrv", glyph: "∿", short: "HRV" }, restingHR: { color: "heart", glyph: "♥", short: "Resting HR" }, sleep: { color: "sleep", glyph: "☾", short: "Sleep" },
                     feel: { color: "recovery", glyph: "☺", short: "Feel" } };
const ADVICE_STYLE = { doMore: { tone: "good", glyph: "↑" }, keepSteady: { tone: "okay", glyph: "=" }, doLess: { tone: "low", glyph: "↓" }, rest: { tone: "rest", glyph: "☾" } };
const mf = (m, v) => formatted(v, m.digits, m.unit);

// ============================================================ DOM helpers

function h(tag, props, ...kids) {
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
function s(tag, attrs, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v);
  n.append(...kids.filter(Boolean));
  return n;
}
const cssColor = c => `var(--${c})`;
function card(...kids) { return h("section", { class: "card" }, ...kids); }
function tapCard(onclick, label, ...kids) { return h("button", { class: "card", type: "button", onclick, "aria-label": label }, ...kids); }
function header(title, { color = "muted", glyph = "•", trailing, chevron } = {}) {
  return h("div", { class: "card-head" },
    h("span", { class: "chip-icon", style: `--c:${cssColor(color)}`, "aria-hidden": "true" }, glyph),
    h("h3", null, title), trailing && h("span", { class: "trailing" }, trailing), chevron && h("span", { class: "chev", "aria-hidden": "true" }, "›"));
}
const caption = t => h("p", { class: "caption" }, t);
const tile = (title, value, detail) => h("div", { class: "tile" }, h("small", null, title), h("b", null, value), detail && h("small", null, detail));
function segmented(options, value, onpick, label) {
  return h("div", { class: "segmented", role: "group", "aria-label": label },
    options.map(([v, text]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: () => onpick(v) }, text)));
}
function stepper(id, value, step, min, max, label) {
  const input = h("input", { id, type: "number", inputmode: step % 1 ? "decimal" : "numeric", min, max, step, value, "aria-label": label });
  const nudge = d => { input.value = String(Math.min(max, Math.max(min, Math.round(((+input.value || 0) + d) / step) * step))); input.dispatchEvent(new Event("change", { bubbles: true })); };
  return h("div", { class: "stepper" },
    h("button", { type: "button", "aria-label": `Decrease ${label}`, onclick: () => nudge(-step) }, "−"), input,
    h("button", { type: "button", "aria-label": `Increase ${label}`, onclick: () => nudge(step) }, "+"));
}
function toast(text, ms = 2600, undo = null) {
  const t = $("toast");
  t.replaceChildren(...[h("span", null, text), undo && h("button", { type: "button", class: "link strong", onclick: () => { t.classList.remove("show"); undo(); } }, "Undo")].filter(Boolean));
  t.classList.add("show"); t.classList.toggle("has-undo", !!undo);
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove("show"), ms);
}
/** Deletes at once and offers Undo for 8 seconds (UndoCenter in Undo.swift). */
function undoable(text, undo) { toast(text, 8000, () => { undo(); changed(); toast("Restored."); }); }
/** "Show as table" under a chart, for screen readers and exact numbers. rows: [[label, value]] */
function chartTable(rows, head = ["Day", "Value"]) {
  if (!rows.length) return null;
  return h("details", { class: "table" }, h("summary", null, "Show as table"),
    h("table", null, h("thead", null, h("tr", null, head.map(x => h("th", { scope: "col" }, x)))),
      h("tbody", null, rows.map(([a, b]) => h("tr", null, h("th", { scope: "row" }, a), h("td", null, b))))));
}

/** Progress ring; `progress` null draws an empty dashed ring. */
function ring(progress, color, size, stroke, inner) {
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
function chart(o) {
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
function openSheet(title, render) {
  sheet.stack.push({ title, render });
  drawSheet();
  if (!$("sheet").open) $("sheet").showModal();
  $("sheet").scrollTop = 0;
}
function drawSheet() {
  const top = sheet.stack[sheet.stack.length - 1];
  if (!top) return;
  $("sheet-title").textContent = top.title;
  $("sheet-back").style.visibility = sheet.stack.length < 2 ? "hidden" : "visible";   // keeps its grid slot so the title stays centred
  const scroll = $("sheet").scrollTop;
  $("sheet-body").replaceChildren(h("div", { class: "stack" }, top.render()));
  $("sheet").scrollTop = scroll;
}
function replaceSheet(render, title) { const top = sheet.stack[sheet.stack.length - 1]; if (top) { top.render = render; if (title) top.title = title; drawSheet(); } }
function popSheet() {
  sheet.stack.pop();
  if (sheet.stack.length) drawSheet(); else $("sheet").close();
}
$("sheet-back").onclick = popSheet;
$("sheet-done").onclick = () => $("sheet").close();
$("sheet").addEventListener("close", () => { if (!$("sheet").open) sheet.stack = []; });   // fires async; a sheet may have reopened
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").close(); });   // tap on the backdrop

// ============================================================ shared cards

function recommendationCard(a, onopen) {
  let r, title, glyph, color, detail = null;
  if (a.status === "recommendation") {
    const st = ADVICE_STYLE[a.advice];
    color = a.advice === "rest" ? "rest" : a.recovery != null ? E.band(a.recovery) : st.tone;
    r = a.recovery != null ? a.recovery / 100 : 1; title = E.ADVICE[a.advice]; glyph = st.glyph;
    if (a.recovery != null) detail = `Recovery ${Math.round(a.recovery)}`;
  } else if (a.status === "buildingBaseline") {
    color = "sleep"; r = a.baselineDays / 14; title = "Building your baseline"; glyph = "⧗"; detail = `${a.baselineDays}/14 days`;
  } else {
    color = "muted"; r = null; title = "Not enough data today"; glyph = "?";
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

function componentRings(components, onopen) {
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

function loadCard(load, onopen) {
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

function noDataHelp(what) {
  return h("div", null, h("b", { style: "font-size:.9rem" }, "No data found"),
    caption(`No ${what} in the last ${HISTORY_DAYS} days. Import your Apple Health export in Settings, or type it in the check-in on Today.`));
}

function metricCard(m, days) {
  const t = today(), value = days[t]?.[m.field];
  const base = E.baseline(Array.from({ length: 28 }, (_, i) => days[E.shiftKey(t, -(i + 1))]?.[m.field]).filter(v => v != null));
  const keys = E.lastDays(t, 14);
  const values = Object.fromEntries(keys.map(k => [k, days[k]?.[m.field]]));
  const kids = [header(m.short, { color: m.color, glyph: m.glyph, chevron: true })];
  if (!hasAny(m.field)) kids.push(noDataHelp(m.what));
  else {
    kids.push(chart({ keys, values, color: m.color, bars: m.bars, band: m.bars ? null : base, height: 60, format: v => mf(m, v), label: m.title }));
    if (value == null) kids.push(h("span", { class: "delta" }, "– No data today"));
    else if (m.bars) kids.push(h("span", { class: "delta" }, "◷ So far today"));
    else if (base) {
      const d = E.direction(base, value), good = d * m.polarity;
      kids.push(h("span", { class: "delta", style: `--tone:${good > 0 ? "var(--good)" : good < 0 ? "var(--low)" : "var(--muted)"}` },
        d > 0 ? "↑ Above usual" : d < 0 ? "↓ Below usual" : "= Usual"));
    }
    kids.push(caption([value != null && mf(m, value), base && `usual ${mf(m, base.mean)}`, m === METRICS.sleep && `target ${formatted(sleepTarget(), 1, "h")}`].filter(Boolean).join(" · ")));
  }
  return tapCard(() => openSheet(m.short, () => metricDetail(m, 28)), `${m.title}${value != null ? `: ${mf(m, value)}` : ""}. Shows details`, kids);
}

// ============================================================ Today

function nagBanner() {
  const n = meta.unexported || 0;
  const due = !meta.dismissedAt || n >= NAG_AFTER || Date.now() - meta.dismissedAt > WEEK;
  if (!due) return null;
  return h("section", { class: "banner", "aria-labelledby": "nag-title" },
    h("h2", { id: "nag-title" }, "Your data could be lost"),
    h("p", null, "It's saved only in this browser. " + (n ? `${n} change${n === 1 ? " isn't" : "s aren't"} in a backup yet.` : "")),
    h("div", { class: "row" },
      h("button", { class: "btn primary", type: "button", onclick: exportBackup }, "Save a backup"),
      h("a", { class: "btn", href: "#settings" }, "Keep it safer"),
      h("button", { class: "btn quiet", type: "button", onclick: () => { meta.dismissedAt = Date.now(); meta.unexported = Math.min(n, NAG_AFTER - 1); save(); refresh(); } }, "Later")));
}

function renderToday() {
  const a = assessNow(), days = allDays(), t = today();
  const hd = healthDays();
  const sick = h("input", { type: "checkbox", class: "switch", checked: isSick(), id: "sick",
    onchange: e => { prefs.sickDay = e.target.checked ? today() : ""; changed(false); } });
  return [
    nagBanner(),
    !Object.keys(hd).length && h("section", { class: "card" },
      h("h2", null, "Add your health numbers"),
      h("p", null, "Advice uses last night's sleep and a quick daily check-in, plus heart rate variability and resting heart rate if you wear an Apple Watch. A browser can't read Apple Health directly, so import the file the Health app exports, or do a check-in."),
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", onclick: () => openSheet("Import from Apple Health", importSheet) }, "Import from Apple Health"),
        h("button", { class: "btn", type: "button", onclick: () => openSheet("Check-in", () => checkinSheet(t)) }, "Do a check-in"))),
    recommendationCard(a, () => openSheet("Recovery", recoveryDetail)),
    checkInCard(t),
    card(h("label", { class: "check", for: "sick" }, h("span", null, "✚ I'm sick, sore or injured"), sick), caption("Turns back off tomorrow.")),
    componentRings(a.components, () => openSheet("Recovery", recoveryDetail)),
    loadCard(a.load, () => openSheet("Training load", () => loadDetail(28))),
    h("div", { class: "grid2" }, ["sleep", "restingHR", "hrv", "energy"].map(k => metricCard(METRICS[k], days))),
    tapCard(() => openSheet("How this works", howItWorks), "How this works", header("How this works", { glyph: "?", chevron: true })),
  ];
}

const WORDS = { sleepQuality: ["Terrible", "Poor", "OK", "Good", "Great"], energy: ["Very low", "Low", "Normal", "High", "Very high"],
                soreness: ["None", "Mild", "Moderate", "Sore", "Very sore"] };
function checkInCard(t) {
  const c = checkInFor(t), sleep = healthDays()[t]?.sleepHours;
  const text = c ? [`Sleep ${WORDS.sleepQuality[c.sleepQuality - 1].toLowerCase()}`, `energy ${WORDS.energy[c.energy - 1].toLowerCase()}`,
                    `soreness ${WORDS.soreness[c.soreness - 1].toLowerCase()}`, sleep != null && `slept ${num(sleep, 1)} h`].filter(Boolean).join(" · ")
                 : "Check in now: three quick questions. With last night's sleep, that's enough for today's advice, even without a watch.";
  return tapCard(() => openSheet("Check-in", () => checkinSheet(t)), `How do you feel? ${c ? text : "Not checked in today"}. Opens the check-in`,
    header("How do you feel?", { color: "recovery", glyph: "☺", chevron: true }), c ? caption(text) : h("p", null, text));
}

function recoveryDetail() {
  const a = assessNow();
  const rawLine = (k, c) => {
    if (k === "feel") return `Check-in score ${Math.round(c.score)} of 100`;
    const [d, u] = k === "sleep" ? [1, "h"] : k === "hrv" ? [0, "ms"] : [0, "bpm"];
    if (k === "sleep") return `Last night ${formatted(c.value, d, u)} · target ${formatted(sleepTarget(), 1, "h")}`;
    if (c.baselineMean == null) return `Today ${formatted(c.value, d, u)}`;
    return `Today ${formatted(c.value, d, u)} · usual ${formatted(c.baselineMean, d, u)}` + (c.baselineSD != null ? ` ± ${formatted(c.baselineSD, d, u)}` : "");
  };
  const band = (range, text, tone) => h("p", { class: "row", style: "gap:10px" },
    h("span", { style: `width:10px;height:10px;border-radius:50%;background:var(--${tone})`, "aria-hidden": "true" }), h("b", { style: "width:64px" }, range), text);
  return [
    recommendationCard(a),
    E.KINDS.map(k => {
      const c = a.components.find(x => x.kind === k), st = KIND_STYLE[k];
      return card(h("div", { class: "row", style: "gap:16px;flex-wrap:nowrap" },
        ring(c ? c.score / 100 : null, st.color, 70, 10, h("b", null, c ? String(Math.round(c.score)) : "—")),
        h("div", { class: "stack", style: "gap:4px" }, h("h3", null, E.KIND_NAME[k]), caption(k === "feel" ? "From your daily check-in" : `Weight ${E.WEIGHT[k] * 100}% of recovery`),
          c ? h("p", null, rawLine(k, c)) : h("p", { class: "hint" }, k === "feel" ? "No check-in today." : "No data today. The other parts count more."))));
    }),
    card(header("How the score turns into advice", { glyph: "ⓘ" }),
      band("67–100", "Strong: Do more", "good"), band("34–66", "Fair: Keep it steady", "okay"), band("0–33", "Low: Do less", "low"),
      caption("If your last 7 days were more than 30% above your usual training, the advice becomes one level easier; more than 50%, it is always Do less. Missing parts are left out and the others count more.")),
  ];
}

function loadChart(keys, height) {
  const days = allDays(), first = strengthInput().firstLogDay;
  const values = Object.fromEntries(keys.map(k => [k, E.loadRatio(E.loadResult(k, days, first))]).filter(([, v]) => v != null));
  if (!Object.keys(values).length) return caption("No load ratio yet. It needs active energy data or 14 days of strength log history.");
  return [chart({ keys, values, color: "load", zones: true, axes: true, height, label: "Training load", format: v => `${cap(changeText(v))} · ${E.loadState(v).text}` }),
          h("div", { class: "legend" }, [["Usual", "good"], ["30%+ above", "okay"], ["50%+ above", "low"]].map(([t, c]) => h("span", null, h("i", { style: `--c:var(--${c})` }), t))),
          chartTable(Object.entries(values).reverse().map(([k, v]) => [dayText(k), cap(changeText(v))]))];
}

function loadDetail(range) {
  const load = E.loadResult(today(), allDays(), strengthInput().firstLogDay);
  const ratioText = r => (r == null ? "Not available" : cap(changeText(r)));
  return [
    loadCard(load),
    card(header("Today's ratios", { color: "load", glyph: "÷" }),
      h("div", { class: "tiles" }, tile("Activity", ratioText(load.activityRatio), "last 7 days vs your usual"),
        tile("Strength training", ratioText(load.strengthRatio), "minutes × effort, last 7 days vs usual")),
      caption(load.strengthRatio == null ? "Strength training counts once you have 14 days of log history and sessions with duration and effort." : "The higher of the two is your training load.")),
    segmented([[7, "7 days"], [28, "28 days"], [90, "90 days"]], range, v => replaceSheet(() => loadDetail(v)), "Range"),
    card(header("Training load history", { color: "load", glyph: "◔" }), loadChart(E.lastDays(today(), range), 220)),
    card(header("What the zones mean", { glyph: "ⓘ" }),
      h("p", null, "Green: your last 7 days are up to 30% above your usual training. Yellow, 30–50% above: the advice becomes one level easier. Red, more than 50% above: always Do less. Uses complete days ending yesterday.")),
  ];
}

function metricDetail(m, range) {
  const days = allDays(), keys = E.lastDays(today(), range);
  const values = Object.fromEntries(keys.map(k => [k, days[k]?.[m.field]]).filter(([, v]) => v != null));
  const entries = Object.entries(values), base = E.baseline(entries.map(([, v]) => v));
  const kids = [
    segmented([[7, "7 days"], [28, "28 days"], [90, "90 days"]], range, v => replaceSheet(() => metricDetail(m, v)), "Range"),
    m === METRICS.sleep && sleepNightCard(() => replaceSheet(() => metricDetail(m, range))),
    m === METRICS.sleep && sleepPatternCard(),
    card(header(m.title, { color: m.color, glyph: m.glyph }),
      entries.length ? chart({ keys, values, color: m.color, bars: m.bars, band: m.bars ? null : base, axes: true, height: 220, format: v => mf(m, v), label: m.title,
                               hint: "Tap a day to see its value. Tap it again to clear." + (m.bars ? "" : " Shaded band: your usual range.") })
                     : noDataHelp(m.what),
      chartTable(entries.slice().reverse().map(([k, v]) => [dayText(k), mf(m, v)]))),
  ];
  if (base && entries.length) {
    const latest = entries[entries.length - 1];
    const low = entries.reduce((a, b) => (b[1] < a[1] ? b : a)), high = entries.reduce((a, b) => (b[1] > a[1] ? b : a));
    kids.push(card(header(`Last ${range} days`, { color: m.color, glyph: "≡" }), h("div", { class: "tiles" },
      tile("Latest", mf(m, latest[1]), dayText(latest[0])), tile("Average", mf(m, base.mean)),
      tile("Lowest", mf(m, low[1]), dayText(low[0])), tile("Highest", mf(m, high[1]), dayText(high[0])),
      base.sd > 0 && !m.bars && tile("Usual range", `${mf(m, base.mean - base.sd)} – ${mf(m, base.mean + base.sd)}`, "where most of your days fall"),
      tile("Days with data", `${entries.length} of ${range}`),
      m === METRICS.sleep && tile("Sleep target", mf(m, sleepTarget()), `${plural(entries.filter(([, v]) => v >= sleepTarget()).length, "night")} reached it`))));
  }
  kids.push(card(header("About this metric", { glyph: "ⓘ" }), h("p", null, m.about)));
  return kids;
}

function howItWorks() {
  const sec = (title, ...paras) => card(h("h3", null, title), paras.map(p => h("p", null, p)));
  return [
    card(h("p", null, h("b", null, "These are adjustable training heuristics, not medical advice. They can't diagnose anything. If you feel unwell, rest and talk to a health professional."))),
    sec("Baseline", "Heart rate variability and resting heart rate are compared with your own usual: the previous 28 days, not counting today. They count once at least 14 of those days have at least two of heart rate variability, resting heart rate and sleep.",
      "Sleep and the daily check-in don't need a baseline, so with both you get advice from day one, with or without a watch."),
    sec("Recovery (0–100)", "Heart rate variability, 40%: 50 at your usual, +25 for each standard deviation above it, −25 for each below.",
      "Resting heart rate, 30%: the same scale, inverted. Lower than usual scores higher.",
      "Sleep, 30%: on nights with sleep stages in your export, the sleep quality score (duration is 40% of it, plus deep sleep, REM and time awake); otherwise last night's asleep hours ÷ your sleep target × 100. Only asleep stages count, not time in bed or awake. Sleep counts for the day you wake up.",
      "How you feel, 30%: your check-in answers (sleep quality, energy, soreness, each 1–5) as 0–100. Soreness counts against you.",
      "Each part is limited to 0–100. If one is missing, the others count more. With fewer than two, there's no score. If your baseline doesn't vary at all, that part scores 50."),
    sec("Load", "Uses complete days ending yesterday.", "Activity ratio = 7-day average active energy ÷ 28-day average.",
      "Strength ratio = 7-day average of (session minutes × effort) ÷ 28-day average. Rest days count as 0. Ignored until you have 14 days of log history, or if the 28-day average is 0.",
      "Load ratio = the higher of the two. If neither exists, the recommendation uses recovery alone and says so."),
    sec("Result", "Recovery 67 or more: Do more. Recovery 34 up to 67: Keep it steady. Recovery below 34: Do less.",
      "Last 7 days more than 30% above your usual training (load ratio above 1.3): one level easier. More than 50% above: always Do less.", "“I'm sick, sore or injured” overrides everything: Rest today."),
    sec("Where the numbers come from", "The iPhone app reads Apple Health directly. A browser can't, so the web version uses the file the Health app exports, plus anything you type in the check-in. Typed numbers replace imported ones for that day."),
    sec("Privacy", "Strain has no servers, accounts or tracking. The web version reads your files inside this browser and keeps everything on this device unless you save a backup."),
  ];
}

/** The daily check-in: three questions, last night's sleep, and optional numbers from the Health app (CheckInView in CheckIn.swift). */
function checkinSheet(day) {
  const imported = health.imported?.days?.[day] ?? {}, manual = health.manual[day] ?? {}, existing = checkInFor(day);
  const answers = { sleepQuality: existing?.sleepQuality ?? 3, energy: existing?.energy ?? 3, soreness: existing?.soreness ?? 1 };
  const question = (key, title) => h("fieldset", { class: "card choices" }, h("legend", null, title),
    WORDS[key].map((w, i) => h("label", null, h("input", { type: "radio", name: key, value: i + 1, checked: answers[key] === i + 1,
                                                          onchange: () => { answers[key] = i + 1; } }), w)));
  const fields = [["sleepHours", "Sleep last night (hours asleep)", 0.1, 0, 24], ["restingHR", "Resting heart rate (bpm)", 1, 20, 220],
                  ["hrvMs", "Heart rate variability (ms)", 1, 1, 400], ["activeEnergyKcal", "Active energy (kcal)", 1, 0, 10000], ["heartRate", "Average heart rate (bpm)", 1, 20, 220]];
  const inputs = {};
  const field = ([f, label, step, min, max]) => {
    inputs[f] = h("input", { type: "number", inputmode: "decimal", step, min, max, value: manual[f] ?? "",
                             placeholder: imported[f] != null ? `${num(imported[f], step < 1 ? 1 : 0)} (imported)` : f === "sleepHours" ? "e.g. 7.5" : "" });
    return h("label", { class: "field" }, label, inputs[f]);
  };
  return [
    card(h("label", { class: "field" }, "Day", h("input", { type: "date", value: day, max: today(), onchange: e => e.target.value && replaceSheet(() => checkinSheet(e.target.value)) }))),
    question("sleepQuality", "How did you sleep?"), question("energy", "How is your energy?"), question("soreness", "How sore are you?"),
    card(field(fields[0]), caption(imported.sleepHours != null ? "Leave blank to use the imported sleep." : "Sleep and this check-in are enough for advice.")),
    h("details", { class: "card", open: fields.slice(1).some(([f]) => manual[f] != null) },
      h("summary", null, "Numbers from the Health app (optional)"),
      caption("With an Apple Watch, find these in the Health app under Browse: Heart (Resting Heart Rate, Heart Rate Variability) and Activity. Heart measures count once 14 past days have them, so you can fill in earlier days too."),
      fields.slice(1).map(field)),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const entry = {};
      for (const [f, label, , min, max] of fields) {
        const raw = inputs[f].value.trim().replace(",", ".");
        if (raw === "") continue;
        const v = Number(raw);
        if (!isFinite(v) || v < min || v > max) { toast(`${label.split(" (")[0]} must be between ${min} and ${max}.`); inputs[f].focus(); return; }
        entry[f] = v;
      }
      if (Object.keys(entry).length) health.manual[day] = entry; else delete health.manual[day];
      db.checkIns = db.checkIns.filter(c => c.day !== day).concat({ day, ...answers });
      changed(); popSheet(); toast("Saved.");
    } }, "Save"),
    existing && h("button", { class: "btn destructive wide", type: "button", onclick: () => {
      const before = { c: existing, m: health.manual[day] };
      db.checkIns = db.checkIns.filter(c => c !== existing); delete health.manual[day];
      changed(); popSheet();
      undoable("Check-in deleted.", () => { db.checkIns.push(before.c); if (before.m) health.manual[day] = before.m; });
    } }, "Delete this check-in"),
  ];
}

/** First run (WelcomeView.swift): watch or not, units, sleep target, exercises. */
function welcomeSheet() {
  const choice = (name, options, value, onpick) => h("div", { class: "segmented", role: "radiogroup" }, options.map(([v, t]) =>
    h("button", { type: "button", role: "radio", "aria-checked": String(v === value), "aria-pressed": String(v === value), onclick: () => { onpick(v); replaceSheet(welcomeSheet); } }, t)));
  const target = sleepTarget();
  return [
    card(h("p", null, "Strain suggests whether to do more, the same or less training today, from your sleep, how you feel and your training log."),
      caption("Everything stays on this device. Training heuristics, not medical advice.")),
    card(h("h3", null, "Do you wear an Apple Watch?"),
      choice("watch", [[true, "Yes"], [false, "No"]], prefs.hasWatch ?? true, v => { prefs.hasWatch = v; save(); }),
      caption(prefs.hasWatch === false ? "No problem. A 30-second daily check-in plus last night's sleep is enough for advice."
                                       : "Import your Apple Health export for heart rate variability and resting heart rate. Until 14 days are in, sleep and the check-in give advice.")),
    card(h("h3", null, "Weights in"), choice("unit", [["kg", "Kilograms (kg)"], ["lb", "Pounds (lb)"]], unit(), v => { prefs.unit = v; save(); })),
    card(h("div", { class: "row", style: "justify-content:space-between" }, h("h3", null, "Sleep target"),
      h("div", { class: "stepper", role: "group", "aria-label": `Sleep target ${num(target, 2)} hours` },
        h("button", { type: "button", "aria-label": "Decrease sleep target", disabled: target <= 5, onclick: () => { db.sleepTargetHours = target - 0.25; save(); replaceSheet(welcomeSheet); } }, "−"),
        h("b", { style: "min-width:4.5rem;text-align:center" }, formatted(target, 2, "h")),
        h("button", { type: "button", "aria-label": "Increase sleep target", disabled: target >= 12, onclick: () => { db.sleepTargetHours = target + 0.25; save(); replaceSheet(welcomeSheet); } }, "+")))),
    card(h("h3", null, "Exercises you do"), db.exercises.map(e => {
      const id = `w-${e.id}`;
      return h("label", { class: "check", for: id }, e.name, h("input", { type: "checkbox", class: "switch", id, checked: !e.isArchived,
        onchange: ev => { e.isArchived = !ev.target.checked; save(); } }));
    }), caption("Add your own in Settings → Manage exercises.")),
    h("button", { class: "btn primary wide", type: "button", onclick: () => { prefs.welcomed = true; changed(false); $("sheet").close(); } }, "Start"),
  ];
}

// ============================================================ Log

let selected = null, logReps = null, logWeight = null;
let restUntil = 0, bestNotice = null;
const routineById = id => db.routines.find(r => r.id === id);
const restText = sec => sec % 60 ? (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${sec % 60} s`) : `${sec / 60} min`;

/** Counts down on screen only: no notifications, so it works while the page is open. */
function restTick() {
  const left = Math.ceil((restUntil - Date.now()) / 1000), el = $("rest-left");
  if (left > 0) { if (el) el.textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; return; }
  clearInterval(restTick.timer); restTick.timer = null;
  if (restUntil) { restUntil = 0; navigator.vibrate?.([200, 100, 200]); toast("Rest over"); if (shownTab === "log") refresh(); }
}
function startRest(ms) {
  restUntil = ms;
  clearInterval(restTick.timer); restTick.timer = setInterval(restTick, 250);
}
function restBar() {
  if (restUntil <= Date.now()) return null;
  return h("div", { class: "row rest-bar", role: "timer", "aria-label": "Rest timer" },
    h("b", { id: "rest-left", class: "grow", style: "font-variant-numeric:tabular-nums" }, ""),
    h("button", { class: "btn", type: "button", onclick: () => { startRest(restUntil + 15e3); restTick(); } }, "+15 s"),
    h("button", { class: "btn", type: "button", onclick: () => { restUntil = 0; clearInterval(restTick.timer); refresh(); } }, "Skip"));
}

function renderLog() {
  const routine = routineById(prefs.activeRoutine);
  const all = db.exercises.filter(e => !e.isArchived);
  const active = routine ? routine.exerciseIDs.map(exById).filter(e => e && !e.isArchived) : all;
  if (!exById(selected) || exById(selected).isArchived) { selected = active[0]?.id ?? null; logReps = logWeight = null; }
  const ex = exById(selected), last = ex && lastSetOf(ex.id);
  if (logReps == null) { logReps = last?.reps ?? 10; logWeight = last?.weightKg ?? 0; }   // logWeight is kg
  const session = todaySession();
  const add = (reps, weightKg, note) => {
    let s = todaySession();
    if (!s) { s = { id: uuid(), date: nowRef(), durationMinutes: null, effort: null, sets: [] }; db.sessions.push(s); }
    // Only beating an existing record counts; the very first set isn't one.
    const rec = { date: refToMs(nowRef()), reps, weightKg, session: s.id }, beaten = newRecordsOf(ex, rec);
    s.sets.push({ id: uuid(), exerciseID: ex.id, reps, weightKg, note, createdAt: nowRef() });
    if (prefs.restSeconds > 0) startRest(Date.now() + prefs.restSeconds * 1000);
    if (beaten.length) { bestNotice = `🏆 New record, ${recordLabels(beaten)}: ${describeRecord(ex, rec)}`; setTimeout(() => { bestNotice = null; if (shownTab === "log") refresh(); }, 5000); }
    changed(); toast(`Added: ${ex.name}, ${reps} reps.`);
    restTick();
  };
  const doneToday = new Set((session?.sets ?? []).map(x => x.exerciseID));
  const countToday = id => (session?.sets ?? []).filter(x => x.exerciseID === id).length;
  const next = routine && active.find(e => !doneToday.has(e.id) && e.id !== selected);
  return [
    card(
      h("div", { class: "row", style: "justify-content:space-between" }, h("h3", null, "Exercise"),
        h("label", { class: "row", style: "gap:6px" }, h("small", null, "Routine"),
          h("select", { "aria-label": "Routine", onchange: e => {
            if (e.target.value === "edit") { e.target.value = prefs.activeRoutine ?? ""; openSheet("Routines", routinesSheet); return; }
            prefs.activeRoutine = e.target.value || null; selected = null; logReps = logWeight = null; save(); refresh(); } },
            h("option", { value: "", selected: !routine }, "All exercises"),
            db.routines.map(r => h("option", { value: r.id, selected: r === routine }, r.name)),
            h("option", { value: "edit" }, "Edit routines…")))),
      active.length ? h("div", { class: "chips", role: "radiogroup", "aria-label": "Exercise" }, active.map(e =>
        h("button", { type: "button", class: "chip", role: "radio", "aria-checked": String(e.id === selected),
                      onclick: () => { selected = e.id; logReps = logWeight = null; refresh(); } },
          (routine && doneToday.has(e.id) ? "✓ " : "") + e.name + (routine && countToday(e.id) ? ` · ${countToday(e.id)}` : ""))))
        : caption(routine ? "This routine has no active exercises. Edit it in Settings → Routines." : "No active exercises. Add one in Settings → Manage exercises."),
      routine && active.length > 0 && h("div", { class: "row", style: "justify-content:space-between" },
        caption(`${active.filter(e => doneToday.has(e.id)).length} of ${active.length} exercises done today`),
        next && h("button", { class: "link strong", type: "button", onclick: () => { selected = next.id; logReps = logWeight = null; refresh(); } }, `Next: ${next.name}`)),
      ex && [
        h("label", { class: "field" }, "Reps", stepper("reps", logReps, 1, 0, 1000, "reps")),
        h("label", { class: "field" }, `${ex.kind === "bodyweight" ? "Added weight" : ex.perArm ? "Weight per arm" : "Weight"} (${unit()})`,
          stepper("weight", +toUnit(logWeight).toFixed(2), unitStep(), 0, Math.round(toUnit(1000)), `weight in ${unit() === "lb" ? "pounds" : "kilograms"}`)),
        h("label", { class: "field" }, "Note", h("input", { id: "note", type: "text", maxlength: 200, placeholder: "optional" })),
        h("label", { class: "field" }, "Rest timer", h("select", { onchange: e => { prefs.restSeconds = +e.target.value; save(); } },
          [0, 30, 60, 90, 120, 180].map(v => h("option", { value: v, selected: v === prefs.restSeconds }, v ? restText(v) : "Off")))),
        last && caption(`Pre-filled from your last ${ex.name}: ${last.reps} reps, ${weightText(last)}, ${shortDate(refToMs(last.createdAt))}.`),
        h("div", { class: "row" },
          last && h("button", { class: "btn", type: "button", style: "flex:1", onclick: () => add(last.reps, last.weightKg, last.note) },
            "↺ Repeat " + describeRecord(ex, { reps: last.reps, weightKg: last.weightKg })),
          h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
            const reps = Math.round(+$("reps").value), weightKg = fromUnit(+$("weight").value);
            if (!(reps >= 0 && reps <= 1000) || !(weightKg >= 0 && weightKg <= 1000)) { toast(`Reps must be 0–1000 and weight 0–${Math.round(toUnit(1000))} ${unit()}.`); return; }
            logReps = reps; logWeight = weightKg;
            add(reps, weightKg, $("note").value.trim());
          } }, "+ Add set")),
        bestNotice && h("p", { class: "best-notice", role: "status" }, bestNotice),
        restBar(),
      ]),
    card(h("h3", null, "Today's session"), session ? sessionDetails(session) : caption("No sets logged today yet.")),
    tapCard(() => openSheet("Past sessions", pastSessions), "Past sessions", header("Past sessions", { glyph: "🗓", chevron: true })),
  ];
}
// Keep typed values when the page redraws.
document.addEventListener("change", e => { if (e.target.id === "reps") logReps = +e.target.value; if (e.target.id === "weight") logWeight = fromUnit(+e.target.value); });

/** Duration, effort and the sets of one session (SessionDetails in LogView.swift). */
function sessionDetails(session) {
  const id = session.id;
  return [
    h("div", { class: "grid2" },
      h("label", { class: "field" }, "Duration (min)", h("input", { type: "number", inputmode: "decimal", min: 0, max: 600, value: session.durationMinutes ?? "",
        onchange: e => { const v = e.target.value === "" ? null : +e.target.value; if (v != null && !(v >= 0 && v <= 600)) { toast("Duration must be 0–600 minutes."); return; } session.durationMinutes = v; changed(); } })),
      h("label", { class: "field" }, "Effort (1–10)", h("select", { onchange: e => { session.effort = e.target.value === "" ? null : +e.target.value; changed(); } },
        h("option", { value: "" }, "Not set"), Array.from({ length: 10 }, (_, i) => h("option", { value: String(i + 1), selected: session.effort === i + 1 }, String(i + 1)))))),
    sessionLoad(session) == null ? caption("Enter duration and effort so this session counts toward strength load.")
                                 : caption(`Strength load ${num(sessionLoad(session), 0)} (minutes × effort).`),
    h("div", { class: "list" }, [...session.sets].sort((a, b) => a.createdAt - b.createdAt).map(set => {
      const ex = exById(set.exerciseID);
      const beaten = ex ? newRecordsOf(ex, { date: refToMs(set.createdAt), reps: set.reps, weightKg: set.weightKg, session: id }) : [];
      return h("button", { class: "item", type: "button", onclick: () => openSheet(ex?.name ?? "Set", () => setEditor(id, set.id)),
                    "aria-label": `${ex?.name ?? "Unknown"}, ${set.reps} reps, ${weightText(set)}${set.note ? `, ${set.note}` : ""}${beaten.length ? `. Personal record: ${recordLabels(beaten)}` : ""}. Edit` },
        h("span", { class: "grow" }, h("span", null, `${ex?.name ?? "Unknown"} · ${set.reps} reps`, beaten.length > 0 && h("span", { class: "pr-badge", "aria-hidden": "true" }, "PR")),
          h("small", null, [weightText(set), set.note].filter(Boolean).join(" · "))), h("span", { class: "chev", "aria-hidden": "true" }, "›"));
    })),
  ];
}
function deleteSet(session, set) {
  const at = session.sets.indexOf(set);
  session.sets = session.sets.filter(x => x !== set);
  changed();
  undoable(`Deleted ${exById(set.exerciseID)?.name ?? "set"}, ${set.reps} reps.`, () => {
    if (db.sessions.includes(session) && !session.sets.some(x => x.id === set.id)) session.sets.splice(at, 0, set);
  });
}

function setEditor(sessionId, setId) {
  const session = db.sessions.find(s => s.id === sessionId), set = session?.sets.find(x => x.id === setId);
  if (!set) return caption("This set was deleted.");
  const bw = exById(set.exerciseID)?.kind === "bodyweight";
  return [
    card(h("label", { class: "field" }, "Reps", stepper("edit-reps", set.reps, 1, 0, 1000, "reps")),
      h("label", { class: "field" }, `${bw ? "Added weight" : "Weight"} (${unit()})`, stepper("edit-weight", +toUnit(set.weightKg).toFixed(2), unitStep(), 0, Math.round(toUnit(1000)), "weight")),
      h("label", { class: "field" }, "Note", h("input", { id: "edit-note", type: "text", maxlength: 200, value: set.note }))),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const reps = Math.round(+$("edit-reps").value), w = fromUnit(+$("edit-weight").value);
      if (!(reps >= 0 && reps <= 1000) || !(w >= 0 && w <= 1000)) { toast("Reps and weight must be between 0 and 1000."); return; }
      Object.assign(set, { reps, weightKg: w, note: $("edit-note").value.trim() });
      changed(); popSheet();
    } }, "Save"),
    h("button", { class: "btn destructive wide", type: "button", onclick: () => { popSheet(); deleteSet(session, set); } }, "Delete set"),
  ];
}

function pastSessions() {
  const list = [...db.sessions].sort((a, b) => b.date - a.date);
  if (!list.length) return caption("No sessions yet.");
  return card(h("div", { class: "list" }, list.map(s => h("button", { class: "item", type: "button", onclick: () => openSheet("Session", () => sessionEditor(s.id)) },
    h("span", { class: "grow" }, h("span", null, longDate(refToMs(s.date))),
      h("small", null, `${plural(s.sets.length, "set")} · ${s.durationMinutes != null ? `${Math.round(s.durationMinutes)} min` : "no duration"} · effort ${s.effort ?? "not set"}`)),
    h("span", { class: "chev", "aria-hidden": "true" }, "›")))));
}

/** Saved lists of exercises (RoutinesView.swift). */
function routinesSheet() {
  return [
    caption('A routine is a list of exercises you do together, like "Push day". Pick it on the Log screen to see just those exercises, in order.'),
    h("div", { class: "list" }, db.routines.map(r => h("button", { class: "item", type: "button", onclick: () => openSheet(r.name, () => routineEditor(r.id)) },
      h("span", { class: "grow" }, h("b", null, r.name), h("small", null, r.exerciseIDs.map(id => exById(id)?.name ?? "Deleted exercise").join(", "))),
      h("span", { class: "chev", "aria-hidden": "true" }, "›")))),
    h("button", { class: "btn primary", type: "button", onclick: () => openSheet("New routine", () => routineEditor(null)) }, "+ New routine"),
  ];
}
let routineDraft = null;
function routineEditor(id) {
  const r = routineById(id);
  if (!routineDraft || routineDraft.for !== id) routineDraft = { for: id, name: r?.name ?? "", ids: [...(r?.exerciseIDs ?? [])] };
  const d = routineDraft, redraw = () => replaceSheet(() => routineEditor(id));
  const move = (i, by) => { const [x] = d.ids.splice(i, 1); d.ids.splice(i + by, 0, x); redraw(); };
  return [
    h("label", { class: "field" }, "Name", h("input", { type: "text", maxlength: 60, value: d.name, placeholder: "e.g. Push day", oninput: e => { d.name = e.target.value; } })),
    h("h3", null, "In this routine"),
    d.ids.length ? h("div", { class: "list" }, d.ids.map((x, i) => h("div", { class: "item", style: "cursor:default" },
      h("span", { class: "grow" }, exById(x)?.name ?? "Deleted exercise"),
      h("button", { class: "btn round", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
      h("button", { class: "btn round", type: "button", "aria-label": "Move down", disabled: i === d.ids.length - 1, onclick: () => move(i, 1) }, "↓"),
      h("button", { class: "btn round", type: "button", "aria-label": "Remove", onclick: () => { d.ids.splice(i, 1); redraw(); } }, "×"))))
      : caption("Tap exercises below to add them."),
    h("h3", null, "Add exercises"),
    h("div", { class: "list" }, db.exercises.filter(e => !e.isArchived && !d.ids.includes(e.id)).map(e =>
      h("button", { class: "item", type: "button", "aria-label": `Add ${e.name}`, onclick: () => { d.ids.push(e.id); redraw(); } }, h("span", { class: "grow" }, "⊕ " + e.name)))),
    h("div", { class: "row" },
      r && h("button", { class: "btn", type: "button", style: "flex:1", onclick: () => {
        const i = db.routines.indexOf(r); db.routines.splice(i, 1);
        if (prefs.activeRoutine === r.id) prefs.activeRoutine = null;
        routineDraft = null; popSheet(); changed();
        undoable(`Deleted ${r.name}.`, () => db.routines.splice(i, 0, r));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const name = d.name.trim();
        if (!name || !d.ids.length) { toast("Give the routine a name and at least one exercise."); return; }
        if (r) Object.assign(r, { name, exerciseIDs: [...d.ids] });
        else db.routines.push({ id: uuid(), name, exerciseIDs: [...d.ids], createdAt: nowRef() });
        routineDraft = null; popSheet(); changed();
      } }, "Save")),
  ];
}

function sessionEditor(id) {
  const session = db.sessions.find(s => s.id === id);
  if (!session) return caption("This session was deleted.");
  const d = new Date(refToMs(session.date)), pad = n => String(n).padStart(2, "0");
  const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return [
    card(h("label", { class: "field" }, "Date", h("input", { type: "datetime-local", value: local, onchange: e => {
      const ms = new Date(e.target.value).getTime();
      if (isFinite(ms)) { session.date = msToRef(ms); changed(); }
    } })), sessionDetails(session)),
    h("button", { class: "btn destructive wide", type: "button", onclick: () => {
      if (!confirm(`Delete this session and its ${session.sets.length} sets? This can't be undone.`)) return;
      db.sessions = db.sessions.filter(s => s.id !== id);
      changed(); popSheet();
    } }, "Delete session"),
  ];
}

// ============================================================ Progress

function weeklyPoints(ex, count) {
  const totals = E.weeklyVolume(records(ex.id), ex.kind === "bodyweight", firstWeekday);
  const thisWeek = E.weekStart(new Date(), firstWeekday);
  const keys = Array.from({ length: count }, (_, i) => E.shiftKey(thisWeek, -7 * (count - 1 - i)));
  return { keys, values: Object.fromEntries(keys.map(k => [k, totals[k] ?? 0])) };
}

function renderProgress() {
  const used = db.exercises.filter(e => setsOf(e.id).length);
  if (!used.length) return card(header("No progress yet", { color: "strength", glyph: "▮" }), caption("Log some sets and your progress shows up here."));
  return used.map(ex => {
    const recs = records(ex.id), top = E.best(recs, ex.kind === "bodyweight"), w = weeklyPoints(ex, 8);
    return tapCard(() => openSheet(ex.name, () => exerciseDetail(ex.id)), `${ex.name}. Best ${top ? describeRecord(ex, top) : "none"}. Shows details`,
      header(ex.name + (ex.isArchived ? " (archived)" : ""), { color: "strength", glyph: ex.kind === "bodyweight" ? "🤸" : "🏋", chevron: true }),
      chart({ ...w, color: "strength", bars: true, height: 50, dimAllButLast: true, label: "Last 8 weeks", format: String }),
      h("div", { class: "row", style: "justify-content:space-between" },
        top && h("b", { style: "color:var(--energy);font-size:.8rem" }, "🏆 " + describeRecord(ex, top)),
        caption(`${recs.reduce((a, r) => a + r.reps, 0)} reps total`)));
  });
}

function exerciseDetail(id) {
  const ex = exById(id);
  if (!ex) return caption("This exercise was deleted.");
  const recs = records(id), repsFirst = ex.kind === "bodyweight";
  const pbs = E.personalBests(recs, repsFirst).reverse(), top = E.best(recs, repsFirst), w = weeklyPoints(ex, 12);
  return [
    card(h("div", { class: "stack", style: "gap:6px;align-items:center;text-align:center" }, h("span", { style: "font-size:2.6rem", "aria-hidden": "true" }, "🏆"),
      h("span", { class: "big" }, top ? describeRecord(ex, top) : "—"), caption("Best set"))),
    h("div", { class: "grid2" }, card(h("b", { class: "big" }, String(recs.reduce((a, r) => a + r.reps, 0))), caption("Total reps")),
      card(h("b", { class: "big" }, String(recs.length)), caption("Sets logged"))),
    card(header(repsFirst ? "Weekly reps" : "Weekly volume", { color: "strength", glyph: "▮", trailing: "last 12 weeks" }),
      chart({ ...w, color: "strength", bars: true, axes: true, height: 180, dimAllButLast: true, label: `Weekly ${repsFirst ? "reps" : "volume"} for the last 12 weeks`,
              title: k => `Week of ${E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`,
              format: v => (repsFirst ? `${v} reps` : `${num(toUnit(v), 0)} ${unit()} volume`), hint: "Tap a week for its total." }),
      !repsFirst && caption(`Volume = reps × ${unit()}${ex.perArm ? " per arm" : ""}.`),
      chartTable(w.keys.slice().reverse().map(k => [`Week of ${E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`,
                                                  repsFirst ? `${w.values[k]} reps` : `${num(toUnit(w.values[k]), 0)} ${unit()} volume`]), ["Week", repsFirst ? "Reps" : "Volume"])),
    recordsCard(ex, recs),
    !repsFirst && oneRepMaxCard(ex, recs, w.keys),
    card(header("Best set history", { color: "energy", glyph: "🏆" }), h("div", { class: "list" }, pbs.map((pb, i) =>
      h("div", { class: "item", style: "cursor:default" },
        h("span", { "aria-hidden": "true", style: i ? "filter:grayscale(1);opacity:.6" : "" }, "🏆"),
        h("span", { class: "grow", style: i ? "" : "font-weight:700" }, h("span", { class: "sr" }, i === 0 ? "" : ""), describeRecord(ex, pb)), caption(shortDate(pb.date)))))),
  ];
}

/** Every record kind (ProgressScreen.recordsCard). Bodyweight exercises use reps only. */
function recordsCard(ex, recs) {
  const bw = ex.kind === "bodyweight", r = E.records(recs, bw), per = ex.perArm ? " per arm" : "";
  const row = (title, value, date) => h("div", { class: "item", style: "cursor:default" },
    h("span", { class: "grow" }, title), h("span", { style: "text-align:right" }, h("b", null, value), h("small", { style: "display:block" }, shortDate(date))));
  return card(header("Records", { color: "energy", glyph: "🏅" }), h("div", { class: "list" },
    r.top && row(bw ? "Most reps" : "Heaviest", bw ? `${r.top.reps} reps` : describeRecord(ex, r.top), r.top.date),
    r.bestSession && row("Best session", bw ? `${r.bestSession.total} reps` : `${num(toUnit(r.bestSession.total), 0)} ${unit()}${per} volume`, r.bestSession.date),
    r.oneRepMax && row("Estimated 1RM", kgText(r.oneRepMax.kg) + per, r.oneRepMax.set.date)),
    r.oneRepMax && caption(`An estimate (Epley) from ${describeRecord(ex, r.oneRepMax.set)}, not a lift you've done.`),
    r.repsAtWeight.length > 0 && [h("b", null, "Most reps at each weight"),
      h("div", { class: "list" }, r.repsAtWeight.map(x => row(kgText(x.weightKg) + per, `${x.reps} reps`, x.date)))]);
}

/** Weekly best estimated one-rep max (ProgressScreen.oneRepMax). */
function oneRepMaxCard(ex, recs, keys) {
  const est = recs.map(r => ({ ...r, e: E.estimatedOneRepMax(r.weightKg, r.reps) })).filter(r => r.e != null);
  if (!est.length) return null;
  const top = est.reduce((a, b) => (b.e > a.e ? b : a)), per = ex.perArm ? " per arm" : "";
  const values = {};
  for (const r of est) { const k = E.weekStart(new Date(r.date), firstWeekday); if (keys.includes(k)) values[k] = Math.max(values[k] ?? 0, r.e); }
  const week = k => `Week of ${E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  return card(header("Estimated one-rep max", { color: "strength", glyph: "⚖", trailing: kgText(top.e) + per }),
    chart({ keys, values, color: "strength", bars: true, axes: true, height: 160, label: "Weekly best estimated one-rep max, last 12 weeks",
            title: week, format: v => kgText(v) + per, hint: "Tap a week for its best estimate." }),
    caption(`The most you could likely lift once, worked out from your sets of 1–12 reps (weight × (1 + reps ÷ 30)). Best: ${describeRecord(ex, top)} on ${shortDate(top.date)}. An estimate, not a target: don't test it without a spotter.`),
    chartTable(keys.filter(k => values[k]).reverse().map(k => [week(k), kgText(values[k]) + per]), ["Week", "Estimate"]));
}

// ============================================================ Trends

let trendRange = 28;
function renderTrends() {
  const days = allDays(), keys = E.lastDays(today(), trendRange);
  return [
    segmented([[7, "7 days"], [28, "28 days"], [90, "90 days"]], trendRange, v => { trendRange = v; refresh(); }, "Range"),
    ["sleep", "restingHR", "hrv", "heartRate", "energy"].map(k => {
      const m = METRICS[k];
      const values = Object.fromEntries(keys.map(d => [d, days[d]?.[m.field]]).filter(([, v]) => v != null));
      const base = E.baseline(Object.values(values));
      return card(
        h("button", { class: "item", type: "button", style: "padding:0", onclick: () => openSheet(m.short, () => metricDetail(m, trendRange)), "aria-label": `${m.title}. Shows details` },
          header(m.title, { color: m.color, glyph: m.glyph, trailing: base && `avg ${mf(m, base.mean)}`, chevron: true })),
        Object.keys(values).length
          ? [chart({ keys, values, color: m.color, bars: m.bars, band: m.bars ? null : base, axes: true, height: 160, format: v => mf(m, v), label: m.title,
                     hint: (m.bars ? "" : "Shaded band: your usual range · ") + "Tap a day for its value" })]
          : noDataHelp(m.what));
    }),
    card(h("button", { class: "item", type: "button", style: "padding:0", onclick: () => openSheet("Training load", () => loadDetail(trendRange)), "aria-label": "Load ratio. Shows details" },
        header("Load ratio", { color: "load", glyph: "◔", chevron: true })),
      loadChart(keys, 190),
      caption("Higher of activity and strength ratio, from complete days before each date.")),
  ];
}

// ============================================================ Workouts (WorkoutsScreen.swift)

let workoutsView = "history";
function renderWorkouts() {
  return [segmented([["history", "History"], ["progress", "Progress"]], workoutsView, v => { workoutsView = v; refresh(); }, "Show"),
          workoutsView === "progress" ? renderProgress() : workoutHistory()];
}

/** Emoji for a workout name (workoutSymbol in DesignSystem.swift). */
function workoutGlyph(name) {
  const n = name.toLowerCase();
  const map = [["run", "🏃"], ["walk", "🚶"], ["hik", "🥾"], ["cycl", "🚴"], ["swim", "🏊"], ["strength", "🏋"], ["yoga", "🧘"], ["danc", "💃"],
               ["tennis", "🎾"], ["row", "🚣"], ["climb", "🧗"], ["box", "🥊"], ["ski", "⛷"], ["football", "⚽"], ["basketball", "🏀"]];
  return map.find(([k]) => n.includes(k))?.[1] ?? "💪";
}

function workoutHistory() {
  const entries = [...workouts().map(w => ({ w, date: w.start })),
                   ...db.sessions.filter(x => x.sets.length).map(x => ({ session: x, date: refToMs(x.date) }))].sort((a, b) => b.date - a.date);
  const imp = health.imported;
  if (!entries.length) return card(header("No workouts yet", { color: "recovery", glyph: "🏃" }),
    caption("Workouts from your Apple Health import (for example from an Apple Watch or the Fitness app) and strength sessions you log here show up in this list."),
    !imp && h("button", { class: "btn", type: "button", onclick: () => openSheet("Import from Apple Health", importSheet) }, "Import from Apple Health"));
  const longest = Math.max(1, ...workouts().map(w => w.durationMinutes || 0));
  const months = new Map();
  for (const e of entries) {
    const d = new Date(e.date), k = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(e);
  }
  const row = e => {
    if (e.w) {
      const w = e.w;
      return h("button", { class: "item", type: "button", onclick: () => openSheet("Workout", () => workoutDetail(w, longest)),
          "aria-label": `${w.name}, ${shortDate(w.start)}, ${durationText(w.durationMinutes)}. Shows details` },
        h("span", { class: "chip-icon", style: "--c:var(--recovery)", "aria-hidden": "true" }, workoutGlyph(w.name)),
        h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, w.name), h("small", null, `${dayText(E.dayKey(new Date(w.start)))} ${timeText(w.start)}`),
          h("small", null, [durationText(w.durationMinutes), w.energyKcal != null && formatted(w.energyKcal, 0, "kcal"),
                            w.averageHeartRate != null && `avg ${formatted(w.averageHeartRate, 0, "bpm")}`].filter(Boolean).join(" · "))),
        h("span", { class: "chev", "aria-hidden": "true" }, "›"));
    }
    const x = e.session, names = [...new Set(x.sets.map(t => exById(t.exerciseID)?.name).filter(Boolean))].sort().slice(0, 3).join(", ");
    return h("button", { class: "item", type: "button", onclick: () => openSheet("Strength session", () => strengthDetail(x.id)),
        "aria-label": `Strength session, ${shortDate(e.date)}, ${plural(x.sets.length, "set")}. Shows details` },
      h("span", { class: "chip-icon", style: "--c:var(--strength)", "aria-hidden": "true" }, "🏋"),
      h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, "Strength session"), h("small", null, `${dayText(sessionDay(x))} ${timeText(e.date)}`),
        h("small", null, [x.durationMinutes != null && durationText(x.durationMinutes), plural(x.sets.length, "set"), names].filter(Boolean).join(" · "))),
      h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  };
  return [
    weeklySummaryCard(entries.map(e => e.w ? [e.date, e.w.name, e.w.durationMinutes] : [e.date, "Strength", e.session.durationMinutes])),
    [...months.values()].map(items => [
      h("h2", { class: "section-title" }, `${new Date(items[0].date).toLocaleDateString(undefined, { month: "long", year: "numeric" })} · ${plural(items.length, "workout")}`),
      card(h("div", { class: "list" }, items.map(row)))]),
    imp ? caption(`Apple Health workouts from your import on ${shortDate(imp.importedAt)}, covering the ${HISTORY_DAYS} days before it. Import again for newer ones.`)
        : caption("Import from Apple Health (Settings) to add workouts from your Apple Watch or the Fitness app."),
  ];
}

/** This week's minutes by type, a 4-week calendar of training days and the run of weeks with a workout (WeeklySummaryCard). items: [ms, type, minutes|null] */
function weeklySummaryCard(items) {
  const wk = ms => E.weekStart(new Date(ms), firstWeekday), thisWeek = wk(Date.now());
  const week = items.filter(([ms]) => wk(ms) === thisWeek), timed = week.filter(([, , m]) => m != null);
  const minutes = timed.reduce((a, [, , m]) => a + m, 0);
  const byType = {};
  for (const [, t, m] of timed) byType[t] = (byType[t] ?? 0) + m;
  const days = new Set(items.map(([ms]) => E.dayKey(new Date(ms))));
  const weeks = new Set(items.map(([ms]) => wk(ms)));
  let w = weeks.has(thisWeek) ? thisWeek : E.shiftKey(thisWeek, -7), streak = 0;
  while (weeks.has(w)) { streak++; w = E.shiftKey(w, -7); }
  const first = E.shiftKey(thisWeek, -21), t = today();
  const grid = Array.from({ length: 28 }, (_, i) => E.shiftKey(first, i));
  return card(header("This week", { color: "recovery", glyph: "▦", trailing: streak ? `${streak}-week streak` : null }),
    h("div", { class: "tiles" }, tile("Workouts", String(week.length)), tile("Time", durationText(minutes)),
      tile("Training days", `${new Set(week.map(([ms]) => E.dayKey(new Date(ms)))).size} of 7`)),
    Object.keys(byType).length > 0 && caption(Object.entries(byType).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, m]) => `${k} ${durationText(m)}`).join(" · ")),
    h("div", { class: "cal", role: "img", "aria-label": `Last 4 weeks: ${grid.filter(k => days.has(k)).length} training days` },
      grid.slice(0, 7).map(k => h("small", { "aria-hidden": "true" }, E.keyToDate(k).toLocaleDateString(undefined, { weekday: "narrow" }))),
      grid.map(k => h("i", { class: [days.has(k) && "on", k === t && "today", k > t && "future"].filter(Boolean).join(" "), "aria-hidden": "true" }))),
    caption(streak ? "Streak: weeks in a row with at least one workout. Rest days are part of training; they don't break it." : "Your streak starts with the first week that has a workout."));
}

const ZONES = [["Easy", "hrv"], ["Light", "good"], ["Moderate", "okay"], ["Hard", "load"], ["Maximum", "heart"]];
/** Time in each heart rate zone; your highest heart rate in any workout stands in for your maximum. */
function zonesCard(w) {
  const head = header("Heart rate zones", { color: "heart", glyph: "♥" }), rates = w.heartRates;
  if (!rates || rates.length < 2) return card(head, caption(health.imported?.workouts?.some(x => x.heartRates)
    ? "No heart rate readings for this workout. An Apple Watch records them during workouts."
    : "No heart rate readings for this workout. An Apple Watch records them during workouts; imports made before this version didn't keep them, so import again to add them."));
  const maxHR = Math.max(...workouts().map(x => x.maxHeartRate ?? 0), ...rates.map(r => r[1]));
  // Time between readings goes to the earlier one's zone; gaps over a minute (watch off the wrist) don't count.
  const minutes = [0, 0, 0, 0, 0];
  for (let i = 0; i + 1 < rates.length; i++) {
    const f = rates[i][1] / maxHR;
    if (f >= 0.5) minutes[Math.min(4, Math.floor((f - 0.5) / 0.1 + 1e-9))] += Math.min(60, rates[i + 1][0] - rates[i][0]) / 60;
  }
  const top = Math.max(1, ...minutes), Wd = 340, H = 140, lo = Math.min(...rates.map(r => r[1])) - 5, hi = maxHR + 5, end = rates[rates.length - 1][0] || 1;
  const x = sec => 30 + (Wd - 34) * sec / end, y = v => 6 + (H - 24) * (1 - (v - lo) / (hi - lo));
  const svg = s("svg", { viewBox: `0 0 ${Wd} ${H}`, role: "img", "aria-label": "Heart rate during the workout" },
    s("path", { d: rates.map((r, i) => `${i ? "L" : "M"}${x(r[0]).toFixed(1)} ${y(r[1]).toFixed(1)}`).join(""), fill: "none", stroke: "var(--heart)", "stroke-width": 1.8, "stroke-linejoin": "round" }));
  for (const v of [Math.round(lo + 5), Math.round(hi - 5)]) svg.append(s("text", { x: 26, y: y(v) + 3, "text-anchor": "end" }, document.createTextNode(String(v))));
  svg.append(s("text", { x: x(0), y: H - 4, "text-anchor": "start" }, document.createTextNode(timeText(w.start))));
  svg.append(s("text", { x: x(end), y: H - 4, "text-anchor": "end" }, document.createTextNode(timeText(w.start + end * 1000))));
  return card(head, h("div", { class: "chart" }, svg),
    h("div", { class: "list" }, [4, 3, 2, 1, 0].map(z => h("div", { class: "item", style: "cursor:default;flex-wrap:wrap" },
      h("b", { style: "width:1.2em" }, String(z + 1)),
      h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, ZONES[z][0]), " ",
        h("small", { style: "display:inline;color:var(--muted)" }, `${Math.round(maxHR * (0.5 + z / 10))}${z === 4 ? "+" : `–${Math.round(maxHR * (0.6 + z / 10))}`} bpm`),
        h("div", { class: "bar-track", "aria-hidden": "true", style: "background:none;margin-top:4px" },
          h("div", { style: `width:${Math.max(2, minutes[z] / top * 100)}%;background:var(--${ZONES[z][1]})` }))),
      h("span", { style: "font-variant-numeric:tabular-nums" }, durationText(minutes[z])))),
    caption(`Zones are 50–60%, 60–70%, 70–80%, 80–90% and 90%+ of ${Math.round(maxHR)} bpm, the highest heart rate in your recent workouts. Time below 50% isn't shown.`)));
}

const paceText = minPerKm => { const m = Math.floor(minPerKm), sec = Math.round((minPerKm - m) * 60); return sec === 60 ? `${m + 1}:00 /km` : `${m}:${String(sec).padStart(2, "0")} /km`; };

function workoutDetail(w, longest) {
  const km = w.distanceKm > 0 ? w.distanceKm : null;
  return [
    card(h("div", { class: "stack", style: "gap:6px;align-items:center;text-align:center" }, h("span", { style: "font-size:2.6rem", "aria-hidden": "true" }, workoutGlyph(w.name)),
      h("span", { class: "big" }, w.name), caption(longDate(w.start)))),
    card(h("div", { class: "tiles" },
      tile("Time", `${timeText(w.start)} – ${timeText(w.start + w.durationMinutes * 60e3)}`), tile("Duration", durationText(w.durationMinutes)),
      tile("Active energy", w.energyKcal != null ? formatted(w.energyKcal, 0, "kcal") : "Not recorded"),
      w.energyKcal != null && w.durationMinutes > 0 && tile("Per minute", formatted(w.energyKcal / w.durationMinutes, 1, "kcal")),
      tile("Average heart rate", w.averageHeartRate != null ? formatted(w.averageHeartRate, 0, "bpm") : "Not recorded"),
      tile("Highest heart rate", w.maxHeartRate != null ? formatted(w.maxHeartRate, 0, "bpm") : "Not recorded"),
      km && tile("Distance", formatted(km, 2, "km")),
      km && w.durationMinutes > 0 && tile("Pace", paceText(w.durationMinutes / km))),
      caption("Heart rate and distance appear when the device that recorded the workout measured them, usually an Apple Watch. Imports made before this version don't include them; import again to add them."),
      caption("Duration compared with your longest workout"),
      h("div", { class: "bar-track", "aria-hidden": "true" }, h("div", { style: `width:${Math.max(3, w.durationMinutes / longest * 100)}%` }))),
    zonesCard(w),
  ];
}

/** A logged strength session: totals, then sets grouped by exercise (StrengthSessionDetailView). */
function strengthDetail(id) {
  const session = db.sessions.find(x => x.id === id);
  if (!session) return caption("This session was deleted.");
  const sets = [...session.sets].sort((a, b) => a.createdAt - b.createdAt), groups = new Map();
  for (const x of sets) {
    const name = exById(x.exerciseID)?.name ?? "Deleted exercise";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(x);
  }
  const load = sessionLoad(session);
  return [
    card(h("div", { class: "stack", style: "gap:6px;align-items:center;text-align:center" }, h("span", { style: "font-size:2.6rem", "aria-hidden": "true" }, "🏋"),
      h("span", { class: "big" }, "Strength session"), caption(`${longDate(refToMs(session.date))}, ${timeText(refToMs(session.date))}`))),
    card(h("div", { class: "tiles" },
      tile("Duration", session.durationMinutes != null ? durationText(session.durationMinutes) : "Not entered"),
      tile("Effort", session.effort != null ? `${session.effort} of 10` : "Not entered"),
      tile("Sets", String(sets.length), plural(groups.size, "exercise")),
      tile("Reps", String(sets.reduce((a, x) => a + x.reps, 0))),
      tile("Strength load", load != null ? num(load, 0) : "Not available", "minutes × effort")),
      load == null && caption("Add duration and effort (Edit session, below) so this session counts toward training load.")),
    [...groups].map(([name, xs]) => card(header(name, { color: "strength", glyph: "🏋", trailing: plural(xs.length, "set") }),
      h("div", { class: "list" }, xs.map((x, i) => h("div", { class: "item", style: "cursor:default" },
        h("span", { class: "grow" }, h("span", { style: "color:var(--muted)" }, `Set ${i + 1}`), x.note && h("small", null, x.note)),
        h("span", { style: "font-variant-numeric:tabular-nums" }, `${x.reps} reps · ${weightText(x)}`)))))),
    h("button", { class: "btn wide", type: "button", onclick: () => openSheet("Session", () => sessionEditor(id)) }, "Edit session"),
  ];
}

// ============================================================ sleep stages (SleepViews.swift)

const STAGE_INFO = {
  deep: ["Deep", "var(--deep)", "Physical recovery and repair."],
  rem: ["REM", "var(--hrv)", "Dreaming; memory, learning and mood."],
  core: ["Core", "var(--sleep)", "Light sleep, most of the night."],
  unspecified: ["Asleep (no stage)", "color-mix(in srgb, var(--sleep) 50%, transparent)", "Asleep, stage not recorded."],
  awake: ["Awake", "var(--energy)", "Awake between sleep."],
};
const hoursText = hrs => durationText(hrs * 60);
let nightShown = null;

/** One night's stages and quality score, with buttons to step through earlier nights. */
function sleepNightCard(rerender) {
  const nights = health.imported?.sleepNights, head = t => header(t, { color: "sleep", glyph: "🛏" });
  if (!nights) return card(head("Sleep stages"), caption(health.imported
    ? "Import your Apple Health export again to see time in each sleep stage and a sleep quality score. Imports made before this version didn't keep stages."
    : "Import your Apple Health export (Settings) to see time in each sleep stage and a sleep quality score. Sleep hours typed in a check-in have no stages."));
  const days = Object.keys(nights).sort();
  if (!days.length) return card(head("Sleep stages"), caption("No sleep in your Health export. Wear your Apple Watch to bed, or use the Sleep feature in the Health app, then export again."));
  const day = nights[nightShown] ? nightShown : days[days.length - 1], i = days.indexOf(day), n = nights[day];
  const q = E.sleepQuality(n, sleepTarget()), asleep = E.asleepHours(n);
  const stages = E.SLEEP_STAGES.filter(k => (n.hours[k] ?? 0) > 0), total = stages.reduce((a, k) => a + n.hours[k], 0);
  const go = d => { nightShown = d; rerender(); };
  const r = E.SLEEP_RULES, pct = x => `${Math.round(x * 100)}%`;
  const score = Math.round(q.score);
  return card(
    h("div", { class: "night-head" }, head(day === today() ? "Last night" : `Night ending ${dayText(day)}`),
      h("button", { class: "btn round", type: "button", "aria-label": "Earlier night", disabled: i === 0, onclick: () => go(days[i - 1]) }, "‹"),
      h("button", { class: "btn round", type: "button", "aria-label": "Later night", disabled: i === days.length - 1, onclick: () => go(days[i + 1]) }, "›")),
    h("div", { class: "row", style: "flex-wrap:nowrap;gap:16px", role: "group",
               "aria-label": `Sleep quality ${score} of 100, ${q.word}. ${hoursText(asleep)} asleep. ${q.feeling}` },
      ring(q.score / 100, E.band(q.score), 84, 9, [h("b", { class: "big" }, String(score)), h("small", { style: "color:var(--muted)" }, q.word)]),
      h("div", { class: "stack", style: "gap:4px", "aria-hidden": "true" }, h("b", null, `${hoursText(asleep)} asleep`),
        caption(`${timeText(n.start)} – ${timeText(n.end)}`), h("span", null, q.feeling))),
    h("div", { class: "stage-bar", "aria-hidden": "true" }, stages.map(k => h("i", { style: `flex:${n.hours[k] / total};background:${STAGE_INFO[k][1]}` }))),
    h("div", { class: "list" }, stages.map(k => h("div", { class: "item", style: "cursor:default" },
      h("span", { class: "dot", style: `background:${STAGE_INFO[k][1]}`, "aria-hidden": "true" }),
      h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, STAGE_INFO[k][0]), h("small", null, STAGE_INFO[k][2])),
      h("span", { style: "text-align:right;font-variant-numeric:tabular-nums" }, hoursText(n.hours[k]),
        k !== "awake" && h("small", { style: "display:block;color:var(--muted)" }, pct(n.hours[k] / Math.max(asleep, 0.01))))))),
    vitalsGrid(day),
    q.notes.map(t => caption(`ⓘ ${t}`)),
    h("details", null, h("summary", null, "How the score works"),
      h("div", { class: "list" }, q.parts.map(p => h("div", { class: "item", style: "cursor:default" },
        h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, p.name), h("small", null, p.detail)),
        h("b", { style: "font-variant-numeric:tabular-nums" }, String(Math.round(p.score)))))),
      caption(q.usesStages
        ? `Duration ${pct(r.durationWeight)}, deep sleep ${pct(r.deepWeight)}, REM ${pct(r.remWeight)} and unbroken sleep ${pct(r.continuityWeight)}. Deep and REM score 100 at or above the low end of their typical share and fall in a straight line to 0 below it. Unbroken sleep scores 100 when at least ${pct(r.goodEfficiency)} of the night is asleep, 0 at ${pct(r.poorEfficiency)}. Typical ranges vary from person to person. This score is the sleep part of your recovery score.`
        : "Without stages, only duration counts: asleep hours ÷ your sleep target. With an Apple Watch worn to bed, deep sleep, REM and time awake count too.")));
}

/** Overnight breathing, blood oxygen and wrist temperature, each next to its average over the other nights. */
function vitalsGrid(day) {
  const all = health.imported?.nightVitals ?? {}, v = all[day];
  if (!v) return null;
  const usual = f => { const xs = Object.entries(all).filter(([k, x]) => k !== day && x[f] != null).map(([, x]) => x[f]); return xs.length >= 3 ? E.mean(xs) : null; };
  const u = { b: usual("breathsPerMinute"), o: usual("oxygenPercent"), t: usual("wristTempC") };
  return [h("b", { style: "font-size:.9rem" }, "Overnight"),
    h("div", { class: "tiles" },
      v.breathsPerMinute != null && tile("Breathing", formatted(v.breathsPerMinute, 1, "/min"), u.b != null && `usual ${formatted(u.b, 1, "/min")}`),
      v.oxygenPercent != null && tile("Blood oxygen", formatted(v.oxygenPercent, 0, "%"), u.o != null && `usual ${formatted(u.o, 0, "%")}`),
      v.wristTempC != null && tile("Wrist temperature", formatted(v.wristTempC, 1, "°C"),
        u.t != null && `${v.wristTempC - u.t >= 0 ? "+" : ""}${formatted(v.wristTempC - u.t, 1, "°C")} vs usual`)),
    caption("From your Apple Watch while asleep. A night well above your usual breathing rate or wrist temperature can come before illness. This is not a medical measurement.")];
}

/** "11:10 pm" from minutes after noon. */
const clock = minutesFromNoon => timeText(E.keyToDate(today()).getTime() + (12 * 60 + Math.round(minutesFromNoon)) * 6e4);

/** Sleep debt, bedtime and wake-time consistency, and a 14-night stage chart (SleepPatternCard). */
function sleepPatternCard() {
  const days = E.lastDays(today(), 14), hd = healthDays(), nights = health.imported?.sleepNights ?? {};
  const week = days.slice(7).map(k => hd[k]?.sleepHours).filter(v => v != null);
  const recent = days.filter(k => nights[k]).map(k => ({ day: k, ...nights[k] }));
  const head = header("Sleep pattern", { color: "sleep", glyph: "▦", trailing: "last 14 nights" });
  if (!week.length && !recent.length) return card(head, noDataHelp("sleep"));
  const debt = E.sleepDebt(week, sleepTarget()), t = E.sleepTiming(recent);
  const order = ["deep", "core", "rem", "unspecified", "awake"];
  return card(head,
    h("div", { class: "tiles" },
      week.length && tile("Sleep debt", debt < 1 / 60 ? "None" : hoursText(debt),
        `short of your target over ${week.length === 7 ? "the last 7 nights" : `${week.length} of the last 7 nights`}`),
      t && [tile("Usually asleep", clock(t.bedtime), `± ${Math.round(t.bedtimeSD)} min`), tile("Usually awake", clock(t.wake), `± ${Math.round(t.wakeSD)} min`),
            tile("Consistency", t.word, plural(t.nights, "night"))]),
    t && caption("Going to bed and waking at similar times each day helps you feel rested, even with the same hours of sleep. Steady: within about 30 minutes."),
    recent.some(E.hasStages) && stageChart(days, nights, order),
    recent.some(E.hasStages) && chartTable(recent.slice().reverse().map(n => [dayText(n.day),
      order.filter(k => (n.hours[k] ?? 0) > 0).map(k => `${STAGE_INFO[k][0]} ${hoursText(n.hours[k])}`).join(", ")]), ["Night", "Stages"]));
}

function stageChart(days, nights, order) {
  const W = 340, H = 190, left = 26, bottom = 18, top = 6, step = (W - left) / days.length;
  const totals = days.map(k => order.reduce((a, st) => a + (nights[k]?.hours[st] ?? 0), 0));
  const hi = Math.max(1, Math.ceil(Math.max(...totals) / 2) * 2), y = v => top + (H - top - bottom) * (1 - v / hi);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Hours in each sleep stage, last 14 nights" });
  for (const v of [0, hi / 2, hi]) {
    svg.append(s("line", { x1: left, x2: W, y1: y(v), y2: y(v), stroke: "var(--muted)", "stroke-opacity": 0.25 }));
    svg.append(s("text", { x: left - 4, y: y(v) + 3, "text-anchor": "end" }, document.createTextNode(String(v))));
  }
  days.forEach((k, i) => {
    let acc = 0;
    for (const st of order) {
      const v = nights[k]?.hours[st] ?? 0;
      if (v <= 0) continue;
      svg.append(s("rect", { x: left + step * i + step * 0.18, width: step * 0.64, y: y(acc + v), height: Math.max(0.5, y(acc) - y(acc + v)), fill: STAGE_INFO[st][1] }));
      acc += v;
    }
    if (i % 3 === 0) svg.append(s("text", { x: left + step * (i + 0.5), y: H - 4, "text-anchor": "middle" },
      document.createTextNode(E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" }))));
  });
  return h("div", { class: "chart" }, svg,
    h("div", { class: "row", style: "gap:10px;flex-wrap:wrap", "aria-hidden": "true" }, order.map(st =>
      h("small", null, h("span", { class: "dot", style: `display:inline-block;margin-right:4px;background:${STAGE_INFO[st][1]}` }), STAGE_INFO[st][0]))));
}

// ============================================================ exercise catalog (ExerciseCatalog.swift)

const W = "weighted", B = "bodyweight";
const CATALOG = [
  ["Chest", [["Push-ups", B], ["Bench press", W], ["Incline bench press", W], ["Dumbbell bench press", W, true], ["Dumbbell flyes", W, true], ["Dips", B]]],
  ["Back", [["Pull-ups", B], ["Chin-ups", B], ["Inverted rows", B], ["Barbell rows", W], ["Dumbbell rows", W, true], ["Lat pulldown", W], ["Seated cable row", W], ["Deadlift", W]]],
  ["Legs", [["Squats", B], ["Back squat", W], ["Front squat", W], ["Goblet squat", W], ["Lunges", B], ["Dumbbell lunges", W, true], ["Bulgarian split squats", B],
            ["Romanian deadlift", W], ["Leg press", W], ["Hip thrust", W], ["Glute bridges", B], ["Calf raises", B], ["Step-ups", B]]],
  ["Shoulders", [["Overhead press", W], ["Dumbbell shoulder press", W, true], ["Lateral raises", W, true], ["Face pulls", W], ["Pike push-ups", B]]],
  ["Arms", [["Bicep curls", W, true], ["Hammer curls", W, true], ["Barbell curls", W], ["Tricep extensions", W], ["Tricep pushdowns", W], ["Diamond push-ups", B]]],
  ["Core", [["Sit-ups", B], ["Crunches", B], ["Hanging leg raises", B], ["Russian twists", B], ["Ab wheel rollouts", B], ["Mountain climbers", B]]],
  ["Full body", [["Burpees", B], ["Kettlebell swings", W], ["Thrusters", W], ["Clean and press", W], ["Farmer's carry (steps)", W, true], ["Box jumps", B]]],
];
let catalogSearch = "";

/** Search and tick exercises from the list, or make your own. Unticking archives, so past sets are kept. */
function catalogSheet() {
  const sections = [];
  const filter = () => {
    const q = catalogSearch.trim().toLowerCase();
    for (const sec of sections) {
      let any = false;
      for (const row of sec.querySelectorAll("[data-name]")) { row.hidden = !!q && !row.dataset.name.includes(q); any ||= !row.hidden; }
      sec.hidden = !any;
    }
  };
  const search = h("input", { type: "search", placeholder: "Search exercises", "aria-label": "Search exercises", value: catalogSearch,
                              oninput: e => { catalogSearch = e.target.value; filter(); } });
  for (const [group, items] of CATALOG) sections.push(card(h("h3", null, group), h("div", { class: "list" }, items.map(([name, kind, perArm = false]) => {
    const e = db.exercises.find(x => x.name.trim().toLowerCase() === name.toLowerCase() && x.kind === kind), active = !!e && !e.isArchived;
    return h("button", { class: "item", type: "button", "data-name": name.toLowerCase(), "aria-pressed": String(active),
                         onclick: () => {
                           if (e) e.isArchived = active;
                           else db.exercises.push({ id: uuid(), createdAt: nowRef(), isArchived: false, name, kind, perArm });
                           changed();
                         } },
      h("span", { class: "grow" }, h("span", null, name), h("small", null, (kind === W ? "Weighted" : "Bodyweight") + (perArm ? ", per arm" : ""))),
      h("span", { class: "tick", "aria-hidden": "true" }, active ? "✓" : ""));
  }))));
  filter();
  return [
    search,
    h("button", { class: "btn wide", type: "button", onclick: () => openSheet("New exercise", () => exerciseEditor(null)) }, "+ Make your own exercise"),
    sections,
    caption("Ticking adds an exercise to your list. Unticking archives it, so past sets are kept."),
  ];
}

// ============================================================ Settings

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);  // iPadOS reports as a Mac
const isAndroid = /Android/.test(navigator.userAgent);
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let installPrompt = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; refresh(); });
addEventListener("appinstalled", () => { installPrompt = null; toast("Strain is on your home screen."); refresh(); });

async function install() {
  if (installPrompt) {   // Chrome and Edge: one tap opens the browser's own install prompt
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") installPrompt = null;
    refresh(); return;
  }
  openSheet("Add Strain to your phone", installSteps);
}

function installSteps() {
  const share = h("b", null, "Share ", h("span", { "aria-hidden": "true" }, "⬆︎"));
  const steps = isIOS
    ? [["Tap ", share, " at the bottom of Safari (on iPad, at the top). In Chrome, tap ", share, " next to the address."],
       ["Scroll down and tap ", h("b", null, "Add to Home Screen"), "."], ["Tap ", h("b", null, "Add"), ". Strain appears on your home screen like any app."]]
    : isAndroid
      ? [["Tap the ", h("b", null, "⋮"), " menu in Chrome."], ["Tap ", h("b", null, "Install app"), " (or ", h("b", null, "Add to Home screen"), ")."], ["Tap ", h("b", null, "Install"), "."]]
      : [["Open this page on your phone. The quickest way: tap ", h("b", null, "Share link to Strain"), " in Settings and send it to yourself."],
         ["On iPhone, use Safari's Share ⬆︎ → Add to Home Screen. On Android, use Chrome's ⋮ menu → Install app."]];
  return [
    card(h("ol", { class: "steps" }, steps.map(x => h("li", null, x)))),
    card(h("h3", null, "Bring your data with you"),
      h("p", null, isIOS
        ? "On iPhone the home-screen app keeps its own data, separate from Safari. Before you add it, tap Save a backup. Then open Strain from your home screen and choose Settings → Restore from backup."
        : "On this phone your data comes with you. On a new phone or browser, save a backup here and restore it there."),
      h("button", { class: "btn primary", type: "button", onclick: exportBackup }, "Save a backup")),
  ];
}

function dataWarning() {
  const n = meta.unexported || 0;
  return h("section", { class: "banner danger", role: "note", "aria-labelledby": "warn-title" },
    h("h2", { id: "warn-title" }, "⚠︎ Your data could be lost"),
    h("p", null, "Everything you enter here is kept only in this browser, on this device. You can lose it if:"),
    h("ul", null, h("li", null, "you clear your browsing history or website data"), h("li", null, "you switch to a different phone, computer or browser"),
      h("li", null, "you use a private window"), h("li", null, "you don't open Strain for a few weeks (Safari clears websites you don't visit)")),
    h("p", null, installed()
      ? "You're using Strain from your home screen, which is the safer option. Still save a backup now and then."
      : [h("b", null, "The phone app is safer."), " Add Strain to your phone's home screen: it opens like an app and isn't cleared with your browsing data. A backup now and then keeps you covered either way."]),
    h("div", { class: "row" },
      installed() ? h("span", { class: "btn" }, "✓ On your home screen")
                  : h("button", { class: "btn primary", type: "button", onclick: install }, "⬇︎ Add Strain to your phone"),
      h("button", { class: "btn", type: "button", onclick: exportBackup }, "Save a backup")),
    caption(meta.lastExport ? `Last backup: ${new Date(meta.lastExport).toLocaleString()}.` + (n ? ` ${n} change${n === 1 ? "" : "s"} since then.` : "")
                            : "No backup saved yet."));
}

let healthProgress = null;
function renderSettings() {
  const imp = health.imported, manualDays = Object.keys(health.manual).length;
  const target = sleepTarget();
  const setTarget = v => { db.sleepTargetHours = Math.min(12, Math.max(5, Math.round(v * 4) / 4)); changed(); };
  const row = (text, onclick) => h("button", { class: "item", type: "button", onclick }, h("span", { class: "grow" }, text), h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  return [
    dataWarning(),
    card(header("Recovery", { color: "sleep", glyph: "☾" }),
      h("div", { class: "row", style: "justify-content:space-between" }, h("span", null, "Sleep target"),
        h("div", { class: "stepper", role: "group", "aria-label": `Sleep target ${num(target, 2)} hours` },
          h("button", { type: "button", "aria-label": "Decrease sleep target", disabled: target <= 5, onclick: () => setTarget(target - 0.25) }, "−"),
          h("b", { style: "min-width:72px;text-align:center" }, formatted(target, 2, "h")),
          h("button", { type: "button", "aria-label": "Increase sleep target", disabled: target >= 12, onclick: () => setTarget(target + 0.25) }, "+")))),
    card(header("Apple Health", { color: "heart", glyph: "♥" }),
      h("p", null, imp ? `Imported ${new Date(imp.importedAt).toLocaleDateString()}: ${plural(Object.keys(imp.days).length, "day")} and ${plural(imp.workouts.length, "workout")}.` : "Nothing imported yet."),
      manualDays > 0 && caption(`${manualDays} day${manualDays === 1 ? "" : "s"} typed in the check-in.`),
      healthProgress != null && [caption("Reading your Health export…"), h("progress", { class: "progress", max: 1, value: healthProgress, "aria-label": "Reading the Health export" })],
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", disabled: healthProgress != null, onclick: () => openSheet("Import from Apple Health", importSheet) }, "Import from Apple Health"),
        h("button", { class: "btn", type: "button", onclick: () => openSheet("Check-in", () => checkinSheet(today())) }, "Check-in")),
      imp && h("button", { class: "btn destructive", type: "button", onclick: () => {
        if (!confirm("Remove the imported Apple Health data from this browser? Typed check-ins and your exercise log stay. Apple Health itself isn't touched.")) return;
        health.imported = null; changed(false); toast("Imported health data removed.");
      } }, "Remove imported data")),
    card(header("Units", { color: "strength", glyph: "⚖" }), h("span", null, "Weights"),
      segmented([["kg", "Kilograms (kg)"], ["lb", "Pounds (lb)"]], unit(), v => { prefs.unit = v; changed(false); }, "Weight unit")),
    card(header("Exercises", { color: "strength", glyph: "🏋" }), h("div", { class: "list" }, row("Manage exercises", () => openSheet("Exercises", exercisesSheet)), row("Routines", () => openSheet("Routines", routinesSheet)))),
    card(header("Backup", { color: "load", glyph: "⇅" }),
      h("div", { class: "list" }, row("Export full backup (JSON)", exportBackup), row("Export sets (CSV)", exportCSV),
        Object.keys(health.imported?.sleepNights ?? {}).length > 0 && row("Export sleep nights (CSV)", exportSleepCSV),
        workouts().length > 0 && row("Export Apple Health workouts (CSV)", exportWorkoutsCSV),
        row("Restore from backup", () => { if (confirm("Restore from a backup? Entries from the file are added, and entries that already exist are updated. Nothing is deleted.")) $("backup-file").click(); })),
      caption("A backup from this page also restores in the iPhone app (Settings → Restore from backup), and an iPhone app backup restores here.")),
    card(header("Share", { color: "recovery", glyph: "↗" }), row("Share link to Strain", shareLink),
      caption("Anyone can open the link and start using Strain right away.")),
    card(header("Native iPhone app", { glyph: "" }),
      h("p", null, "There's also a native iPhone app that reads Apple Health directly, so there's nothing to import. It's free, but installing it needs a Mac with Xcode."),
      h("img", { class: "thumb", src: "sample-today.png", width: 402, height: 874, alt: "The iPhone app's Today screen, filled with sample numbers" }),
      h("p", { class: "caption", style: "text-align:center" }, "Sample data, not yours: the iPhone app's Today screen."),
      h("a", { class: "btn", href: REPO }, "How to install it")),
    tapCard(() => openSheet("How this works", howItWorks), "How this works", header("How this works", { glyph: "?", chevron: true })),
    h("p", { class: "caption", style: "text-align:center" }, "No accounts, no servers, no tracking. ", h("a", { href: "https://github.com/m3gabraintin-c/strain-ios" }, "Source code"), " · MIT licence · Training heuristics, not medical advice."),
  ];
}

function importSheet() {
  return [
    card(h("ol", { class: "steps" },
      h("li", null, "On your iPhone, open the ", h("b", null, "Health"), " app."),
      h("li", null, "Tap your picture (top right), then ", h("b", null, "Export All Health Data"), ", then ", h("b", null, "Export"), ". It can take a few minutes."),
      h("li", null, "Choose ", h("b", null, "Save to Files"), "."),
      h("li", null, "Come back here, tap ", h("b", null, "Choose export file"), " and pick ", h("b", null, "export.zip"), ".")),
      caption(`Strain reads the last ${HISTORY_DAYS} days of sleep (with sleep stages), heart rate, resting heart rate, HRV, active energy and workouts (with heart rate and distance). The file is read inside this browser and never uploaded. Import again whenever you want newer numbers; it replaces the previous import.`)),
    h("button", { class: "btn primary wide", type: "button", onclick: () => $("health-file").click() }, "Choose export file"),
    card(h("h3", null, "Quicker: a CSV of daily numbers"),
      h("p", null, "Instead of the full export, you can import a small CSV file with one row per day. Columns (any of them, in any order):"),
      h("pre", null, "date,sleep_hours,resting_hr,hrv_ms,active_kcal\n2026-12-09,7.4,52,61,540"),
      caption("Numbers from the file count like typed check-in numbers and replace imported ones for those days."),
      h("details", null, h("summary", null, "Make the CSV with an iPhone Shortcut (untested)"),
        shortcutSteps(),
        caption("This recipe hasn't been tested end to end. Shortcuts' Health actions vary between iOS versions, so you may need to adjust it. Check my CSV says what to fix.")),
      h("textarea", { id: "csv-paste", rows: 4, "aria-label": "Paste the CSV here", placeholder: "Paste the CSV here, or leave this empty to pick a file", spellcheck: "false",
        oninput: e => { csvCheck = { text: e.target.value }; } }, csvCheck?.text ?? ""),
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", onclick: () => {
          const text = $("csv-paste").value;
          if (text.trim()) { csvCheck = { text, ...checkHealthCSV(text) }; drawSheet(); }
          else { csvCheckOnly = true; $("csv-file").click(); }
        } }, "Check my CSV"),
        h("button", { class: "btn", type: "button", onclick: () => { csvCheckOnly = false; $("csv-file").click(); } }, "Choose CSV file")),
      csvCheck?.errors && csvReport(csvCheck)),
  ];
}

let csvCheck = null, csvCheckOnly = false;   // the last checked CSV, kept while the import sheet re-renders

function csvReport({ days, errors, warnings }) {
  const keys = Object.keys(days).sort(), n = keys.length;
  return h("div", { class: "stack", role: "status" },
    errors.length ? h("p", null, h("b", null, `✗ ${plural(errors.length, "problem")} to fix before importing:`))
      : h("p", null, h("b", null, `✓ Looks good: ${plural(n, "day")}${n ? `, ${keys[0]} to ${keys[n - 1]}` : ""}.`)),
    errors.length > 0 && h("ul", { class: "problems" }, errors.map(e => h("li", null, e))),
    warnings.length > 0 && [caption(errors.length ? "Also worth a look:" : "Worth a look (these don't stop the import):"),
      h("ul", { class: "problems" }, warnings.map(w => h("li", null, w)))],
    !errors.length && n > 0 && h("button", { class: "btn primary wide", type: "button", onclick: () => { csvCheck = null; importCSVDays(days); } }, `Import ${plural(n, "day")}`));
}

function shortcutSteps() {
  const b = t => h("b", null, t), c = t => h("code", null, t);
  const find = (type, filter, stat, name, extra = []) => h("li", null, "Add ", b("Find Health Samples"), ". Set ", b("Type"), " to ", b(type), ", then tap ", b("Add Filter"), " for ", filter, ".", ...extra,
    " Below it add ", b("Calculate Statistics"), " (", b(stat), " of Health Samples), then ", b("Round Number"), " to ", b("Ones"),
    ", then ", b("Set Variable"), " named ", c(name), ".");
  return [h("ol", { class: "steps" },
    h("li", null, "Open the ", b("Shortcuts"), " app, tap ", b("+"), ", and name the new shortcut ", c("Strain CSV"), "."),
    h("li", null, "Add ", b("Text"), " and type ", c("date,sleep_hours,resting_hr,hrv_ms,active_kcal"), ". Below it add ", b("Add to Variable"), " with a new variable named ", c("Rows"), "."),
    h("li", null, "Add ", b("Repeat"), " and set it to ", b("7"), " times. Steps 4 to 12 go inside the Repeat, before ", b("End Repeat"), "."),
    h("li", null, "Add ", b("Calculate"), ": ", b("Repeat Index"), " − ", b("1"), ". Then ", b("Adjust Date"), ": ", b("Subtract"), " ", b("Calculation Result"), " ", b("days"), " from ", b("Current Date"), "."),
    h("li", null, "Add ", b("Adjust Date"), " set to ", b("Get Start of Day"), " of ", b("Adjusted Date"), ", then ", b("Set Variable"), " ", c("Day"), "."),
    h("li", null, "Add three more ", b("Adjust Date"), " actions on ", c("Day"), ", each followed by ", b("Set Variable"), ": ", b("Add 1 day"), " → ", c("Next"), "; ",
      b("Subtract 6 hours"), " → ", c("Evening"), "; ", b("Add 18 hours"), " → ", c("Wake"), "."),
    find("Resting Heart Rate", [b("Start Date"), " ", b("is between"), " ", c("Day"), " and ", c("Next")], "Average", "RHR"),
    find("Heart Rate Variability", [b("Start Date"), " ", b("is between"), " ", c("Day"), " and ", c("Next")], "Average", "HRV"),
    find("Active Energy", [b("Start Date"), " ", b("is between"), " ", c("Day"), " and ", c("Next")], "Sum", "Energy",
      [" Add a second filter ", b("Source"), " ", b("is"), " your Apple Watch (or your iPhone if you have no Watch), so two devices aren't counted twice."]),
    h("li", null, "Add ", b("Find Health Samples"), " with ", b("Type"), " ", b("Sleep Analysis"), " and these filters (", b("All"), " of them): ", b("End Date"), " ", b("is between"), " ", c("Evening"), " and ", c("Wake"), "; ",
      b("Value is not In Bed"), "; ", b("Value is not Awake"), "; ", b("Source is"), " your Apple Watch. Below it add ", b("Get Details of Health Samples"), " → ", b("Duration"), ", ",
      b("Calculate Statistics"), " (", b("Sum"), "), ", b("Calculate"), " ÷ ", b("3600"), ", ", b("Round Number"), " to ", b("Hundredths"), ", then ", b("Set Variable"), " ", c("Sleep"), "."),
    h("li", null, "Add ", b("Format Date"), " on ", c("Day"), ": ", b("Date Format"), " ", b("Custom"), ", format ", c("yyyy-MM-dd"), ", ", b("Time Format"), " ", b("None"), "."),
    h("li", null, "Add ", b("Text"), " and fill it from the variable bar: ", c("Formatted Date,Sleep,RHR,HRV,Energy"), " (commas typed between them). Below it add ", b("Add to Variable"), " ", c("Rows"), "."),
    h("li", null, "After ", b("End Repeat"), ", add ", b("Combine Text"), " on ", c("Rows"), " with ", b("New Lines"), ", then ", b("Set Name"), " to ", c("strain.csv"), ", then ", b("Save File"), " (leave ", b("Ask Where to Save"), " on). Or use ", b("Copy to Clipboard"), " instead and paste below."),
    h("li", null, "Tap ▶ to run it. The first time, allow it to read each Health type it asks about. Save the file in ", b("Files"), "."),
    h("li", null, "Here, tap ", b("Check my CSV"), " (paste first, or pick ", b("strain.csv"), "), fix anything it lists, then tap ", b("Import"), ".")),
    caption("If your iPhone writes decimal commas (7,4), type semicolons instead of commas in steps 2 and 12.")];
}

function importCSVDays(days) {
  for (const [d, v] of Object.entries(days)) health.manual[d] = { ...health.manual[d], ...v };
  if ($("sheet").open) $("sheet").close();
  changed(); toast(`Imported ${plural(Object.keys(days).length, "day")} from the CSV.`, 4000);
}

$("csv-file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const text = await file.text();
  if (csvCheckOnly) { csvCheckOnly = false; csvCheck = { text, ...checkHealthCSV(text) }; drawSheet(); return; }
  try { importCSVDays(parseHealthCSV(text)); }
  catch (err) { toast(`CSV import failed: ${err.message}`, 6000); }
};

$("health-file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if ($("sheet").open) $("sheet").close();
  if (location.hash !== "#settings") location.hash = "#settings";
  healthProgress = 0; refresh();
  let last = 0;
  try {
    const result = await importHealthExport(file, { onProgress: f => {
      if (f - last < 0.02 && f < 1) return;
      last = f; healthProgress = f;
      const p = document.querySelector("progress"); if (p) p.value = f;
    } });
    health.imported = result;
    healthProgress = null; changed();
    toast(`Imported ${plural(Object.keys(result.days).length, "day")} and ${plural(result.workouts.length, "workout")}.`, 4000);
  } catch (err) {
    healthProgress = null; refresh();
    toast(`Import failed: ${err.message}`, 6000);
  }
};

function exercisesSheet() {
  const row = e => h("div", { class: "row", style: "flex-wrap:nowrap" },
    h("button", { class: "item", type: "button", onclick: () => openSheet("Edit exercise", () => exerciseEditor(e.id)) },
      h("span", { class: "grow" }, h("span", null, e.name), h("small", null, `${e.kind === "weighted" ? "Weighted" : "Bodyweight"}${e.perArm ? ", per arm" : ""} · ${setsOf(e.id).length} sets`))),
    h("button", { class: "btn quiet", type: "button", "aria-label": `${e.isArchived ? "Restore" : "Archive"} ${e.name}`, onclick: () => { e.isArchived = !e.isArchived; changed(); } },
      e.isArchived ? "Restore" : "Archive"));
  const active = db.exercises.filter(e => !e.isArchived), archived = db.exercises.filter(e => e.isArchived);
  return [
    h("button", { class: "btn primary wide", type: "button", onclick: () => openSheet("Add exercises", catalogSheet) }, "+ Add exercise"),
    card(h("h3", null, "Active"), h("div", { class: "list" }, active.map(row)), !active.length && caption("None.")),
    archived.length > 0 && card(h("h3", null, "Archived"), h("div", { class: "list" }, archived.map(row)), caption("Archiving keeps all past sets.")),
  ];
}

function exerciseEditor(id) {
  const e = id ? exById(id) : null;
  const name = h("input", { type: "text", maxlength: 60, value: e?.name ?? "" });
  const perArm = h("input", { type: "checkbox", class: "switch", checked: !!e?.perArm, id: "per-arm" });
  const perArmRow = h("label", { class: "check", for: "per-arm", hidden: (e?.kind ?? "weighted") !== "weighted" }, "Weight is per arm", perArm);
  const kind = h("select", { onchange: () => { perArmRow.hidden = kind.value !== "weighted"; } },
    h("option", { value: "weighted", selected: (e?.kind ?? "weighted") === "weighted" }, "Weighted"), h("option", { value: "bodyweight", selected: e?.kind === "bodyweight" }, "Bodyweight"));
  const archived = h("input", { type: "checkbox", class: "switch", checked: !!e?.isArchived, id: "archived" });
  return [
    card(h("label", { class: "field" }, "Name", name), h("label", { class: "field" }, "Type", kind), perArmRow,
      e && h("label", { class: "check", for: "archived" }, "Archived", archived)),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const n = name.value.trim();
      if (!n) { toast("Give the exercise a name."); name.focus(); return; }
      const target = e ?? (() => { const x = { id: uuid(), createdAt: nowRef(), isArchived: false }; db.exercises.push(x); return x; })();
      Object.assign(target, { name: n, kind: kind.value, perArm: kind.value === "weighted" && perArm.checked, isArchived: e ? archived.checked : false });
      changed(); popSheet();
    } }, "Save"),
  ];
}

// ============================================================ backup (Backup.swift)

function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function exportBackup() {
  db.exportedAt = nowRef();
  // The iPhone app ignores webHealth; restoring here brings the imported and typed health numbers back.
  const out = { ...db, sessions: [...db.sessions].sort((a, b) => a.date - b.date), webHealth: health, food,
                checkIns: [...db.checkIns].sort((a, b) => (a.day < b.day ? -1 : 1)).map(c => ({ ...c, sleepHours: health.manual[c.day]?.sleepHours ?? null })) };
  download(`strain-backup-${today()}.json`, JSON.stringify(out, null, 2), "application/json");
  meta.unexported = 0; meta.lastExport = Date.now(); meta.dismissedAt = Date.now();
  save(); refresh();
  toast("Backup saved. On iPhone it's in Files → Downloads.", 4000);
}
function exportCSV() {
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const field = v => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const sets = db.sessions.flatMap(s => s.sets.map(x => ({ x, s }))).sort((a, b) => a.x.createdAt - b.x.createdAt);
  const lines = ["session_date,session_id,exercise,type,per_arm,reps,weight_kg,note,set_time,session_minutes,effort",
    ...sets.map(({ x, s: ss }) => { const e = exById(x.exerciseID); return [iso(refToMs(ss.date)), ss.id, field(e?.name ?? ""), e?.kind ?? "", e?.perArm ? "yes" : "no",
      x.reps, x.weightKg, field(x.note), iso(refToMs(x.createdAt)), ss.durationMinutes ?? "", ss.effort ?? ""].join(","); })];
  download(`strain-sets-${today()}.csv`, lines.join("\n") + "\n", "text/csv");
}

/** Numbers with a dot and no thousands separator, for spreadsheets (HealthCSV in Backup.swift). */
const csvNum = (x, d = 2) => (finite(x) ? x.toFixed(d) : "");
function exportSleepCSV() {
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"), v = health.imported?.nightVitals ?? {};
  const lines = ["wake_day,fell_asleep,woke,asleep_hours,deep_hours,rem_hours,core_hours,unspecified_hours,awake_hours,quality_score,breaths_per_min,blood_oxygen_pct,wrist_temp_c",
    ...Object.entries(health.imported?.sleepNights ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, n]) => [day, iso(n.start), iso(n.end),
      csvNum(E.asleepHours(n)), ...["deep", "rem", "core", "unspecified", "awake"].map(k => csvNum(n.hours[k] ?? 0)),
      csvNum(E.sleepQuality(n, sleepTarget()).score, 0), csvNum(v[day]?.breathsPerMinute, 1), csvNum(v[day]?.oxygenPercent, 1), csvNum(v[day]?.wristTempC, 2)].join(","))];
  download(`strain-sleep-${today()}.csv`, lines.join("\n") + "\n", "text/csv");
}
function exportWorkoutsCSV() {
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const lines = ["start,type,minutes,active_kcal,avg_heart_rate,max_heart_rate,distance_km",
    ...[...workouts()].sort((a, b) => a.start - b.start).map(w => [iso(w.start), /,/.test(w.name) ? `"${w.name}"` : w.name, csvNum(w.durationMinutes, 1),
      csvNum(w.energyKcal, 0), csvNum(w.averageHeartRate, 0), csvNum(w.maxHeartRate, 0), csvNum(w.distanceKm, 2)].join(","))];
  download(`strain-workouts-${today()}.csv`, lines.join("\n") + "\n", "text/csv");
}

function validate(b) {
  if (!b || b.format !== "strain-backup" || b.version !== 1) throw new Error("This isn't a Strain backup, or it's from a newer version.");
  const isNum = v => typeof v === "number" && isFinite(v), isStr = v => typeof v === "string";
  const damaged = () => new Error("The backup file is damaged.");
  if (!Array.isArray(b.exercises) || !Array.isArray(b.sessions)) throw damaged();
  for (const e of b.exercises) if (!isStr(e.id) || !isStr(e.name) || !["weighted", "bodyweight"].includes(e.kind) || !isNum(e.createdAt)) throw damaged();
  const ids = new Set(b.exercises.map(e => e.id.toUpperCase()));
  for (const ss of b.sessions) {
    if (!isStr(ss.id) || !isNum(ss.date) || !Array.isArray(ss.sets)) throw damaged();
    for (const x of ss.sets) if (!isStr(x.id) || !ids.has(String(x.exerciseID).toUpperCase()) || !isNum(x.reps) || x.reps < 0 || !isNum(x.weightKg) || !isNum(x.createdAt))
      throw new Error("The backup file is damaged: a set refers to a missing exercise.");
  }
  const rating = v => Number.isInteger(v) && v >= 1 && v <= 5;
  for (const c of b.checkIns ?? []) if (!/^\d{4}-\d{2}-\d{2}$/.test(c?.day) || ![c.sleepQuality, c.energy, c.soreness].every(rating))
    throw new Error("The backup file is damaged: a check-in is out of range.");
}
const FIELDS = ["hrvMs", "restingHR", "sleepHours", "activeEnergyKcal", "heartRate"];
const cleanDays = d => Object.fromEntries(Object.entries(d ?? {}).filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k)).map(([k, v]) =>
  [k, Object.fromEntries(Object.entries(v ?? {}).filter(([f, x]) => FIELDS.includes(f) && typeof x === "number" && isFinite(x)))]));
const finite = v => typeof v === "number" && isFinite(v);

/** Merges b into db by id; an unknown exercise joins one with the same name and type. Returns entries added. */
function merge(b) {
  validate(b);
  const up = x => x.toUpperCase(), key = e => e.kind + "|" + e.name.trim().toLowerCase();
  let added = 0;
  const remap = {};
  for (const e of b.exercises) {
    let target = exById(up(e.id));
    if (!target) {
      const same = db.exercises.find(x => key(x) === key(e));
      if (same) { remap[up(e.id)] = same.id; continue; }
      target = { id: up(e.id) }; db.exercises.push(target); added++;
    }
    Object.assign(target, { name: e.name, kind: e.kind, perArm: !!e.perArm, isArchived: !!e.isArchived, createdAt: e.createdAt });
    remap[up(e.id)] = target.id;
  }
  for (const ss of b.sessions) {
    let session = db.sessions.find(x => x.id === up(ss.id));
    if (!session) { session = { id: up(ss.id), sets: [] }; db.sessions.push(session); added++; }
    Object.assign(session, { date: ss.date, durationMinutes: finite(ss.durationMinutes) ? ss.durationMinutes : null, effort: finite(ss.effort) ? ss.effort : null });
    for (const d of ss.sets) {
      for (const other of db.sessions) if (other !== session) other.sets = other.sets.filter(x => x.id !== up(d.id));   // a set moves with its session
      let set = session.sets.find(x => x.id === up(d.id));
      if (!set) { set = { id: up(d.id) }; session.sets.push(set); added++; }
      Object.assign(set, { exerciseID: remap[up(d.exerciseID)], reps: d.reps, weightKg: d.weightKg, note: typeof d.note === "string" ? d.note : "", createdAt: d.createdAt });
    }
  }
  if (finite(b.sleepTargetHours)) db.sleepTargetHours = b.sleepTargetHours;
  const wh = b.webHealth;
  // Old backups have no stages (undefined: the sleep card then asks for a new import).
  const cleanNights = n => n && typeof n === "object" ? Object.fromEntries(Object.entries(n)
    .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && finite(v?.start) && finite(v?.end) && v.hours && typeof v.hours === "object")
    .map(([k, v]) => [k, { start: v.start, end: v.end, hours: Object.fromEntries(E.SLEEP_STAGES.filter(st => finite(v.hours[st]) && v.hours[st] >= 0).map(st => [st, v.hours[st]])) }])) : undefined;
  if (wh?.imported?.days && finite(wh.imported.importedAt) && (!health.imported || wh.imported.importedAt > health.imported.importedAt)) {
    health.imported = { days: cleanDays(wh.imported.days), importedAt: wh.imported.importedAt,
      workouts: (Array.isArray(wh.imported.workouts) ? wh.imported.workouts : []).filter(w => typeof w?.name === "string" && finite(w.start) && finite(w.durationMinutes))
        .map(w => ({ id: String(w.id), name: w.name, start: w.start, durationMinutes: w.durationMinutes, energyKcal: finite(w.energyKcal) ? w.energyKcal : null,
                     averageHeartRate: finite(w.averageHeartRate) ? w.averageHeartRate : null, maxHeartRate: finite(w.maxHeartRate) ? w.maxHeartRate : null,
                     distanceKm: finite(w.distanceKm) ? w.distanceKm : null,
                     heartRates: Array.isArray(w.heartRates) ? w.heartRates.filter(p => Array.isArray(p) && finite(p[0]) && finite(p[1])).map(p => [p[0], p[1]]) : undefined })),
      sleepNights: cleanNights(wh.imported.sleepNights),
      nightVitals: Object.fromEntries(Object.entries(wh.imported.nightVitals ?? {}).filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k)).map(([k, v]) =>
        [k, Object.fromEntries(["breathsPerMinute", "oxygenPercent", "wristTempC"].filter(f => finite(v?.[f])).map(f => [f, v[f]]))])) };
  }
  if (wh?.manual) Object.assign(health.manual, cleanDays(wh.manual));
  added += mergeFood(b.food);
  for (const r of Array.isArray(b.routines) ? b.routines : []) {
    if (typeof r?.id !== "string" || typeof r.name !== "string" || !Array.isArray(r.exerciseIDs)) continue;
    const ids = r.exerciseIDs.map(x => remap[up(String(x))] ?? (exById(up(String(x))) ? up(String(x)) : null)).filter(Boolean);
    let target = routineById(up(r.id));
    if (!target) { target = { id: up(r.id) }; db.routines.push(target); added++; }
    Object.assign(target, { name: r.name, exerciseIDs: ids, createdAt: finite(r.createdAt) ? r.createdAt : nowRef() });
  }
  for (const c of b.checkIns ?? []) {
    const i = db.checkIns.findIndex(x => x.day === c.day);
    if (i < 0) added++;
    db.checkIns.splice(i < 0 ? db.checkIns.length : i, i < 0 ? 0 : 1, { day: c.day, sleepQuality: c.sleepQuality, energy: c.energy, soreness: c.soreness });
    if (finite(c.sleepHours) && c.sleepHours >= 0 && c.sleepHours <= 24 && health.manual[c.day]?.sleepHours == null) (health.manual[c.day] ??= {}).sleepHours = c.sleepHours;
  }
  return added;
}
$("backup-file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const before = JSON.stringify([db, health, food]);
  try {
    const added = merge(JSON.parse(await file.text()));
    changed(false);
    toast(`Restore complete. ${added} new ${added === 1 ? "entry" : "entries"} added; matching entries updated.`, 4000);
  } catch (err) {
    [db, health, food] = JSON.parse(before);                  // never keep a half-merged log
    toast(`Restore failed: ${err instanceof SyntaxError ? "this file isn't valid JSON." : err.message}`, 6000);
  }
};

async function shareLink() {
  const url = new URL("./", location.href).href;
  try {
    if (navigator.share) await navigator.share({ title: "Strain", text: "Strain: a free, private training app. Open the link to start using it in your browser.", url });
    else { await navigator.clipboard.writeText(url); toast("Link copied."); }
  } catch (err) { if (err?.name !== "AbortError") toast(url, 6000); }
}

// ============================================================ Food (Strain/Food/*.swift): calorie tracker

const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snacks", "Snacks"]];
const MEAL_NAME = Object.fromEntries(MEALS), MEAL_GLYPH = { breakfast: "☀", lunch: "◐", dinner: "☾", snacks: "◇" };
/** Used, and labelled as such, until you type your own targets. */
const PLACEHOLDER = { kcal: 2000, proteinG: 120, carbsG: 220, fatG: 65 };
const MACROS = [["Protein", "proteinG"], ["Carbs", "carbsG"], ["Fat", "fatG"]];
const FOOD_SOURCE = "Food database: Australian Food Composition Database – Release 3 (December 2025) and AUSNUT 2023 food measures. © Food Standards Australia New Zealand, used under CC BY 4.0. Energy converted from kJ. FSANZ does not endorse Strain.";
let foodView = "today", foodDay = null, foodMonth = null;
const foodDayKey = () => foodDay ?? today();

const kj = () => food.energyUnit === "kJ";
const energyUnitName = () => (kj() ? "kJ" : "kcal");
const energyNum = kcal => Math.round(kj() ? kcal * E.KJ_PER_KCAL : kcal).toLocaleString();
const energyText = kcal => `${energyNum(kcal)} ${energyUnitName()}`;
const targetOf = k => food.targets[k] ?? PLACEHOLDER[k];
const entriesOn = day => food.entries.filter(e => e.day === day);
const sumOf = (list, k) => list.reduce((a, e) => a + (e[k] ?? 0), 0);
const healthWorkoutsOn = day => workouts().filter(w => E.dayKey(new Date(w.start)) === day);
const exerciseKcalOn = day => sumOf(food.exercise.filter(x => x.day === day), "kcal") + sumOf(healthWorkoutsOn(day), "energyKcal");
const heightText = cm => {
  if (unit() === "kg") return `${Math.round(cm)} cm`;
  const inch = Math.round(cm / 2.54);
  return `${Math.floor(inch / 12)} ft ${inch % 12} in`;
};
/** "1 medium banana (127 g)", "2 × 1 slice (60 g)" or "150 g". */
function portionText(e) {
  if (!e.per100) return null;
  const total = `${Math.round(e.qty * e.portionAmount).toLocaleString()} ${e.unit === "ml" ? "mL" : "g"}`;
  if (!e.portion) return total;
  return `${e.qty === 1 ? "" : `${+e.qty.toFixed(2)} × `}${e.portion} (${total})`;
}
const numberOrNull = v => (String(v ?? "").trim() === "" ? null : Number(v));

// ---------------------------------------------------------------- first use: weight and height

function profileFields(p) {
  const totalIn = p ? Math.round(p.heightCm / 2.54) : null;
  return h("div", { class: "stack", style: "gap:10px" },
    h("label", { class: "field" }, `Weight (${unit()})`,
      h("input", { id: "pf-weight", type: "number", inputmode: "decimal", min: 0, step: "0.1", value: p ? +toUnit(p.startWeightKg).toFixed(1) : "" })),
    unit() === "lb"
      ? h("div", { class: "grid2", style: "gap:10px" },
          h("label", { class: "field" }, "Height (feet)", h("input", { id: "pf-ft", type: "number", inputmode: "numeric", min: 0, step: 1, value: p ? Math.floor(totalIn / 12) : "" })),
          h("label", { class: "field" }, "and inches", h("input", { id: "pf-in", type: "number", inputmode: "decimal", min: 0, max: 11.5, step: "0.5", value: p ? totalIn % 12 : "" })))
      : h("label", { class: "field" }, "Height (cm)", h("input", { id: "pf-cm", type: "number", inputmode: "decimal", min: 0, step: "0.5", value: p ? Math.round(p.heightCm) : "" })),
    h("p", { id: "pf-error", class: "caption", role: "alert", style: "color:var(--low)" }));
}
/** Reads the weight and height fields: { startWeightKg, heightCm }, or null after saying what's wrong. */
function readProfile() {
  const n = id => { const v = $(id)?.value.trim(); return v ? Number(v) : NaN; };
  const weightKg = fromUnit(n("pf-weight"));
  let heightCm = n("pf-cm");
  if (unit() === "lb") {
    const inch = $("pf-in").value.trim() ? n("pf-in") : 0;
    heightCm = inch >= 0 && inch < 12 ? (n("pf-ft") * 12 + inch) * 2.54 : NaN;
  }
  const problem = E.checkProfile(weightKg, heightCm);
  if (!problem) return { startWeightKg: weightKg, heightCm };
  const [lo, hi] = problem === "weight" ? E.WEIGHT_RANGE_KG : E.HEIGHT_RANGE_CM;
  $("pf-error").textContent = problem === "weight"
    ? `Enter your weight as a number between ${Math.round(toUnit(lo))} and ${Math.round(toUnit(hi))} ${unit()}.`
    : `Enter your height${unit() === "lb" ? " in feet and inches" : " in cm"}, between ${heightText(lo)} and ${heightText(hi)}.`;
  $(problem === "weight" ? "pf-weight" : unit() === "lb" ? "pf-ft" : "pf-cm").focus();
  return null;
}
function foodSetup() {
  return card(header("Set up food tracking", { color: "energy", glyph: "🍽" }),
    h("p", null, "First, your weight and height. Strain asks only once; you can change them any time in Food settings."),
    profileFields(null),
    caption("Your weight starts your weight trend, and with your height gives your body mass index (BMI). Both stay in this browser."),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const p = readProfile();
      if (!p) return;
      food.profile = { ...p, setAt: nowRef() };
      if (!food.weighIns.some(w => w.day === today())) food.weighIns.push({ day: today(), kg: p.startWeightKg });
      changed(); toast("Saved. Add what you eat with the + buttons.");
    } }, "Save and start"));
}

// ---------------------------------------------------------------- the Food tab

function renderFood() {
  if (!food.profile) return foodSetup();
  return [
    segmented([["today", "Today"], ["history", "History"], ["progress", "Progress"]], foodView, v => { foodView = v; refresh(); }, "Show"),
    foodView === "history" ? foodHistory() : foodView === "progress" ? foodProgress() : foodToday(),
    h("button", { class: "btn wide", type: "button", onclick: () => openSheet("Food settings", foodSettings) }, "Food settings"),
  ];
}

function foodToday() {
  const day = foodDayKey(), list = entriesOn(day), eaten = sumOf(list, "kcal"), exercise = exerciseKcalOn(day);
  const budget = targetOf("kcal") + (food.exerciseInBudget ? exercise : 0), left = E.remaining(targetOf("kcal"), eaten, exercise, food.exerciseInBudget);
  const isToday = day === today();
  const status = !list.length ? "Nothing logged yet" : left >= 0 ? "On track" : `Over by ${energyText(-left)}`;
  return [
    h("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" },
      h("button", { class: "btn round", type: "button", "aria-label": "Previous day", onclick: () => { foodDay = E.shiftKey(day, -1); refresh(); } }, "‹"),
      h("b", { "aria-live": "polite" }, isToday ? "Today" : day === E.shiftKey(today(), -1) ? "Yesterday" : dayText(day)),
      h("button", { class: "btn round", type: "button", "aria-label": "Next day", disabled: isToday,
                    onclick: () => { foodDay = E.shiftKey(day, 1) >= today() ? null : E.shiftKey(day, 1); refresh(); } }, "›")),
    card(
      h("div", { class: "stack", style: "gap:8px;align-items:center;text-align:center" },
        ring(Math.min(1, eaten / budget), left >= 0 ? "energy" : "low", 190, 9,
          [h("b", { class: "big" }, energyNum(Math.abs(left))), h("small", null, `${energyUnitName()} ${left >= 0 ? "left" : "over"}`)]),
        h("p", { class: "caption" }, `${status} · ${energyNum(eaten)} of ${energyText(budget)} eaten`)),
      h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" },
        MACROS.map(([name, k]) => tile(name, `${Math.round(sumOf(list, k))} g`, `of ${Math.round(targetOf(k))} g`))),
      food.exerciseInBudget && exercise > 0 && caption(`Your budget includes ${energyText(exercise)} of exercise.`),
      food.targets.kcal == null && h("button", { class: "item", type: "button", onclick: () => openSheet("Daily targets", targetsSheet) },
        h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, "Set your daily targets"), h("small", null, `Using ${energyText(PLACEHOLDER.kcal)} for now`)),
        h("span", { class: "chev", "aria-hidden": "true" }, "›"))),
    h("h2", { class: "section-title" }, `Meals · ${energyText(eaten)}`),
    MEALS.map(([m, name]) => mealCard(day, m, name, list.filter(e => e.meal === m))),
    exerciseCard(day, exercise),
    weightCard(day),
  ];
}

function mealCard(day, meal, name, items) {
  return card(header(name, { color: "energy", glyph: MEAL_GLYPH[meal], trailing: items.length ? energyText(sumOf(items, "kcal")) : null }),
    items.length
      ? h("div", { class: "list" }, items.map(e => h("button", { class: "item", type: "button", "aria-label": `${e.name}, ${energyText(e.kcal)}. Edit`, onclick: () => editEntry(e) },
          h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, e.name), portionText(e) && h("small", null, portionText(e))),
          h("span", { style: "font-variant-numeric:tabular-nums" }, energyText(e.kcal)))))
      : caption("Nothing logged yet"),
    h("button", { class: "btn", type: "button", "aria-label": `Add to ${name}`, onclick: () => openAdd(meal, day) }, "+ Add"));
}
const editEntry = e => (resetFoodForms(), loadFoodDB(), e.per100 ? openSheet("Edit", () => amountSheet({ entry: e })) : openSheet("Quick add", () => quickAddSheet({ entry: e })));

function exerciseCard(day, total) {
  const ws = healthWorkoutsOn(day), xs = food.exercise.filter(x => x.day === day);
  const line = (name, detail, kcal) => [h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, name), detail && h("small", null, detail)),
                                        h("span", { style: "font-variant-numeric:tabular-nums" }, kcal != null ? energyText(kcal) : "—")];
  return card(header("Exercise", { color: "recovery", glyph: "🏃", trailing: total ? energyText(total) : null }),
    ws.length + xs.length
      ? h("div", { class: "list" },
          ws.map(w => h("div", { class: "item", style: "cursor:default" }, line(w.name, `${durationText(w.durationMinutes)} · from Apple Health`, w.energyKcal))),
          xs.map(x => h("button", { class: "item", type: "button", onclick: () => openSheet("Exercise", () => exerciseSheet(day, x)) },
            line(x.name, x.minutes > 0 && durationText(x.minutes), x.kcal))))
      : caption("Nothing logged yet"),
    caption(food.exerciseInBudget ? "Added to your budget. Change this in Food settings." : "Separate from your budget. Change this in Food settings."),
    h("button", { class: "btn", type: "button", onclick: () => openSheet("Log exercise", () => exerciseSheet(day, null)) }, "+ Log exercise"));
}

function weightCard(day) {
  const w = food.weighIns.find(x => x.day === day);
  return card(header("Weight", { color: "rest", glyph: "⚖", trailing: w ? kgText(w.kg) : null }),
    caption(w ? `Weighed in ${day === today() ? "today" : dayText(day)}.` : "No weigh-in. Weighing in most mornings gives a steady trend."),
    h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight", () => weightSheet(day)) }, w ? "Change weight" : "Log weight"));
}

function weightSheet(day) {
  const w = food.weighIns.find(x => x.day === day), [lo, hi] = E.WEIGHT_RANGE_KG;
  return [
    h("label", { class: "field" }, `Weight on ${dayText(day)} (${unit()})`,
      h("input", { id: "wi", type: "number", inputmode: "decimal", step: "0.1", value: w ? +toUnit(w.kg).toFixed(1) : "" })),
    h("p", { id: "wi-error", class: "caption", role: "alert", style: "color:var(--low)" }),
    h("div", { class: "row" },
      w && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.weighIns = food.weighIns.filter(x => x !== w); popSheet(); changed();
        undoable("Weigh-in deleted.", () => food.weighIns.push(w));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const kg = fromUnit(numberOrNull($("wi").value) ?? NaN);
        if (!(kg >= lo && kg <= hi)) { $("wi-error").textContent = `Enter a number between ${Math.round(toUnit(lo))} and ${Math.round(toUnit(hi))} ${unit()}.`; return; }
        if (w) w.kg = kg; else food.weighIns.push({ day, kg });
        popSheet(); changed();
      } }, "Save")),
  ];
}

function exerciseSheet(day, x) {
  return [
    h("label", { class: "field" }, "What", h("input", { id: "xn", type: "text", maxlength: 60, placeholder: "e.g. Swim", value: x?.name ?? "" })),
    h("div", { class: "grid2", style: "gap:10px" },
      h("label", { class: "field" }, `Energy burned (${energyUnitName()})`, h("input", { id: "xk", type: "number", inputmode: "numeric", min: 0, value: x ? Math.round(kj() ? x.kcal * E.KJ_PER_KCAL : x.kcal) : "" })),
      h("label", { class: "field" }, "Minutes (optional)", h("input", { id: "xm", type: "number", inputmode: "numeric", min: 0, value: x?.minutes ?? "" }))),
    caption("Use the number from your watch or the machine. Workouts in your Apple Health import are listed already; don't add them twice."),
    h("p", { id: "x-error", class: "caption", role: "alert", style: "color:var(--low)" }),
    h("div", { class: "row" },
      x && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.exercise = food.exercise.filter(y => y !== x); popSheet(); changed();
        undoable(`Deleted ${x.name}.`, () => food.exercise.push(x));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const name = $("xn").value.trim(), energy = numberOrNull($("xk").value), minutes = numberOrNull($("xm").value);
        const kcal = energy != null && kj() ? energy / E.KJ_PER_KCAL : energy;
        if (!name || !(kcal > 0 && kcal <= 5000) || (minutes != null && !(minutes > 0 && minutes <= 1440))) {
          $("x-error").textContent = "Give it a name and the energy burned (up to 5,000 kcal); minutes, if you add them, between 1 and 1,440."; return;
        }
        const data = { name, kcal, minutes };
        if (x) Object.assign(x, data); else food.exercise.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        popSheet(); changed();
      } }, x ? "Save" : "Log exercise")),
  ];
}

// ---------------------------------------------------------------- adding food

let addState = null, foodDB = null, foodDBState = "idle";
function loadFoodDB() {
  if (foodDBState !== "idle") return;
  foodDBState = "loading";
  fetch("foods.json").then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(d => {
      foodDB = d.foods.map(([key, name, unit, kcal, proteinG, carbsG, fatG, portions]) =>
        ({ key, name, unit, per100: { kcal, proteinG, carbsG, fatG }, portions, lower: name.toLowerCase() }));
      foodDBState = "ready";
    })
    .catch(() => { foodDBState = "idle"; foodDB = null; addState && (addState.dbFailed = true); })
    .finally(() => {
      if ($("add-results")) $("add-results").replaceChildren(h("div", { class: "stack" }, addResults()));   // keeps focus in the search box
      else if ($("sheet").open) drawSheet();
    });
}
const resetFoodForms = () => { amountSheet.state = quickAddSheet.state = foodEditor.state = null; };
function openAdd(meal, day) {
  resetFoodForms();
  addState = { meal, day, search: "", filter: "all" };
  loadFoodDB();
  openSheet("Add food", addSheet);
}
const fromMyFood = f => ({ name: f.name, unit: f.unit, per100: f.per100, source: `food:${f.id}`,
                           portions: f.servingAmount ? [[`1 ${f.servingName || "serving"}`, f.servingAmount]] : [] });
const fromDB = d => ({ name: d.name, unit: d.unit, per100: d.per100, portions: d.portions, source: `afcd:${d.key}` });
/** What an entry was logged from: your saved food or the database item if it's still there, else the entry's own copy. */
function candidateFromEntry(e) {
  const [kind, id] = (e.source ?? ":").split(/:(.*)/s);
  const mine = kind === "food" && food.foods.find(f => f.id === id);
  if (mine) return fromMyFood(mine);
  const d = kind === "afcd" && foodDB?.find(x => x.key === id);
  if (d) return fromDB(d);
  return { name: e.name, unit: e.unit, per100: e.per100, source: e.source, portions: e.portion ? [[e.portion, e.portionAmount]] : [] };
}

function addSheet() {
  const st = addState;
  return [
    segmented(MEALS, st.meal, v => { st.meal = v; replaceSheet(addSheet); }, "Meal"),
    h("input", { type: "search", placeholder: "Search foods", "aria-label": "Search foods", value: st.search, enterkeyhint: "search",
                 oninput: e => { st.search = e.target.value; $("add-results").replaceChildren(h("div", { class: "stack" }, addResults())); } }),
    segmented([["all", "All"], ["mine", "My Foods"], ["db", "Database"]], st.filter, v => { st.filter = v; replaceSheet(addSheet); }, "Search in"),
    h("div", { id: "add-results" }, h("div", { class: "stack" }, addResults())),
  ];
}
function addResults() {
  const st = addState, words = st.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rowFor = c => h("button", { class: "item", type: "button", onclick: () => openSheet(c.name, () => amountSheet({ cand: c, meal: st.meal, day: st.day })) },
    h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, c.name), h("small", null, `${energyText(c.per100.kcal)} per 100 ${c.unit === "ml" ? "mL" : "g"}`)),
    h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  const listCard = cands => card(h("div", { class: "list" }, cands.map(rowFor)));
  const action = (glyph, title, detail, onclick) => h("button", { class: "item", type: "button", onclick },
    h("span", { class: "chip-icon", style: "--c:var(--energy)", "aria-hidden": "true" }, glyph),
    h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, title), h("small", null, detail)), h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  const actions = card(h("div", { class: "list" },
    action("⚡", "Quick add", "Just an energy number", () => openSheet("Quick add", () => quickAddSheet({ meal: st.meal, day: st.day }))),
    action("✎", "Create a food", "From a label, saved to My Foods", () => openSheet("New food", () => foodEditor({ thenLog: true }))),
    action("▥", "Scan a barcode", "Finds foods you've saved with their barcode", () => openSheet("Scan a barcode", scanSheet))));
  const dbNote = st.dbFailed ? caption("The food database couldn't load. Connect to the internet once and it's kept for offline use.")
    : foodDBState === "loading" ? caption("Loading the food database…") : null;
  const mineSorted = [...food.foods].sort((a, b) => a.name.localeCompare(b.name));

  if (!words.length) {
    if (st.filter === "db") return [dbNote, caption(`Search ${(foodDB?.length ?? 1588).toLocaleString()} foods from the Australian Food Composition Database. Values are per 100 g, or per 100 mL for drinks.`), caption(FOOD_SOURCE)];
    if (st.filter === "mine") return [actions, mineSorted.length ? listCard(mineSorted.map(fromMyFood)) : caption("No saved foods yet. Create one from a nutrition label.")];
    const logged = food.entries.filter(e => e.per100).sort((a, b) => b.createdAt - a.createdAt);
    const keyOf = e => e.source ?? e.name, seen = new Set(), recent = [];
    for (const e of logged) if (!seen.has(keyOf(e)) && recent.length < 5) { seen.add(keyOf(e)); recent.push(e); }
    const counts = new Map();
    for (const e of logged) counts.set(keyOf(e), { e, n: (counts.get(keyOf(e))?.n ?? 0) + 1 });
    const frequent = [...counts.values()].filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 5).map(x => x.e);
    return [actions,
      recent.length > 0 && [h("h3", null, "Recent"), listCard(recent.map(candidateFromEntry))],
      frequent.length > 0 && [h("h3", null, "Frequent"), listCard(frequent.map(candidateFromEntry))]];
  }
  const match = lower => words.every(w => lower.includes(w));
  const mine = st.filter === "db" ? [] : mineSorted.filter(f => match(f.name.toLowerCase())).map(fromMyFood);
  const fromDb = st.filter === "mine" || !foodDB ? [] : foodDB.filter(d => match(d.lower))
    .sort((a, b) => (b.lower.startsWith(words[0]) - a.lower.startsWith(words[0])) || a.name.length - b.name.length).slice(0, 40).map(fromDB);
  return [
    mine.length > 0 && [h("h3", null, "My Foods"), listCard(mine)],
    fromDb.length > 0 && [h("h3", null, "Database"), listCard(fromDb)],
    st.filter !== "mine" && dbNote,
    !mine.length && !fromDb.length && foodDBState !== "loading" && [caption(`No foods match "${st.search.trim()}".`), actions],
  ];
}

/** How much of a food: a portion (from the database or your serving) or plain grams / millilitres. */
function amountSheet({ cand, entry, meal, day }) {
  const c = entry ? candidateFromEntry(entry) : cand, u = c.unit === "ml" ? "mL" : "g";
  const options = [[u, 1], ...c.portions];
  if (entry?.portion && !options.some(o => o[0] === entry.portion)) options.push([entry.portion, entry.portionAmount]);
  const key = entry ? entry.id : `${c.source}|${c.name}`;
  if (amountSheet.state?.key !== key) {
    const medium = options.find(o => /\bmedium\b/.test(o[0])), first = medium ?? options[1];
    const label = entry ? entry.portion : first?.[0] ?? null;   // null: plain grams or millilitres
    amountSheet.state = { key, label, qty: entry ? entry.qty : label ? 1 : 100, meal: entry?.meal ?? meal };
  }
  const st = amountSheet.state;
  st.portion = Math.max(0, st.label ? options.findIndex(o => o[0] === st.label) : 0);   // by name: the list grows when the database loads
  const calc = () => {
    const amount = st.qty * options[st.portion][1], part = k => (c.per100[k] == null ? null : E.scaled(c.per100[k], amount));
    return { amount, kcal: part("kcal"), proteinG: part("proteinG"), carbsG: part("carbsG"), fatG: part("fatG") };
  };
  const preview = () => {
    const v = calc();
    return st.qty > 0 ? [h("b", { class: "big" }, energyText(v.kcal)),
      h("small", null, `${Math.round(v.amount).toLocaleString()} ${u} · ` + MACROS.map(([n, k]) => `${n.toLowerCase()} ${v[k] == null ? "—" : `${Math.round(v[k])} g`}`).join(" · "))]
      : caption("Enter an amount above 0.");
  };
  const redrawPreview = () => $("amt-preview").replaceChildren(...[preview()].flat());
  return [
    caption(`${energyText(c.per100.kcal)} per 100 ${u}${c.source?.startsWith("afcd:") ? " · Australian Food Composition Database" : ""}`),
    h("div", { class: "grid2", style: "gap:10px" },
      h("label", { class: "field" }, "Amount", h("input", { type: "number", inputmode: "decimal", min: 0, step: st.portion ? "0.25" : "1", value: st.qty,
        oninput: e => { st.qty = Number(e.target.value) || 0; redrawPreview(); } })),
      h("label", { class: "field" }, "Unit", h("select", { onchange: e => {
        const was = options[st.portion][1];
        st.portion = +e.target.value; st.label = st.portion ? options[st.portion][0] : null;
        st.qty = st.portion ? 1 : Math.round(st.qty * was) || 100;   // a portion means one of it; grams keep the weight you had
        replaceSheet(() => amountSheet({ cand, entry, meal, day }));
      } }, options.map(([label, amount], i) => h("option", { value: i, selected: i === st.portion }, i ? `${label} (${Math.round(amount)} ${u})` : label))))),
    h("div", { id: "amt-preview", class: "stack", style: "gap:2px" }, preview()),
    segmented(MEALS, st.meal, v => { st.meal = v; replaceSheet(() => amountSheet({ cand, entry, meal, day })); }, "Meal"),
    h("div", { class: "row" },
      entry && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.entries = food.entries.filter(x => x !== entry); amountSheet.state = null; $("sheet").close(); changed();
        undoable(`Deleted ${entry.name}.`, () => food.entries.push(entry));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const v = calc();
        if (!(st.qty > 0) || v.amount > 10000) { toast("Enter an amount above 0 (at most 10 kg)."); return; }
        const data = { meal: st.meal, name: c.name, unit: c.unit, per100: c.per100, qty: st.qty, portion: st.portion ? options[st.portion][0] : null,
                       portionAmount: options[st.portion][1], kcal: v.kcal, proteinG: v.proteinG, carbsG: v.carbsG, fatG: v.fatG, source: c.source ?? null };
        if (entry) Object.assign(entry, data); else food.entries.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        amountSheet.state = null; $("sheet").close(); changed();
        toast(entry ? "Saved." : `Added ${c.name} to ${MEAL_NAME[st.meal].toLowerCase()}.`);
      } }, entry ? "Save" : `Add to ${MEAL_NAME[st.meal].toLowerCase()}`)),
  ];
}

/** An energy number with optional macros, for food without a label. */
function quickAddSheet({ entry, meal, day }) {
  const key = entry?.id ?? "new";
  if (quickAddSheet.state?.key !== key) quickAddSheet.state = { key, meal: entry?.meal ?? meal, unit: food.energyUnit,
    energy: entry ? Math.round(kj() ? entry.kcal * E.KJ_PER_KCAL : entry.kcal) : "", name: entry?.name === "Quick add" ? "" : entry?.name ?? "",
    proteinG: entry?.proteinG ?? "", carbsG: entry?.carbsG ?? "", fatG: entry?.fatG ?? "" };
  const st = quickAddSheet.state, redraw = () => replaceSheet(() => quickAddSheet({ entry, meal, day }));
  const field = (label, k, mode = "decimal") => h("label", { class: "field" }, label,
    h("input", { type: k === "name" ? "text" : "number", inputmode: k === "name" ? null : mode, min: 0, value: st[k], maxlength: 60, placeholder: k === "name" ? "e.g. Café muffin" : null,
                 oninput: e => { st[k] = e.target.value; } }));
  return [
    h("div", { class: "row", style: "flex-wrap:nowrap;align-items:end" },
      h("div", { style: "flex:1" }, field("Energy", "energy", "numeric")),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], st.unit, v => { st.unit = v; redraw(); }, "Energy unit")),
    field("Name (optional)", "name"),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => field(`${n} (g)`, k))),
    segmented(MEALS, st.meal, v => { st.meal = v; redraw(); }, "Meal"),
    h("div", { class: "row" },
      entry && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.entries = food.entries.filter(x => x !== entry); quickAddSheet.state = null; $("sheet").close(); changed();
        undoable(`Deleted ${entry.name}.`, () => food.entries.push(entry));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const energy = numberOrNull(st.energy), kcal = energy != null && st.unit === "kJ" ? energy / E.KJ_PER_KCAL : energy;
        const macros = Object.fromEntries(MACROS.map(([, k]) => [k, numberOrNull(st[k])]));
        if (!(kcal >= 0 && kcal <= 10000) || Object.values(macros).some(v => v != null && !(v >= 0 && v <= 1000))) {
          toast("Enter the energy (up to 10,000 kcal) and, if you like, protein, carbs and fat in grams."); return;
        }
        const data = { meal: st.meal, name: st.name.trim() || "Quick add", kcal, ...macros, per100: null, source: null };
        if (entry) Object.assign(entry, data); else food.entries.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        quickAddSheet.state = null; $("sheet").close(); changed();
        toast(entry ? "Saved." : `Added to ${MEAL_NAME[st.meal].toLowerCase()}.`);
      } }, entry ? "Save" : `Log to ${MEAL_NAME[st.meal].toLowerCase()}`)),
  ];
}

/** A food from a nutrition label, saved to My Foods. thenLog: open the amount sheet after saving. */
function foodEditor({ food: f = null, thenLog = false, barcode = "" } = {}) {
  const key = f?.id ?? `new|${barcode}`;
  if (foodEditor.state?.key !== key) foodEditor.state = f
    ? { key, name: f.name, basis: "100", unit: f.unit, servingAmount: f.servingAmount ?? "", servingName: f.servingName ?? "", energyUnit: food.energyUnit,
        energy: +(kj() ? f.per100.kcal * E.KJ_PER_KCAL : f.per100.kcal).toFixed(1), proteinG: f.per100.proteinG ?? "", carbsG: f.per100.carbsG ?? "", fatG: f.per100.fatG ?? "", barcode: f.barcode ?? "" }
    : { key, name: "", basis: "100", unit: "g", servingAmount: "", servingName: "", energyUnit: food.energyUnit, energy: "", proteinG: "", carbsG: "", fatG: "", barcode };
  const st = foodEditor.state, redraw = () => replaceSheet(() => foodEditor({ food: f, thenLog, barcode }));
  const u = st.unit === "ml" ? "mL" : "g", per = st.basis === "100" ? `per 100 ${u}` : "per serving";
  const input = (label, k, props = {}) => h("label", { class: "field" }, label,
    h("input", { type: "number", inputmode: "decimal", min: 0, value: st[k], oninput: e => { st[k] = e.target.value; }, ...props }));
  return [
    h("label", { class: "field" }, "Name", h("input", { type: "text", maxlength: 80, placeholder: "e.g. Rolled oats", value: st.name, oninput: e => { st.name = e.target.value; } })),
    h("div", { class: "row", style: "flex-wrap:nowrap" },
      h("div", { style: "flex:1" }, segmented([["100", `Per 100 ${u}`], ["serving", "Per serving"]], st.basis, v => { st.basis = v; redraw(); }, "Label values are")),
      segmented([["g", "g"], ["ml", "mL"]], st.unit, v => { st.unit = v; redraw(); }, "Unit")),
    h("div", { class: "grid2", style: "gap:10px" },
      input(`Serving size (${u})${st.basis === "100" ? ", optional" : ""}`, "servingAmount"),
      h("label", { class: "field" }, "Serving name (optional)", h("input", { type: "text", maxlength: 30, placeholder: "slice, cup", value: st.servingName, oninput: e => { st.servingName = e.target.value; } }))),
    h("div", { class: "row", style: "flex-wrap:nowrap;align-items:end" },
      h("div", { style: "flex:1" }, input(`Energy ${per}`, "energy")),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], st.energyUnit, v => { st.energyUnit = v; redraw(); }, "Energy unit")),
    caption("Australian labels list kJ. Switch to kJ to type it straight in."),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => input(`${n} (g)`, k))),
    h("label", { class: "field" }, "Barcode (optional)", h("input", { type: "text", inputmode: "numeric", maxlength: 20, value: st.barcode, oninput: e => { st.barcode = e.target.value; } })),
    h("div", { class: "row" },
      f && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.foods = food.foods.filter(x => x !== f); foodEditor.state = null; popSheet(); changed();
        undoable(`Deleted ${f.name}. Meals you logged with it stay.`, () => food.foods.push(f));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const serving = numberOrNull(st.servingAmount), energy = numberOrNull(st.energy), code = st.barcode.replace(/\D/g, "");
        const macros = MACROS.map(([, k]) => numberOrNull(st[k]));
        const problem = !st.name.trim() ? "Give the food a name."
          : serving != null && !(serving > 0 && serving <= 5000) ? `Serving size must be between 1 and 5,000 ${u}.`
          : st.basis === "serving" && serving == null ? "Enter the serving size the label values are for."
          : !(energy >= 0 && energy <= (st.energyUnit === "kJ" ? 4000 : 1000) * (st.basis === "serving" ? serving / 100 : 1)) ? "Enter the energy from the label (at most 1,000 kcal per 100 g)."
          : macros.some(v => v != null && !(v >= 0 && v <= 100 * (st.basis === "serving" ? serving / 100 : 1))) ? "Protein, carbs and fat can't be more than the food itself weighs."
          : code && food.foods.some(x => x !== f && x.barcode === code) ? "Another of your foods has this barcode." : null;
        if (problem) { toast(problem, 4000); return; }
        const toPer100 = v => (v == null ? null : st.basis === "serving" ? v * 100 / serving : v);
        const kcal = toPer100(st.energyUnit === "kJ" ? energy / E.KJ_PER_KCAL : energy);
        const data = { name: st.name.trim(), unit: st.unit, servingAmount: serving, servingName: st.servingName.trim() || null, barcode: code || null,
                       per100: { kcal, proteinG: toPer100(macros[0]), carbsG: toPer100(macros[1]), fatG: toPer100(macros[2]) } };
        foodEditor.state = null;
        if (f) { Object.assign(f, data); popSheet(); changed(false); toast("Saved."); return; }
        const made = { id: uuid(), createdAt: nowRef(), ...data };
        food.foods.push(made); changed();
        if (thenLog && addState) replaceSheet(() => amountSheet({ cand: fromMyFood(made), meal: addState.meal, day: addState.day }), made.name);
        else { popSheet(); toast(`Saved ${made.name} to My Foods.`); }
      } }, f ? "Save" : thenLog ? "Save and log" : "Save food")),
  ];
}

/** Matches barcodes against your own foods only: nothing is looked up online. */
function scanSheet() {
  const find = raw => {
    const code = String(raw).replace(/\D/g, ""), f = code && food.foods.find(x => x.barcode === code);
    if (f) { replaceSheet(() => amountSheet({ cand: fromMyFood(f), meal: addState?.meal ?? "snacks", day: addState?.day ?? today() }), f.name); return; }
    toast(code ? "Not in your foods yet. Add it once from the label and later scans find it." : "Type the numbers under the barcode.", 4000);
    if (code) replaceSheet(() => foodEditor({ thenLog: true, barcode: code }), "New food");
  };
  const canScan = "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
  const video = canScan && h("video", { muted: true, playsinline: true, "aria-label": "Camera view for scanning" });
  if (video) startScanner(video, find);
  return [
    video ? h("div", { class: "scan" }, video) : caption("This browser can't read barcodes with the camera (Safari can't yet). Type the numbers under the barcode instead."),
    h("label", { class: "field" }, "Barcode number", h("input", { id: "bc", type: "text", inputmode: "numeric", maxlength: 20, enterkeyhint: "search",
      onkeydown: e => { if (e.key === "Enter") find(e.target.value); } })),
    h("button", { class: "btn primary wide", type: "button", onclick: () => find($("bc").value) }, "Find"),
    caption("Scanning matches barcodes you've saved on your own foods. Strain doesn't look products up online."),
  ];
}
async function startScanner(video, found) {
  let stream;
  try {
    const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream; await video.play();
    while (video.isConnected) {
      const codes = await detector.detect(video).catch(() => []);
      if (codes.length) { found(codes[0].rawValue); break; }
      await new Promise(r => setTimeout(r, 250));
    }
  } catch {
    if (video.isConnected) video.replaceWith(caption("The camera isn't available. Allow camera access for this site, or type the number."));
  } finally { stream?.getTracks().forEach(t => t.stop()); }
}

// ---------------------------------------------------------------- History and Progress

function foodHistory() {
  const month = foodMonth ?? today().slice(0, 7), [y, m] = month.split("-").map(Number);
  const keys = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const byDay = {};
  for (const e of food.entries) if (e.day.startsWith(month)) byDay[e.day] = (byDay[e.day] ?? 0) + e.kcal;
  const logged = Object.keys(byDay), lead = (E.keyToDate(keys[0]).getDay() - firstWeekday % 7 + 7) % 7;
  const shift = n => { const d = new Date(y, m - 1 + n, 1); foodMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; refresh(); };
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + (firstWeekday - 1 + i) % 7).toLocaleDateString(undefined, { weekday: "narrow" }));   // 1 Jan 2024 was a Monday
  return [
    card(
      h("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" },
        h("button", { class: "btn round", type: "button", "aria-label": "Previous month", onclick: () => shift(-1) }, "‹"),
        h("b", null, E.keyToDate(keys[0]).toLocaleDateString(undefined, { month: "long", year: "numeric" })),
        h("button", { class: "btn round", type: "button", "aria-label": "Next month", disabled: month >= today().slice(0, 7), onclick: () => shift(1) }, "›")),
      h("div", { class: "month" },
        weekdays.map(d => h("small", { class: "wd", "aria-hidden": "true" }, d)),
        Array.from({ length: lead }, () => h("span")),
        keys.map(k => h("button", { type: "button", disabled: k > today(), class: [byDay[k] != null && "logged", k === today() && "today"].filter(Boolean).join(" "),
            "aria-label": `${dayText(k)}: ${byDay[k] != null ? energyText(byDay[k]) : "nothing logged"}`,
            onclick: () => { foodDay = k === today() ? null : k; foodView = "today"; refresh(); } },
          h("b", null, String(+k.slice(8))), h("small", null, byDay[k] != null ? energyNum(byDay[k]) : "·"))))),
    h("div", { class: "grid2" },
      card(h("b", { class: "big" }, String(logged.length)), caption("Days logged")),
      card(h("b", { class: "big" }, logged.length ? energyText(sumOf(Object.values(byDay).map(kcal => ({ kcal })), "kcal") / logged.length) : "—"), caption("Daily average"))),
    caption("The average counts logged days only. Tap a day to open it and make changes."),
  ];
}

function foodProgress() {
  const ws = [...food.weighIns].sort((a, b) => (a.day < b.day ? -1 : 1)), trend = E.weightTrend(ws.map(w => w.kg));
  const latestTrend = trend[trend.length - 1] ?? food.profile.startWeightKg, perWeek = E.trendPerWeek(ws);
  const bmi = E.bmi(latestTrend, food.profile.heightCm);
  const keys = E.lastDays(today(), 90).filter(k => ws.length && k >= ws[0].day);
  const values = Object.fromEntries(ws.map((w, i) => [w.day, toUnit(trend[i])]));
  const signed = kg => `${kg > 0 ? "+" : kg < 0 ? "−" : ""}${kgText(Math.abs(kg))}`;

  const week0 = E.weekStart(new Date(), firstWeekday), weekDays = E.lastDays(today(), E.daysBetween(week0, today()) + 1);
  const weekEntries = food.entries.filter(e => e.day >= week0 && e.day <= today());
  const loggedDays = new Set(weekEntries.map(e => e.day)), n = loggedDays.size;
  const avg = k => (n ? sumOf(weekEntries, k) / n : null);
  const weekExercise = weekDays.reduce((a, d) => a + exerciseKcalOn(d), 0);
  const sessions = weekDays.reduce((a, d) => a + food.exercise.filter(x => x.day === d).length + healthWorkoutsOn(d).length, 0);
  const streak = E.loggingStreak(new Set(food.entries.map(e => e.day)), today());
  return [
    card(header("Weight trend", { color: "rest", glyph: "⚖", trailing: ws.length > 1 ? "last 90 days" : null }),
      ws.length > 1 && keys.length
        ? chart({ keys, values, color: "rest", axes: true, height: 170, label: "Weight trend for the last 90 days", format: v => `${num(v, 1)} ${unit()} trend`, hint: "Tap a weigh-in for its trend weight." })
        : caption("Log a weigh-in most mornings. Daily numbers jump around with water; the smoothed trend shows where you're really heading."),
      h("div", { class: "tiles" },
        tile("Trend weight", kgText(latestTrend), ws.length ? `latest weigh-in ${kgText(ws[ws.length - 1].kg)}` : "your starting weight"),
        tile("Change per week", perWeek == null ? "—" : signed(perWeek), perWeek == null ? "needs weigh-ins a week apart" : "over the last 4 weeks"),
        tile("BMI", num(bmi, 1), `height ${heightText(food.profile.heightCm)}`)),
      caption("The trend moves 10% of the way toward each weigh-in. BMI is a rough guide for adults: it can't tell muscle from fat."),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight", () => weightSheet(today())) }, "Log today's weight")),
    card(header("This week", { color: "energy", glyph: "▦", trailing: `${shortDate(E.keyToDate(week0).getTime())} – today` }),
      h("div", { class: "tiles" },
        tile("Average per logged day", n ? energyText(avg("kcal")) : "—", n ? `${Math.round(avg("kcal") / targetOf("kcal") * 100)}% of your ${food.targets.kcal == null ? "placeholder " : ""}target` : "nothing logged yet"),
        MACROS.map(([name, k]) => tile(name, n ? `${Math.round(avg(k))} g` : "—", `target ${Math.round(targetOf(k))} g`)),
        tile("Days logged", `${n} of ${weekDays.length}`),
        tile("Exercise", energyText(weekExercise), plural(sessions, "session")))),
    card(header("Logging streak", { color: "good", glyph: "✓" }),
      h("b", { class: "big" }, plural(streak, "day")),
      caption(streak ? "Days in a row with food logged. Every logged day counts, whatever the total." : "Log something today to start a streak.")),
  ];
}

// ---------------------------------------------------------------- settings

function foodSettings() {
  const p = food.profile, t = food.targets;
  const sw = h("input", { type: "checkbox", class: "switch", id: "ex-budget", checked: food.exerciseInBudget,
                          onchange: e => { food.exerciseInBudget = e.target.checked; changed(false); } });
  return [
    card(header("You", { color: "rest", glyph: "⚖" }),
      h("div", { class: "tiles" }, tile("Starting weight", kgText(p.startWeightKg)), tile("Height", heightText(p.heightCm))),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight and height", profileSheet) }, "Change weight and height")),
    card(header("Daily targets", { color: "energy", glyph: "◎" }),
      caption(t.kcal == null ? `Not set yet: using ${energyText(PLACEHOLDER.kcal)} and ${MACROS.map(([n, k]) => `${PLACEHOLDER[k]} g ${n.toLowerCase()}`).join(", ")} for now.`
        : `${energyText(t.kcal)}` + MACROS.map(([n, k]) => (t[k] != null ? `, ${t[k]} g ${n.toLowerCase()}` : "")).join("")),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Daily targets", targetsSheet) }, "Type in your own numbers")),
    card(header("Preferences", { color: "muted", glyph: "⚙" }),
      h("span", null, "Energy unit"),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], food.energyUnit, v => { food.energyUnit = v; changed(false); }, "Energy unit"),
      h("label", { class: "row", for: "ex-budget", style: "justify-content:space-between;flex-wrap:nowrap" },
        h("span", null, h("b", null, "Add exercise to budget"), h("br"), h("small", { class: "caption" }, food.exerciseInBudget ? "On: exercise adds to what you can eat" : "Off: exercise is shown separately")), sw)),
    card(header("My Foods", { color: "energy", glyph: "✎", trailing: plural(food.foods.length, "food") }),
      food.foods.length ? h("div", { class: "list" }, [...food.foods].sort((a, b) => a.name.localeCompare(b.name)).map(f =>
        h("button", { class: "item", type: "button", onclick: () => { resetFoodForms(); openSheet(f.name, () => foodEditor({ food: f })); } },
          h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, f.name), h("small", null, `${energyText(f.per100.kcal)} per 100 ${f.unit === "ml" ? "mL" : "g"}${f.barcode ? " · barcode" : ""}`)),
          h("span", { class: "chev", "aria-hidden": "true" }, "›"))))
        : caption("Foods you create from labels appear here."),
      h("button", { class: "btn", type: "button", onclick: () => { resetFoodForms(); addState = null; openSheet("New food", () => foodEditor()); } }, "+ New food")),
    caption("Food entries, My Foods, exercise, weigh-ins and these settings are part of Strain's backup (Settings → Export full backup)."),
    caption(FOOD_SOURCE),
  ];
}
function profileSheet() {
  return [profileFields(food.profile),
    caption("This is your starting weight. Log weigh-ins on the Food tab to follow your trend."),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const p = readProfile();
      if (!p) return;
      food.profile = { ...food.profile, ...p }; popSheet(); changed(false); toast("Saved.");
    } }, "Save")];
}
function targetsSheet() {
  const t = food.targets;
  const input = (label, id, v) => h("label", { class: "field" }, label, h("input", { id, type: "number", inputmode: "numeric", min: 0, value: v ?? "", placeholder: "not set" }));
  return [
    caption("Type the numbers you want to aim for each day. Leave one empty to leave it unset."),
    input(`Energy (${energyUnitName()})`, "tg-kcal", t.kcal == null ? null : Math.round(kj() ? t.kcal * E.KJ_PER_KCAL : t.kcal)),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => input(`${n} (g)`, `tg-${k}`, t[k]))),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const energy = numberOrNull($("tg-kcal").value), kcal = energy != null && kj() ? energy / E.KJ_PER_KCAL : energy;
      const macros = Object.fromEntries(MACROS.map(([, k]) => [k, numberOrNull($(`tg-${k}`).value)]));
      if ((kcal != null && !(kcal >= 800 && kcal <= 8000)) || Object.values(macros).some(v => v != null && !(v >= 0 && v <= 1000))) {
        toast("Energy must be between 800 and 8,000 kcal (3,350 to 33,500 kJ), and each of protein, carbs and fat at most 1,000 g.", 5000); return;
      }
      food.targets = Object.fromEntries(Object.entries({ kcal, ...macros }).filter(([, v]) => v != null));
      popSheet(); changed(false); toast("Targets saved.");
    } }, "Save"),
  ];
}

/** Brings the food log from a backup: entries matched by id, weigh-ins by day; settings from the file win. */
function mergeFood(bf) {
  if (!bf || typeof bf !== "object") return 0;
  const str = v => typeof v === "string" && v.length > 0, ok = v => finite(v) && v >= 0, up = v => String(v).toUpperCase();
  const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v), arr = v => (Array.isArray(v) ? v : []);
  const per100 = p => (p && typeof p === "object" && ok(p.kcal) ? { kcal: p.kcal, proteinG: ok(p.proteinG) ? p.proteinG : null, carbsG: ok(p.carbsG) ? p.carbsG : null, fatG: ok(p.fatG) ? p.fatG : null } : null);
  let added = 0;
  const upsert = (list, item) => { const i = list.findIndex(x => x.id === item.id); if (i < 0) { list.push(item); added++; } else list[i] = item; };
  if (bf.profile && E.checkProfile(bf.profile.startWeightKg, bf.profile.heightCm) === null)
    food.profile = { startWeightKg: bf.profile.startWeightKg, heightCm: bf.profile.heightCm, setAt: finite(bf.profile.setAt) ? bf.profile.setAt : nowRef() };
  if (bf.targets && typeof bf.targets === "object")
    food.targets = Object.fromEntries(["kcal", "proteinG", "carbsG", "fatG"].filter(k => ok(bf.targets[k])).map(k => [k, bf.targets[k]]));
  if (["kcal", "kJ"].includes(bf.energyUnit)) food.energyUnit = bf.energyUnit;
  if (typeof bf.exerciseInBudget === "boolean") food.exerciseInBudget = bf.exerciseInBudget;
  for (const f of arr(bf.foods)) if (str(f?.id) && str(f.name) && ["g", "ml"].includes(f.unit) && per100(f.per100))
    upsert(food.foods, { id: up(f.id), name: f.name, unit: f.unit, per100: per100(f.per100), servingAmount: ok(f.servingAmount) && f.servingAmount > 0 ? f.servingAmount : null,
                         servingName: str(f.servingName) ? f.servingName : null, barcode: str(f.barcode) ? f.barcode : null, createdAt: finite(f.createdAt) ? f.createdAt : nowRef() });
  for (const e of arr(bf.entries)) {
    if (!str(e?.id) || !isDay(e.day) || !MEAL_NAME[e.meal] || !str(e.name) || !ok(e.kcal)) continue;
    const p = per100(e.per100), portioned = p && ok(e.qty) && ok(e.portionAmount) && ["g", "ml"].includes(e.unit);
    upsert(food.entries, { id: up(e.id), day: e.day, meal: e.meal, name: e.name, kcal: e.kcal,
      proteinG: ok(e.proteinG) ? e.proteinG : null, carbsG: ok(e.carbsG) ? e.carbsG : null, fatG: ok(e.fatG) ? e.fatG : null,
      per100: portioned ? p : null, unit: portioned ? e.unit : null, qty: portioned ? e.qty : null, portionAmount: portioned ? e.portionAmount : null,
      portion: portioned && str(e.portion) ? e.portion : null, source: str(e.source) ? e.source : null, createdAt: finite(e.createdAt) ? e.createdAt : nowRef() });
  }
  for (const x of arr(bf.exercise)) if (str(x?.id) && isDay(x.day) && str(x.name) && ok(x.kcal))
    upsert(food.exercise, { id: up(x.id), day: x.day, name: x.name, kcal: x.kcal, minutes: ok(x.minutes) ? x.minutes : null, createdAt: finite(x.createdAt) ? x.createdAt : nowRef() });
  for (const w of arr(bf.weighIns)) {
    if (!isDay(w?.day) || !(w.kg >= E.WEIGHT_RANGE_KG[0] && w.kg <= E.WEIGHT_RANGE_KG[1])) continue;
    const mine = food.weighIns.find(x => x.day === w.day);
    if (mine) mine.kg = w.kg; else { food.weighIns.push({ day: w.day, kg: w.kg }); added++; }
  }
  return added;
}

// ============================================================ routing

const TABS = { today: ["Today", renderToday], log: ["Log", renderLog], food: ["Food", renderFood], workouts: ["Workouts", renderWorkouts], trends: ["Trends", renderTrends], settings: ["Settings", renderSettings] };
let shownTab = null, updateReady = false;   // updateReady: see "updates for everyone"
function refresh() {
  if (location.hash === "#progress") { workoutsView = "progress"; history.replaceState(null, "", "#workouts"); }   // old links and bookmarks
  const tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  const [title, render] = TABS[tab];
  $("title").textContent = title;
  document.title = tab === "today" ? "Strain" : `${title} · Strain`;
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  const keep = shownTab === tab ? scrollY : 0;
  $("view").replaceChildren(h("div", { class: "stack" }, updateReady && updateBanner(), render()));
  if (shownTab !== tab) { scrollTo(0, 0); if (shownTab) $("view").focus({ preventScroll: true }); } else scrollTo(0, keep);
  shownTab = tab;
  if ($("sheet").open) drawSheet();
}
addEventListener("hashchange", refresh);
$("open-app").hidden = !isIOS || installed();   // strain:// opens the native app if it's installed
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { lastDay = today(); refresh(); } }, 60e3);   // "today" and the sick toggle roll over at midnight
refresh();
if (!prefs.welcomed) openSheet("Welcome to Strain", welcomeSheet);

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

// ============================================================ updates for everyone
// Every copy of Strain, in a browser tab or on a home screen, checks for a new release when it comes to the
// front and every 30 minutes. If one is out it reloads at once, unless you're in the middle of a form.
// Your data is in this browser's storage, so a reload loses nothing.
const RELEASE_FILES = ["index.html", "app.js", "engine.js", "health.js", "style.css"];
let releaseStamp = null;
async function currentRelease() {
  const heads = await Promise.all(RELEASE_FILES.map(f => fetch(f, { method: "HEAD", cache: "no-store" })));
  if (heads.some(r => !r.ok)) return null;
  return heads.map(r => r.headers.get("etag") || r.headers.get("last-modified") || "").join("|");
}
const busy = () => $("sheet").open || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName);
function updateBanner() {
  return h("section", { class: "banner", role: "status" }, h("h2", null, "A new version of Strain is ready"),
    h("p", null, "Your data stays as it is."),
    h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Update now"));
}
async function checkForUpdate() {
  if (updateReady || !navigator.onLine) return;
  try {
    const stamp = await currentRelease();
    if (!stamp) return;
    if (releaseStamp === null) { releaseStamp = stamp; return; }
    if (stamp === releaseStamp) return;
    if (!busy()) { location.reload(); return; }
    updateReady = true; refresh();
  } catch { /* offline or blocked: try again later */ }
}
checkForUpdate();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
setInterval(checkForUpdate, 30 * 60e3);
