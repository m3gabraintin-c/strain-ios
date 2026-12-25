// Reads the file the iPhone Health app makes (Health > your picture > Export All Health Data):
// export.zip, or export.xml if the Files app already unzipped it. Everything happens in this browser.
// Mirrors Strain/Health/HealthModel.swift: daily averages for HRV, resting and average heart rate,
// daily active energy, asleep hours per wake day (sleepHoursByWakeDay), sleep stages per night and workouts
// (with heart rate and distance), for the last 120 days.
import { dayKey, keyToDate, shiftKey, sleepHoursByWakeDay, sleepNightsByWakeDay } from "./engine.js";

export const HISTORY_DAYS = 120;

// ---------- zip (only what's needed to find one entry; handles ZIP64 for big exports) ----------

async function view(blob, start, length) {
  return new DataView(await blob.slice(start, start + length).arrayBuffer());
}

/** Finds the first entry whose name passes `wanted`. Returns { name, method, start, size } or null. */
export async function findZipEntry(blob, wanted) {
  const tailLength = Math.min(blob.size, 65557 + 20);
  const tailStart = blob.size - tailLength;
  const tail = await view(blob, tailStart, tailLength);
  let eocd = -1;
  for (let i = tailLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) {
    const head = await view(blob, 0, Math.min(4, blob.size));
    if (head.byteLength === 4 && head.getUint32(0, true) === 0x04034b50)
      throw new Error("This zip is cut short or damaged, so it can't be opened. Export again from the Health app, and let the file finish copying before you choose it.");
    throw new Error("This file isn't a zip file.");
  }
  let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOffset = tail.getUint32(eocd + 16, true);
  const locator = eocd - 20;
  if ((count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) && locator >= 0 && tail.getUint32(locator, true) === 0x07064b50) {
    const z = await view(blob, Number(tail.getBigUint64(locator + 8, true)), 56);
    count = Number(z.getBigUint64(32, true)); cdSize = Number(z.getBigUint64(40, true)); cdOffset = Number(z.getBigUint64(48, true));
  }
  const cd = await view(blob, cdOffset, cdSize);
  const names = new TextDecoder();
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    let size = cd.getUint32(p + 20, true), uncompressed = cd.getUint32(p + 24, true), local = cd.getUint32(p + 42, true);
    const nameLength = cd.getUint16(p + 28, true), extraLength = cd.getUint16(p + 30, true), commentLength = cd.getUint16(p + 32, true);
    const name = names.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLength));
    for (let e = p + 46 + nameLength, end = e + extraLength; e + 4 <= end;) {
      const id = cd.getUint16(e, true), length = cd.getUint16(e + 2, true);
      if (id === 1) {                       // ZIP64 sizes, present only for the fields that overflowed
        let q = e + 4;
        if (uncompressed === 0xffffffff) { uncompressed = Number(cd.getBigUint64(q, true)); q += 8; }
        if (size === 0xffffffff) { size = Number(cd.getBigUint64(q, true)); q += 8; }
        if (local === 0xffffffff) local = Number(cd.getBigUint64(q, true));
      }
      e += 4 + length;
    }
    if (wanted(name)) {
      const header = await view(blob, local, 30);
      return { name, method, start: local + 30 + header.getUint16(26, true) + header.getUint16(28, true), size };
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

/** Text of export.xml as a stream, plus the byte count used for progress. */
async function exportText(file, name) {
  if (/\.xml$/i.test(name)) return { stream: file.stream(), total: file.size, inflate: false };
  // Some languages give the file another name (e.g. exportar.xml), so any other top-level .xml will do,
  // except the clinical-records copy (export_cda.xml).
  const entry = await findZipEntry(file, n => /(^|\/)export\.xml$/.test(n))
    ?? await findZipEntry(file, n => /^(apple_health_export\/)?[^/]+\.xml$/.test(n) && !/_cda\.xml$/i.test(n));
  if (!entry) throw new Error("This zip has no export.xml. Choose the export.zip the Health app made.");
  if (entry.method !== 0 && entry.method !== 8) throw new Error("This zip uses a compression method the browser can't open.");
  return { stream: file.slice(entry.start, entry.start + entry.size).stream(), total: entry.size, inflate: entry.method === 8 };
}

// ---------- export.xml ----------

const WORKOUT_NAMES = {
  Running: "Running", Walking: "Walking", Cycling: "Cycling", Swimming: "Swimming", Hiking: "Hiking", Yoga: "Yoga",
  TraditionalStrengthTraining: "Strength training", FunctionalStrengthTraining: "Functional strength",
  HighIntensityIntervalTraining: "HIIT", CoreTraining: "Core training", Rowing: "Rowing", Elliptical: "Elliptical",
  StairClimbing: "Stair climbing", Pilates: "Pilates", Dance: "Dance", CrossTraining: "Cross training",
  MixedCardio: "Mixed cardio", Cooldown: "Cooldown", Flexibility: "Flexibility", Tennis: "Tennis", Soccer: "Football",
  Basketball: "Basketball", Climbing: "Climbing", Boxing: "Boxing", Kickboxing: "Kickboxing", MartialArts: "Martial arts",
  PaddleSports: "Paddling", DownhillSkiing: "Skiing", Snowboarding: "Snowboarding", JumpRope: "Jump rope",
  MindAndBody: "Mind and body", StepTraining: "Step training", CardioDance: "Dance", SocialDance: "Dance",
};
// "In bed" is left out: it says nothing about sleep itself.
const STAGE = { HKCategoryValueSleepAnalysisAsleepDeep: "deep", HKCategoryValueSleepAnalysisAsleepREM: "rem",
  HKCategoryValueSleepAnalysisAsleepCore: "core", HKCategoryValueSleepAnalysisAsleep: "unspecified",
  HKCategoryValueSleepAnalysisAsleepUnspecified: "unspecified", HKCategoryValueSleepAnalysisAwake: "awake" };
const DISTANCE = new Set(["HKQuantityTypeIdentifierDistanceWalkingRunning", "HKQuantityTypeIdentifierDistanceCycling",
  "HKQuantityTypeIdentifierDistanceSwimming"]);
const ASLEEP = new Set(["HKCategoryValueSleepAnalysisAsleep", "HKCategoryValueSleepAnalysisAsleepUnspecified",
  "HKCategoryValueSleepAnalysisAsleepCore", "HKCategoryValueSleepAnalysisAsleepDeep", "HKCategoryValueSleepAnalysisAsleepREM"]);
const AVERAGED = { HKQuantityTypeIdentifierRestingHeartRate: "restingHR",
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: "hrvMs", HKQuantityTypeIdentifierHeartRate: "heartRate" };

// Overnight readings, averaged over each night (HealthModel.nightVitals).
const VITALS = { HKQuantityTypeIdentifierRespiratoryRate: "breathsPerMinute", HKQuantityTypeIdentifierOxygenSaturation: "oxygenPercent",
  HKQuantityTypeIdentifierAppleSleepingWristTemperature: "wristTempC" };
const vitalValue = (field, v, unit) =>
  field === "oxygenPercent" ? (v <= 1.5 ? v * 100 : v) : field === "wristTempC" && unit === "degF" ? (v - 32) / 1.8 : v;

function attr(tag, name) {
  const i = tag.indexOf(` ${name}="`);
  if (i < 0) return null;
  const start = i + name.length + 3;
  return tag.slice(start, tag.indexOf('"', start));
}
/** "2026-03-01 07:30:00 +0100" → ms; no offset means this device's time zone. NaN when missing or unreadable. */
const TIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/;
function time(s) {
  const m = TIME.exec(s ?? "");
  if (!m) return NaN;
  const zone = m[3] == null ? "" : m[3] === "Z" ? "Z" : `${m[3].slice(0, 3)}:${m[3].slice(-2)}`;
  return Date.parse(`${m[1]}T${m[2]}${zone}`);
}
const kcal = (value, unit) => (unit === "kJ" ? value / 4.184 : value);
const minutes = (value, unit) => (unit === "s" ? value / 60 : unit === "hr" ? value * 60 : value);
const KM_PER = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048 };
const km = (value, unit) => (KM_PER[unit] != null && isFinite(value) ? value * KM_PER[unit] : null);

