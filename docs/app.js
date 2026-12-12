// Strain web: the iPhone app's six screens in a browser. The maths is engine.js (a tested port of
// StrainCore); the log is stored in the app's own backup format so a web export restores in the app.
import * as E from "./engine.js";
import { checkHealthCSV, HISTORY_DAYS, importHealthExport, parseHealthCSV } from "./health.js";
import { $, caption, card, changed, db, drawSheet, exById, food, formatted, h, header, health, meta, nowRef, num, openSheet, plural,
  popSheet, prefs, refToMs, REPO, save, segmented, setData, setsOf, sleepTarget, tapCard, toast, today, unit, uuid,
  workouts } from "./ui.js";
import { checkinSheet, howItWorks, renderToday, welcomeSheet } from "./today.js";
import { renderLog, routineById, routinesSheet } from "./log.js";
import { renderWorkouts, showProgress } from "./workouts.js";
import { renderTrends } from "./trends.js";
import { MEAL_NAME, renderFood } from "./food.js";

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

export function importSheet() {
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
export function exportBackup() {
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
    setData(...JSON.parse(before));                           // never keep a half-merged log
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
export let shownTab = null, updateReady = false;   // updateReady: see "updates for everyone"
export function refresh() {
  if (location.hash === "#progress") { showProgress(); history.replaceState(null, "", "#workouts"); }   // old links and bookmarks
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
const RELEASE_FILES = ["index.html", "app.js", "ui.js", "today.js", "log.js", "workouts.js", "trends.js", "food.js", "engine.js", "health.js", "style.css"];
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
