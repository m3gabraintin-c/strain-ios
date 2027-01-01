import * as E from "./engine.js";
import { $, allDays, assessNow, cap, caption, card, changed, changeText, chart, chartTable, checkInFor, componentRings, dayText, db,
  durationText, energyText, entriesOn, exerciseKcalOn, food, formatted, h, hasAny, header, health, healthDays, isSick, KIND_STYLE,
  loadCard, meta, METRICS, mf, NAG_AFTER, noDataHelp, num, openSheet, plural, popSheet, prefs, recommendationCard, replaceSheet, ring, s,
  save, segmented, sleepTarget, strengthInput, tapCard, targetOf, tile, timeText, toast, today, undoable, unit, WEEK } from "./ui.js";
import { foodSettings, openFoodToday } from "./food.js";
import { exportBackup, importSheet } from "./settings.js";
import { refresh } from "./app.js";

// ============================================================ Today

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

export function renderToday() {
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
    todayFoodCard(),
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

export function loadChart(keys, height) {
  const days = allDays(), first = strengthInput().firstLogDay;
  const values = Object.fromEntries(keys.map(k => [k, E.loadRatio(E.loadResult(k, days, first))]).filter(([, v]) => v != null));
  if (!Object.keys(values).length) return caption("No load ratio yet. It needs active energy data or 14 days of strength log history.");
  return [chart({ keys, values, color: "load", zones: true, axes: true, height, label: "Training load", format: v => `${cap(changeText(v))} · ${E.loadState(v).text}` }),
          h("div", { class: "legend" }, [["Usual", "good"], ["30%+ above", "okay"], ["50%+ above", "low"]].map(([t, c]) => h("span", null, h("i", { style: `--c:var(--${c})` }), t))),
          chartTable(Object.entries(values).reverse().map(([k, v]) => [dayText(k), cap(changeText(v))]))];
}

export function loadDetail(range) {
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

export function metricDetail(m, range) {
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

export function howItWorks() {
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
    sec("Sleep", "Sleep consistency: from the last 14 nights with sleep (at least 3; nights with no sleep are left out, not counted as zero), the standard deviation of the time you fell asleep and of the time you woke, in minutes. Times are measured from noon, so 11 pm and 1 am average to midnight rather than noon. The average of the two is the variation: up to 30 minutes is steady, up to 60 fairly steady, more is irregular."),
    sec("Where the numbers come from", "The iPhone app reads Apple Health directly. A browser can't, so the web version uses the file the Health app exports, plus anything you type in the check-in. Typed numbers replace imported ones for that day."),
    sec("Privacy", "Strain has no servers, accounts or tracking. The web version reads your files inside this browser and keeps everything on this device unless you save a backup."),
  ];
}

/** The daily check-in: three questions, last night's sleep, and optional numbers from the Health app (CheckInView in CheckIn.swift). */
export function checkinSheet(day) {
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
export function welcomeSheet() {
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

/** Today screen: protein against its target and energy left; taps through to the Food tab (iPhone: TodayFoodCard). */
function todayFoodCard() {
  const day = today(), s = E.daySummary(entriesOn(day), exerciseKcalOn(day), targetOf("kcal"), food.targets.proteinG, food.exerciseInBudget);
  const protein = `${Math.round(s.proteinG)} g`, of = s.proteinTargetG != null ? ` of ${Math.round(s.proteinTargetG)} g` : "";
  const energy = energyText(Math.abs(s.kcalLeft)), left = s.kcalLeft >= 0 ? "left" : "over";
  const openFood = openFoodToday;
  return card(
    h("button", { class: "item", type: "button", style: "flex-direction:column;align-items:stretch;padding:0",
                  "aria-label": `Food today: ${protein} protein${of}, ${energy} ${left}. Opens the Food tab`, onclick: openFood },
      header("Food today", { color: "energy", glyph: "🍽", chevron: true }),
      h("div", { class: "tiles", "aria-hidden": "true", style: "grid-template-columns:repeat(auto-fit,minmax(140px,1fr))" }, tile("Protein", protein, of ? of.trim() : "no target"), tile("Energy", energy, left)),
      s.proteinShare != null && h("div", { class: "bar-track", "aria-hidden": "true" },
        h("div", { style: `width:${Math.max(2, s.proteinShare * 100)}%;background:var(--energy)` }))),
    // Food settings needs a profile first; without one the Food tab asks for it.
    s.proteinTargetG == null && h("button", { class: "item", type: "button", onclick: food.profile ? () => openSheet("Food settings", foodSettings) : openFood },
      h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, "Set a protein target")), h("span", { class: "chev", "aria-hidden": "true" }, "›")));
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
/** Minutes after noon as a time. Set by the clock, so it isn't an hour off on the day the clocks change. */
const clock = minutesFromNoon => timeText(E.keyToDate(today()).setHours(12, Math.round(minutesFromNoon)));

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
    t && caption(`${t.sentence} Going to bed and waking at similar times each day helps you feel rested, even with the same hours of sleep. Steady: within about 30 minutes.`),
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