/**
 * Returns { days: { "YYYY-MM-DD": { hrvMs, restingHR, heartRate, activeEnergyKcal, sleepHours } }, workouts, importedAt, notes }.
 * `notes` lists, in plain words, what was skipped or missing (empty when nothing was).
 * Never throws on odd records: a broken record is skipped and counted, and a file cut short keeps what came before the cut.
 * `onProgress(fraction)` is called as the file is read. Aborting `signal` stops the import, which then throws the signal's reason.
 * The file is read a piece at a time and the page gets a turn between pieces, so a file of any size keeps the page usable.
 */
export async function importHealthExport(file, { name = file.name ?? "", now = new Date(), onProgress = () => {}, signal } = {}) {
  signal?.throwIfAborted();
  const today = dayKey(now);
  const first = shiftKey(today, -(HISTORY_DAYS - 1));
  const roughStart = shiftKey(first, -2);            // cheap text filter before parsing dates; time zones settle it later
  const sums = {}, energy = {}, sleep = [], staged = [], workouts = [], vitals = [], hrTimes = [], hrValues = [];
  let workout = null;
  const skip = { date: 0, value: 0, sleep: 0, repeat: 0, workout: 0, twice: 0, broken: 0 };
  const seen = new Set();
  // The same record twice (a restored phone, or two copies of a watch) would count energy twice.
  // Heart rate is left out: it's only averaged and thinned, so a repeat changes nothing, and it's the biggest type.
  const repeated = (type, tag, start) => {
    const k = `${type}|${start}|${attr(tag, "endDate")}|${attr(tag, "sourceName")}|${attr(tag, "value")}`;
    if (seen.has(k)) return true;
    seen.add(k); return false;
  };

  const add = (day, field, v) => { const d = (sums[day] ??= {}); const s = (d[field] ??= [0, 0]); s[0] += v; s[1] += 1; };

  function handle(kind, tag) {
    try { read1(kind, tag); } catch { skip.broken++; }
  }
  function read1(kind, tag) {
    if (kind === "/Workout") { if (workout) workouts.push(workout); workout = null; return; }
    if (kind === "WorkoutStatistics") {
      if (!workout) return;
      const type = attr(tag, "type");
      if (type === "HKQuantityTypeIdentifierActiveEnergyBurned") {
        const sum = parseFloat(attr(tag, "sum"));
        if (isFinite(sum)) workout.energyKcal = kcal(sum, attr(tag, "unit"));
      } else if (type === "HKQuantityTypeIdentifierHeartRate") {
        const avg = parseFloat(attr(tag, "average")), max = parseFloat(attr(tag, "maximum"));
        if (isFinite(avg)) workout.averageHeartRate = avg;
        if (isFinite(max)) workout.maxHeartRate = max;
      } else if (DISTANCE.has(type) && workout.distanceKm == null) {
        workout.distanceKm = km(parseFloat(attr(tag, "sum")), attr(tag, "unit"));
      }
      return;
    }
    const startText = attr(tag, "startDate");
    if (!startText || startText.slice(0, 10) < roughStart) return;
    if (kind === "Workout") {
      if (workout) workouts.push(workout);           // an unclosed workout before this one
      workout = null;
      const type = (attr(tag, "workoutActivityType") ?? "").replace("HKWorkoutActivityType", "");
      const start = time(startText), end = time(attr(tag, "endDate"));
      let duration = minutes(parseFloat(attr(tag, "duration")), attr(tag, "durationUnit"));
      if (!(duration >= 0)) duration = end > start ? (end - start) / 6e4 : NaN;
      if (!isFinite(start) || !isFinite(duration)) { skip.workout++; return; }
      const total = parseFloat(attr(tag, "totalEnergyBurned"));
      workout = { id: `${start}-${type}`, name: WORKOUT_NAMES[type] ?? "Workout", start,
                  durationMinutes: duration,
                  energyKcal: isFinite(total) ? kcal(total, attr(tag, "totalEnergyBurnedUnit")) : null,
                  averageHeartRate: null, maxHeartRate: null,
                  distanceKm: km(parseFloat(attr(tag, "totalDistance")), attr(tag, "totalDistanceUnit")) || null };   // older exports
      if (tag.endsWith("/")) { workouts.push(workout); workout = null; }
      return;
    }
    const type = attr(tag, "type");
    if (type === "HKCategoryTypeIdentifierSleepAnalysis") {
      const value = attr(tag, "value"), start = time(startText), end = time(attr(tag, "endDate"));
      if (!ASLEEP.has(value) && !STAGE[value]) return;
      if (!isFinite(start) || !isFinite(end)) { skip.date++; return; }
      if (!(end > start) || end - start > 24 * 3600e3) { skip.sleep++; return; }
      if (repeated(type, tag, start)) { skip.repeat++; return; }
      if (ASLEEP.has(value)) sleep.push({ start, end });
      if (STAGE[value]) staged.push({ stage: STAGE[value], start, end });
      return;
    }
    const vital = VITALS[type];
    if (vital) {
      const v = parseFloat(attr(tag, "value")), start = time(startText), end = time(attr(tag, "endDate")) || start;
      if (!isFinite(start)) { skip.date++; return; }
      if (!isFinite(v)) { skip.value++; return; }
      if (repeated(type, tag, start)) { skip.repeat++; return; }
      vitals.push({ field: vital, mid: (start + end) / 2, v: vitalValue(vital, v, attr(tag, "unit")) });
      return;
    }
    const field = AVERAGED[type];
    if (!field && type !== "HKQuantityTypeIdentifierActiveEnergyBurned") return;
    const value = parseFloat(attr(tag, "value")), start = time(startText);
    if (!isFinite(start)) { skip.date++; return; }
    if (!isFinite(value)) { skip.value++; return; }
    if (field !== "heartRate" && repeated(type, tag, start)) { skip.repeat++; return; }
    if (field === "heartRate") { hrTimes.push(start); hrValues.push(value); }
    const day = dayKey(new Date(start));
    if (field) { add(day, field, value); return; }
    // iPhone and Apple Watch both record energy; adding them would double count, so each day keeps its largest source.
    const bySource = (energy[day] ??= {});
    const source = attr(tag, "sourceName") ?? "";
    bySource[source] = (bySource[source] ?? 0) + kcal(value, attr(tag, "unit"));
  }

  const { stream, total, inflate } = await exportText(file, name);
  let read = 0;
  let text = stream.pipeThrough(new TransformStream({ transform(chunk, c) { read += chunk.byteLength; onProgress(Math.min(1, read / total)); c.enqueue(chunk); } }));
  if (inflate) text = text.pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = text.pipeThrough(new TextDecoderStream()).getReader();
  const pattern = /<(Record|Workout|WorkoutStatistics|\/Workout)(?=[\s>\/])([^>]*)>/g;
  let buffer = "";
  const scan = complete => {
    const cut = complete ? buffer.length : buffer.lastIndexOf("<");
    const part = buffer.slice(0, Math.max(cut, 0));
    buffer = buffer.slice(Math.max(cut, 0));
    pattern.lastIndex = 0;
    for (let m; (m = pattern.exec(part));) handle(m[1], m[2].trimEnd());
  };
  let sawRoot = false, sawEnd = false;
  const stop = () => { reader.cancel().catch(() => {}); };   // also ends a read that's still waiting for the file
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) stop();                       // cancelled while the zip was being opened
  const turns = pageTurns();
  try {
    for (let since = performance.now();;) {
      let chunk;
      try { chunk = await reader.read(); }
      catch {                                        // a zip cut short: keep what came before the cut
        signal?.throwIfAborted();
        if (!sawRoot) throw new Error("This zip is cut short or damaged, so it can't be read. Export again from the Health app.");
        break;
      }
      signal?.throwIfAborted();
      if (chunk.done) break;
      buffer += chunk.value;
      if (!sawRoot && /<HealthData[\s>]/.test(buffer)) sawRoot = true;
      if (buffer.length > 1 << 20) { if (buffer.includes("</HealthData>")) sawEnd = true; scan(false); }
      if (performance.now() - since > 30) { await turns.next(); signal?.throwIfAborted(); since = performance.now(); }
    }
  } finally {
    turns.close();
    signal?.removeEventListener("abort", stop);
  }
  if (buffer.includes("</HealthData>")) sawEnd = true;
  scan(true);
  if (!sawRoot) throw new Error("This doesn't look like an Apple Health export.");
  if (workout) workouts.push(workout);              // the file stopped inside a workout

  const days = {};
  const put = (day, field, v) => { if (day >= first && day <= today) (days[day] ??= {})[field] = v; };
  for (const [day, fields] of Object.entries(sums)) for (const [f, [s, n]] of Object.entries(fields)) put(day, f, s / n);
  for (const [day, bySource] of Object.entries(energy)) put(day, "activeEnergyKcal", Math.max(...Object.values(bySource)));
  for (const [day, hours] of Object.entries(sleepHoursByWakeDay(sleep))) put(day, "sleepHours", hours);
  const sleepNights = Object.fromEntries(Object.entries(sleepNightsByWakeDay(staged)).filter(([day]) => day >= first && day <= today));
  const firstMs = keyToDate(first).getTime();
  // Two devices can record the same workout: keep one per start and type, filling its gaps from the other.
  const byId = new Map();
  for (const w of workouts) {
    if (w.start < firstMs) continue;
    const had = byId.get(w.id);
    if (!had) { byId.set(w.id, w); continue; }
    skip.twice++;
    for (const k of ["energyKcal", "averageHeartRate", "maxHeartRate", "distanceKm"]) if (had[k] == null && w[k] != null) had[k] = w[k];
    had.durationMinutes = Math.max(had.durationMinutes, w.durationMinutes);
  }
  const kept = [...byId.values()].sort((a, b) => b.start - a.start);
  workoutHeartRates(kept, hrTimes, hrValues);
  const notes = importNotes(skip, { sawEnd, days, sleepNights, workouts: kept });
  return { days, sleepNights, nightVitals: nightVitals(sleepNights, vitals), workouts: kept, importedAt: now.getTime(), notes };
}

