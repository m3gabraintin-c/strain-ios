// Saves a backup of a month of made-up data through the Settings screen's own button, restores the file in a
// fresh browser with no data through the same screen, and checks the stored data matches the original. Then
// restores the same file again and checks nothing is duplicated.
// Run with: TZ=UTC node --test web-tests/browser/backup.test.js   (needs Playwright with Chromium; see .github/workflows/ci.yml)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, normalize } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../../docs/", import.meta.url);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
                ".webmanifest": "application/manifest+json", ".png": "image/png" };
const TABS = [["today", "Today"], ["log", "Log"], ["food", "Food"], ["workouts", "Workouts"], ["trends", "Trends"], ["settings", "Settings"]];

let server, base, browser;
before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
    try {
      const body = await readFile(new URL(path, docs));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

/** A page that records every uncaught error, console error and failed request. */
async function open(t, init) {
  const context = await browser.newContext({ locale: "en-AU", timezoneId: "UTC" });
  t.after(() => context.close());
  if (init) await context.addInitScript(init.fn, init.arg);
  const page = await context.newPage(), problems = [];
  page.on("pageerror", e => problems.push(`script error: ${e.message}`));
  page.on("console", m => { if (m.type() === "error") problems.push(`console error: ${m.text()}`); });
  page.on("requestfailed", r => problems.push(`request failed: ${r.url()}`));
  page.on("response", r => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  await page.goto(base);
  return { page, problems };
}

/**
 * A month of made-up data in every store, written in the same shape the app itself stores, so a restore
 * should give it back unchanged. Exercise names differ from the three a new install starts with. Runs in the page.
 */
function seedMonth({ now }) {
  if (localStorage.getItem("strain.web.data")) return;
  const DAY = 864e5, REF = 978307200, ref = ms => ms / 1000 - REF;
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const key = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const ex = (name, kind, perArm = false) => ({ id: id(), name, kind, perArm, isArchived: false, createdAt: ref(now - 40 * DAY) });
  const exercises = [ex("Dips", "bodyweight"), ex("Bench press", "weighted"), ex("Hammer curls", "weighted", true)];
  exercises.push({ ...ex("Old lunges", "weighted"), isArchived: true });
  const sessions = [], checkIns = [], days = {}, sleepNights = {}, nightVitals = {}, workouts = [], entries = [], exercise = [], weighIns = [], manual = {};
  for (let d = 28; d >= 0; d--) {
    const at = now - d * DAY, day = key(at);
    if (d >= 1 && d % 2 === 0)
      sessions.push({ id: id(), date: ref(at - 3600e3), durationMinutes: d % 6 ? 45 : null, effort: d % 8 ? 6 + (d % 3) : null, sets: exercises.slice(0, 3).flatMap((e, i) =>
        [0, 1, 2].map(k => ({ id: id(), exerciseID: e.id, reps: 8 + k, weightKg: e.kind === "bodyweight" ? (k === 2 ? 5 : 0) : 20 + i * 20 + (28 - d) / 2,
                              note: k === 1 ? "felt strong, \"easy\"" : "", createdAt: ref(at - 3600e3 + (i * 3 + k) * 120e3) }))) });
    if (d % 3 === 0) checkIns.push({ day, sleepQuality: 3 + (d % 2), energy: 3, soreness: 2 });
    // Some days have no HRV or no active energy: missing, not 0.
    days[day] = { restingHR: 52 + (d % 5), sleepHours: 6.8 + (d % 4) * 0.25, heartRate: 70, ...(d % 5 ? { hrvMs: 50 + (d % 7) * 2 } : {}), ...(d % 4 ? { activeEnergyKcal: 350 + d * 10 } : {}) };
    const end = at - 8 * 3600e3;
    sleepNights[day] = { start: end - 7.5 * 3600e3, end, hours: { deep: 1.25, rem: 1.5, core: 4.25, unspecified: 0, awake: 0.5 } };
    if (d % 7 === 0) nightVitals[day] = { breathsPerMinute: 14.5, oxygenPercent: 96 };
    if (d % 4 === 1) workouts.push({ id: `${at - 5 * 3600e3}-HKWorkoutActivityTypeRunning`, name: "Outdoor run", start: at - 5 * 3600e3, durationMinutes: 36,
                                     energyKcal: 310, averageHeartRate: 138, maxHeartRate: d % 8 === 1 ? 171 : null, distanceKm: d % 8 === 1 ? 6.25 : null,
                                     heartRates: [[0, 95], [600, 140], [1200, 152]] });
    entries.push({ id: id(), day, meal: "breakfast", name: "Porridge", kcal: 320, proteinG: 11, carbsG: 54, fatG: null,
                   per100: null, unit: null, qty: null, portionAmount: null, portion: null, source: null, createdAt: ref(at) },
                 { id: id(), day, meal: "lunch", name: "Toast", kcal: 210, proteinG: 7.2, carbsG: 37.6, fatG: 2,
                   per100: { kcal: 262.5, proteinG: 9, carbsG: 47, fatG: 2.5 }, unit: "g", qty: 2, portionAmount: 40, portion: "slice", source: "food:00000000-0000-4000-8000-999999999999", createdAt: ref(at) + 1 });
    if (d % 2 === 0) exercise.push({ id: id(), day, name: "Bike to work", kcal: 180, minutes: d % 4 ? 30 : null, createdAt: ref(at) + 2 });
    if (d % 2 === 1) weighIns.push({ day, kg: 74 + (d % 3) * 0.2 });
  }
  manual[key(now - 3 * DAY)] = { sleepHours: 7.5 };          // typed over the import
  manual[key(now - 40 * DAY)] = { hrvMs: 61, restingHR: 49 }; // typed in before the import
  const data = { format: "strain-backup", version: 1, exportedAt: ref(now), sleepTargetHours: 8, exercises, sessions, checkIns,
                 routines: [{ id: id(), name: "Upper", exerciseIDs: exercises.slice(0, 3).map(e => e.id), createdAt: ref(now - 30 * DAY) }] };
  const health = { imported: { days, importedAt: now - DAY, workouts: workouts.reverse(), sleepNights, nightVitals }, manual };
  const food = { profile: { startWeightKg: 75, heightCm: 178, setAt: ref(now - 30 * DAY) }, targets: { kcal: 2300, proteinG: 140, carbsG: 260 },
                 energyUnit: "kJ", exerciseInBudget: true, entries, exercise, weighIns,
                 favourites: ["food:00000000-0000-4000-8000-999999999999"],
                 foods: [{ id: "00000000-0000-4000-8000-999999999999", name: "Toast", unit: "g", per100: { kcal: 262.5, proteinG: 9, carbsG: 47, fatG: 2.5 },
                           servingAmount: 40, servingName: "slice", barcode: "9300000000001", createdAt: ref(now - 20 * DAY) }] };
  localStorage.setItem("strain.web.data", JSON.stringify(data));
  localStorage.setItem("strain.web.health", JSON.stringify(health));
  localStorage.setItem("strain.web.food", JSON.stringify(food));
  localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg" }));
}

const stored = page => page.evaluate(() => Object.fromEntries(["data", "health", "food"].map(k => [k, JSON.parse(localStorage.getItem(`strain.web.${k}`))])));
const STARTER = ["Bicep curls", "Pull-ups", "Push-ups"];   // a new install's exercises (fresh() in docs/ui.js)

async function restore(page, file) {
  await page.click(`.tabs a[data-tab="settings"]`);
  const chooser = page.waitForEvent("filechooser");
  await page.click("button:has-text('Restore from backup')");   // asks to confirm first; accepted below
  await (await chooser).setFiles(file);
  const toast = page.locator("#toast:has-text('Restore complete')");
  await toast.waitFor();
  return toast.textContent();
}

/** The restored stores, with the starter exercises a new install begins with set aside. */
function withoutStarter(after, original) {
  const own = new Set(original.data.exercises.map(e => e.id));
  const starter = after.data.exercises.filter(e => !own.has(e.id));
  assert.deepEqual(starter.map(e => e.name).sort(), STARTER, "only the starter exercises are extra");
  const { exportedAt: _a, ...data } = { ...after.data, exercises: after.data.exercises.filter(e => own.has(e.id)) };
  return { ...after, data };
}

test("a backup saved in Settings restores exactly in a fresh browser, and a second restore adds nothing", async t => {
  // 1. A month of data; save a backup with the Settings screen's button.
  const a = await open(t, { fn: seedMonth, arg: { now: Date.now() } });
  await a.page.click(`.tabs a[data-tab="settings"]`);
  const download = a.page.waitForEvent("download");
  await a.page.click("button:has-text('Export full backup (JSON)')");
  const file = await (await download).path();
  assert.match((await download).suggestedFilename(), /^strain-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const original = await stored(a.page);
  assert.equal(original.data.sessions.length, 14);
  assert.deepEqual(a.problems, []);

  // 2. A fresh browser with no data: close the welcome, restore the file through Settings.
  const b = await open(t);
  b.page.on("dialog", d => d.accept());
  await b.page.waitForSelector("#sheet[open]");
  await b.page.click("#sheet-done");
  const first = await restore(b.page, file);
  const n = original.data.exercises.length + original.data.sessions.length + original.data.sessions.reduce((s, x) => s + x.sets.length, 0)
    + original.data.routines.length + original.data.checkIns.length
    + original.food.foods.length + original.food.entries.length + original.food.exercise.length + original.food.weighIns.length;
  assert.match(first, new RegExp(`Restore complete\\. ${n} new entries added`));

  const once = await stored(b.page);
  const { exportedAt: _o, ...originalData } = original.data;
  const restored = withoutStarter(once, original);
  assert.deepEqual(restored.data, originalData, "sets, sessions, exercises, routines, check-ins and sleep target");
  assert.deepEqual(restored.health, original.health, "Apple Health import and typed-in health numbers");
  assert.deepEqual(restored.food, original.food, "food profile, targets, settings, My Foods, entries, exercise and weigh-ins");

  // 3. The same file again: nothing new, nothing duplicated, nothing changed.
  await b.page.evaluate(() => { document.querySelector("#toast").textContent = ""; });   // so the next wait sees the new toast
  const second = await restore(b.page, file);
  assert.match(second, /Restore complete\. 0 new entries added/);
  const twice = await stored(b.page);
  const { exportedAt: _t1, ...twiceData } = twice.data, { exportedAt: _t2, ...onceData } = once.data;
  assert.deepEqual(twiceData, onceData);
  assert.deepEqual(twice.health, once.health);
  assert.deepEqual(twice.food, once.food);
  assert.deepEqual(b.problems, []);
});
