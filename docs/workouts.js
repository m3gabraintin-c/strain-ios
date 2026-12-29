import * as E from "./engine.js";
import { HISTORY_DAYS } from "./health.js";
import { caption, card, chart, chartTable, dayText, db, describeRecord, durationText, exById, firstWeekday, formatted, h, header, health,
  kgText, longDate, num, openSheet, plural, records, refToMs, s, segmented, sessionDay, sessionLoad, setsOf, shortDate, tapCard, tile,
  timeText, today, toUnit, typeBadge, countsTowardLoad, unit, weightText, workouts } from "./ui.js";
import { sessionEditor } from "./log.js";
import { importSheet } from "./settings.js";
import { refresh } from "./app.js";

// ============================================================ Progress

function weeklyPoints(ex, count) {
  const totals = E.weeklyVolume(records(ex.id), ex.kind === "bodyweight", firstWeekday);
  const thisWeek = E.weekStart(new Date(), firstWeekday);
  const keys = Array.from({ length: count }, (_, i) => E.shiftKey(thisWeek, -7 * (count - 1 - i)));
  return { keys, values: Object.fromEntries(keys.map(k => [k, totals[k] ?? 0])) };
}

function renderProgress() {
  const used = db.exercises.filter(e => records(e.id).length);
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
    recs.length < setsOf(id).length && caption("Warm-ups aren't counted on this page."),
    card(header(repsFirst ? "Weekly reps" : "Weekly volume", { color: "strength", glyph: "▮", trailing: "last 12 weeks" }),
      chart({ ...w, color: "strength", bars: true, axes: true, height: 180, dimAllButLast: true, label: `Weekly ${repsFirst ? "reps" : "volume"} for the last 12 weeks`,
              title: k => `Week of ${E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`,
              format: v => (repsFirst ? `${v} reps` : `${num(toUnit(v), 0)} ${unit()} volume`), hint: "Tap a week for its total." }),
      !repsFirst && caption(`Volume = reps × ${unit()}${ex.perArm ? " per arm" : ""}.`),
      chartTable(w.keys.slice().reverse().map(k => [`Week of ${E.keyToDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`,
                                                  repsFirst ? `${w.values[k]} reps` : `${num(toUnit(w.values[k]), 0)} ${unit()} volume`]), ["Week", repsFirst ? "Reps" : "Volume"])),
    !repsFirst && oneRepMaxCard(ex, recs, w.keys),
    card(header("Personal bests", { color: "energy", glyph: "🏆" }), h("div", { class: "list" }, pbs.map((pb, i) =>
      h("div", { class: "item", style: "cursor:default" },
        h("span", { "aria-hidden": "true", style: i ? "filter:grayscale(1);opacity:.6" : "" }, "🏆"),
        h("span", { class: "grow", style: i ? "" : "font-weight:700" }, h("span", { class: "sr" }, i === 0 ? "" : ""), describeRecord(ex, pb)), caption(shortDate(pb.date)))))),
  ];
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

// ============================================================ Workouts (WorkoutsScreen.swift)

let workoutsView = "history";
export const showProgress = () => { workoutsView = "progress"; };   // for refresh(), which can't assign it from app.js
export function renderWorkouts() {
  return [segmented([["history", "History"], ["calendar", "Calendar"], ["progress", "Progress"]], workoutsView, v => { workoutsView = v; refresh(); }, "Show"),
          workoutsView === "progress" ? renderProgress() : workoutsView === "calendar" ? renderCalendar() : workoutHistory()];
}

/** Emoji for a workout name (workoutSymbol in DesignSystem.swift). */
function workoutGlyph(name) {
  const n = name.toLowerCase();
  const map = [["run", "🏃"], ["walk", "🚶"], ["hik", "🥾"], ["cycl", "🚴"], ["swim", "🏊"], ["strength", "🏋"], ["yoga", "🧘"], ["danc", "💃"],
               ["tennis", "🎾"], ["row", "🚣"], ["climb", "🧗"], ["box", "🥊"], ["ski", "⛷"], ["football", "⚽"], ["basketball", "🏀"]];
  return map.find(([k]) => n.includes(k))?.[1] ?? "💪";
}

/** Apple Health workouts and logged strength sessions with sets, newest first. */
const allEntries = () => [...workouts().map(w => ({ w, date: w.start })),
                        ...db.sessions.filter(x => x.sets.length).map(x => ({ session: x, date: refToMs(x.date) }))].sort((a, b) => b.date - a.date);
const longestWorkout = () => Math.max(1, ...workouts().map(w => w.durationMinutes || 0));

/** One workout or session in a list; opens its details. */
function entryRow(e, longest) {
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
}