/**
 * `await next()` lets the page draw and handle taps before carrying on. Reading a stream alone never does: each piece
 * follows the last without a break. A message is used because browsers slow timers to one a second in a background tab.
 */
function pageTurns() {
  const { port1, port2 } = new MessageChannel();
  let go = () => {};
  port1.onmessage = () => go();
  return { next: () => new Promise(r => { go = r; port2.postMessage(0); }), close: () => { port1.close(); port2.close(); } };
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the import skipped or didn't find, in plain words. */
function importNotes(skip, { sawEnd, days, sleepNights, workouts }) {
  const notes = [];
  if (!sawEnd) notes.push("The export stops partway through, so some data may be missing. If numbers look short, export again from the Health app.");
  if (skip.date) notes.push(`Skipped ${count(skip.date, "reading")} with no readable date.`);
  if (skip.value) notes.push(`Skipped ${count(skip.value, "reading")} with no number.`);
  if (skip.sleep) notes.push(`Skipped ${count(skip.sleep, "sleep record")} that ended before they began or lasted over a day.`);
  if (skip.repeat) notes.push(`Skipped ${count(skip.repeat, "record")} that appeared twice, so nothing was counted twice.`);
  if (skip.twice) notes.push(`${count(skip.twice, "workout was", "workouts were")} recorded by two devices and counted once.`);
  if (skip.workout) notes.push(`Skipped ${count(skip.workout, "workout")} with no readable start time or length.`);
  if (skip.broken) notes.push(`Skipped ${count(skip.broken, "record")} that couldn't be read.`);
  const any = Object.keys(days).length > 0 || workouts.length > 0;
  if (!any) notes.push(`Found nothing from the last ${HISTORY_DAYS} days.`);
  else if (!Object.keys(sleepNights).length && !Object.values(days).some(d => d.sleepHours != null))
    notes.push("Found no sleep. Sleep needs an Apple Watch worn to bed, or Sleep set up in the Health app.");
  return notes;
}

/** { day: { breathsPerMinute, oxygenPercent, wristTempC } }: samples whose midpoint falls inside that night. */
function nightVitals(nights, samples) {
  const out = {};
  for (const [day, n] of Object.entries(nights)) {
    const sums = {};
    for (const x of samples) if (x.mid >= n.start && x.mid <= n.end) { const s = (sums[x.field] ??= [0, 0]); s[0] += x.v; s[1]++; }
    if (Object.keys(sums).length) out[day] = Object.fromEntries(Object.entries(sums).map(([f, [s, c]]) => [f, s / c]));
  }
  return out;
}

/** Adds w.heartRates = [[seconds from start, bpm], …], at most one reading per 10 s, to each workout with readings. */
function workoutHeartRates(workouts, times, values) {
  const order = times.map((_, i) => i).sort((a, b) => times[a] - times[b]);
  const t = order.map(i => times[i]), v = order.map(i => values[i]);
  const firstAtOrAfter = x => { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; };
  for (const w of workouts) {
    const end = w.start + (w.durationMinutes ?? 0) * 6e4, rates = [];
    for (let i = firstAtOrAfter(w.start); i < t.length && t[i] <= end; i++) {
      const sec = Math.round((t[i] - w.start) / 1000);
      if (!rates.length || sec - rates[rates.length - 1][0] >= 10) rates.push([sec, Math.round(v[i])]);
    }
    if (rates.length) w.heartRates = rates;
  }
}

// ---------- CSV of daily numbers (an alternative to the full export) ----------

const CSV_COLS = { sleep_hours: ["sleepHours", 0, 24], resting_hr: ["restingHR", 20, 220], hrv_ms: ["hrvMs", 1, 400], active_kcal: ["activeEnergyKcal", 0, 10000] };
const CSV_HEADER = Object.keys(CSV_COLS).join(",");

/**
 * Checks a CSV of daily numbers ("date,sleep_hours,resting_hr,hrv_ms,active_kcal").
 * Returns { days: { day: fields }, errors, warnings } with problems in plain words; errors stop an import, warnings don't.
 */
export function checkHealthCSV(text, today = dayKey()) {
  const errors = [], warnings = [], days = {}, seen = {};
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l, i) => [i + 1, l.trim()]).filter(([, l]) => l);
  if (!lines.length) return { days, errors: ["The file is empty."], warnings };
  const [headNo, headLine] = lines.shift();
  const sep = headLine.includes(";") ? ";" : headLine.includes("\t") ? "\t" : ",";
  const head = headLine.toLowerCase().split(sep).map(x => x.trim().replace(/^"|"$/g, ""));
  if (!head.includes("date")) errors.push(`The first line (line ${headNo}) has no "date" column. It must name the columns, e.g. date,${CSV_HEADER}.`);
  else if (!head.some(c => CSV_COLS[c])) errors.push(`The first line names no column Strain reads. Use any of: ${CSV_HEADER}.`);
  for (const c of new Set(head.filter((c, i) => head.indexOf(c) !== i))) errors.push(`The first line names "${c}" twice.`);
  for (const c of head) if (c !== "date" && !CSV_COLS[c]) {
    const guess = Object.keys(CSV_COLS).find(k => c && k.startsWith(c.split(/[_ ]/)[0]));
    warnings.push(`Column "${c}" isn't one Strain reads, so it's ignored.${guess ? ` Did you mean ${guess}?` : ""}`);
  }
  if (errors.length) return { days, errors, warnings };
  if (!lines.length) errors.push("There are no days below the first line.");
  for (const [n, line] of lines) {
    const cells = line.split(sep).map(x => x.trim().replace(/^"|"$/g, "")), day = cells[head.indexOf("date")];
    if (cells.length > head.length) {
      errors.push(`Line ${n} has ${cells.length} values but the first line names ${head.length} columns.${sep === "," ? " A decimal comma (7,4 instead of 7.4) splits a number in two: use a dot." : ""}`);
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) { errors.push(`Line ${n}: the date "${day ?? ""}" must look like 2026-12-09 (year-month-day).`); continue; }
    if (shiftKey(day, 0) !== day) { errors.push(`Line ${n}: ${day} isn't a real date.`); continue; }
    if (day > today) { errors.push(`Line ${n}: ${day} is in the future. Check the date format is year-month-day.`); continue; }
    let any = false;
    head.forEach((c, j) => {
      if (!CSV_COLS[c] || cells[j] == null || cells[j] === "") return;
      const [f, min, max] = CSV_COLS[c], v = Number(sep === "," ? cells[j] : cells[j].replace(",", "."));
      if (!isFinite(v)) return errors.push(`Line ${n}: ${c} "${cells[j]}" isn't a number.`);
      if (v < min || v > max) {
        const hint = c === "sleep_hours" && v <= 1440 ? " It looks like minutes: divide by 60."
          : v === 0 ? " A 0 usually means there was no reading that day: leave the cell empty instead." : "";
        return errors.push(`Line ${n}: ${c} is ${v}, but it must be between ${min} and ${max}.${hint}`);
      }
      const key = `${day} ${c}`;
      if (seen[key] && seen[key][1] !== v) errors.push(`Line ${n}: ${day} already has a different ${c} on line ${seen[key][0]}.`);
      seen[key] = [n, v]; any = true;
      (days[day] ??= {})[f] = v;
    });
    if (!any && !errors.some(e => e.startsWith(`Line ${n}:`))) warnings.push(`Line ${n}: ${day} has no numbers.`);
    if (days[day]?.sleepHours > 0 && days[day].sleepHours < 1) warnings.push(`Line ${n}: sleep_hours is ${days[day].sleepHours}, under an hour. If that's wrong, the Shortcut may be dividing minutes, not seconds, by 3600.`);
  }
  const sorted = Object.keys(days).sort(), missing = [];
  for (let i = 1; i < sorted.length; i++) for (let d = shiftKey(sorted[i - 1], 1); d < sorted[i]; d = shiftKey(d, 1)) missing.push(d);
  if (missing.length) warnings.push(missing.length <= 5 ? `No numbers for ${missing.join(", ")}.`
    : `No numbers for ${missing.length} days between ${sorted[0]} and ${sorted[sorted.length - 1]}, starting ${missing[0]}.`);
  const newest = sorted[sorted.length - 1];
  if (newest && newest < shiftKey(today, -1)) warnings.push(`The newest day is ${newest}, which is more than a day ago. Run the Shortcut again for newer numbers.`);
  return { days, errors, warnings };
}

/** Parses a CSV of daily numbers into { day: fields }. Throws the first problem checkHealthCSV finds. */
export function parseHealthCSV(text, today) {
  const { days, errors } = checkHealthCSV(text, today);
  if (errors.length) throw new Error(errors[0]);
  return days;
}