function workoutHistory() {
  const entries = allEntries();
  const imp = health.imported;
  if (!entries.length) return card(header("No workouts yet", { color: "recovery", glyph: "🏃" }),
    caption("Workouts from your Apple Health import (for example from an Apple Watch or the Fitness app) and strength sessions you log here show up in this list."),
    !imp && h("button", { class: "btn", type: "button", onclick: () => openSheet("Import from Apple Health", importSheet) }, "Import from Apple Health"));
  const longest = longestWorkout();
  const months = new Map();
  for (const e of entries) {
    const d = new Date(e.date), k = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(e);
  }
  return [
    weeklySummaryCard(entries.map(e => e.w ? [e.date, e.w.name, e.w.durationMinutes] : [e.date, "Strength", e.session.durationMinutes])),
    [...months.values()].map(items => [
      h("h2", { class: "section-title" }, `${new Date(items[0].date).toLocaleDateString(undefined, { month: "long", year: "numeric" })} · ${plural(items.length, "workout")}`),
      card(h("div", { class: "list" }, items.map(e => entryRow(e, longest))))]),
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

// ============================================================ Training calendar (TrainingCalendarView in WorkoutsScreen.swift)

let calMonth = null;   // [year, month 0–11]; null is this month
const entryDay = e => (e.w ? E.dayKey(new Date(e.date)) : sessionDay(e.session));

function renderCalendar() {
  const now = new Date(), [y, m] = calMonth ?? [now.getFullYear(), now.getMonth()], entries = allEntries(), t = today();
  const days = E.trainingMonth(y, m, firstWeekday, entries.map(e => ({ day: entryDay(e), effort: e.w ? null : e.session.effort ?? null })));
  const step = n => { const d = new Date(y, m + n, 1); calMonth = [d.getFullYear(), d.getMonth()]; refresh(); };
  const shown = days.filter(d => d.inMonth && d.workouts), title = new Date(y, m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const cell = d => {
    const date = E.keyToDate(d.key), band = d.band && E.EFFORT_BANDS[d.band];
    const cls = ["cal-day", !d.inMonth && "out", d.key === t && "today", band && band.shade >= 0.75 && "deep"].filter(Boolean).join(" ");
    const kids = [h("b", null, String(date.getDate())), h("small", null, band ? band.short : "\u00a0")];
    if (!band) return h("div", { class: cls, "aria-hidden": "true" }, kids);
    return h("button", { type: "button", class: cls, style: `--pct:${Math.round(band.shade * 100)}%`,
        "aria-label": `${longDate(date)}: ${plural(d.workouts, "workout")}, ${d.effort != null ? `hardest effort ${d.effort} of 10, ${band.label}` : band.label}. Shows sessions`,
        onclick: () => openSheet(dayText(d.key), () => trainingDay(d.key)) }, kids);
  };
  return [
    card(h("div", { class: "row month-nav" },
        h("button", { type: "button", "aria-label": "Previous month", onclick: () => step(-1) }, "‹"),
        h("h3", null, title),
        h("button", { type: "button", "aria-label": "Next month", onclick: () => step(1) }, "›")),
      caption(shown.length ? `${plural(shown.length, "training day")}, ${plural(shown.reduce((a, d) => a + d.workouts, 0), "workout")}` : "No workouts this month."),
      h("div", { class: "month-cal" },
        days.slice(0, 7).map(d => h("small", { "aria-hidden": "true" }, E.keyToDate(d.key).toLocaleDateString(undefined, { weekday: "narrow" }))),
        days.map(cell)),
      caption("Each day shows its hardest session's effort: Easy 1–3, Mod 4–6, Hard 7–8, Max 9–10. Done means a workout with no effort entered, such as one from Apple Health. Tap a day for its sessions.")),
  ];
}

/** Everything logged on one day (the sheet a calendar day opens). */
function trainingDay(key) {
  const items = allEntries().filter(e => entryDay(e) === key).reverse(), longest = longestWorkout();
  if (!items.length) return caption("Nothing logged on this day any more.");
  return card(h("div", { class: "list" }, items.map(e => entryRow(e, longest))));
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
      !countsTowardLoad(session) ? caption("Only warm-ups were logged, and they don't count toward training load.")
        : load == null && caption("Add duration and effort (Edit session, below) so this session counts toward training load.")),
    [...groups].map(([name, xs]) => card(header(name, { color: "strength", glyph: "🏋", trailing: plural(xs.length, "set") }),
      h("div", { class: "list" }, xs.map((x, i) => h("div", { class: "item", style: "cursor:default" },
        h("span", { class: "grow" }, h("span", { style: "color:var(--muted)" }, `Set ${i + 1}`), (typeBadge(x) || x.note) && h("small", null, [typeBadge(x), x.note].filter(Boolean).join(" · "))),
        h("span", { style: "font-variant-numeric:tabular-nums" }, `${x.reps} reps · ${weightText(x)}`)))))),
    h("button", { class: "btn wide", type: "button", onclick: () => openSheet("Session", () => sessionEditor(id)) }, "Edit session"),
  ];
}
