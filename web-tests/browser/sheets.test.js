// Opens every sheet the web version can show, with no data and with a month of made-up data, and closes each one
// with its Done button and with Escape. Fails on any script error, console error or failed request.
// The sheet list comes from: grep -o 'openSheet("[^"]*"' docs/*.js
// Run with: TZ=UTC node --test web-tests/browser/sheets.test.js   (needs Playwright with Chromium; see .github/workflows/ci.yml)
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

/** A month of made-up data in every store: strength sessions, a routine, check-ins, a Health import, food. Runs in the page. */
function seedMonth({ now }) {
  if (localStorage.getItem("strain.web.data")) return;
  const DAY = 864e5, REF = 978307200, ref = ms => ms / 1000 - REF, id = () => crypto.randomUUID().toUpperCase();
  const key = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const ex = (name, kind, perArm = false) => ({ id: id(), name, kind, perArm, isArchived: false, createdAt: ref(now - 40 * DAY) });
  const exercises = [ex("Push-ups", "bodyweight"), ex("Bench press", "weighted"), ex("Bicep curls", "weighted", true)];
  const sessions = [], checkIns = [], days = {}, sleepNights = {}, workouts = [], entries = [], exercise = [], weighIns = [];
  for (let d = 28; d >= 0; d--) {
    const at = now - d * DAY, day = key(at);
    if (d >= 1 && d % 2 === 0)
      sessions.push({ id: id(), date: ref(at - 3600e3), durationMinutes: 45, effort: 6 + (d % 3), sets: exercises.flatMap((e, i) =>
        [0, 1, 2].map(k => ({ id: id(), exerciseID: e.id, reps: 8 + k, weightKg: e.kind === "bodyweight" ? 0 : 20 + i * 20 + (28 - d) / 2,
                              note: "", createdAt: ref(at - 3600e3 + (i * 3 + k) * 120e3) }))) });
    if (d % 3 === 0) checkIns.push({ day, sleepQuality: 3 + (d % 2), energy: 3, soreness: 2 });
    days[day] = { hrvMs: 50 + (d % 7) * 2, restingHR: 52 + (d % 5), sleepHours: 6.8 + (d % 4) * 0.3, activeEnergyKcal: 350 + (d % 6) * 40, heartRate: 70 };
    const end = at - 8 * 3600e3;
    sleepNights[day] = { start: end - 7.5 * 3600e3, end, hours: { deep: 1.1, rem: 1.6, core: 4.2, unspecified: 0, awake: 0.4 } };
    if (d % 4 === 1) workouts.push({ name: d % 8 === 1 ? "Outdoor run" : "Walk", start: at - 5 * 3600e3, end: at - 4.4 * 3600e3,
                                     durationMinutes: 36, energyKcal: 310, averageHeartRate: 138 });
    entries.push({ id: id(), day, meal: "breakfast", name: "Porridge", kcal: 320, proteinG: 11, carbsG: 54, fatG: 7, per100: null, source: null, createdAt: at },
                 { id: id(), day, meal: "lunch", name: "Toast", unit: "g", qty: 1, portion: null, amount: 80, kcal: 210, proteinG: 7, carbsG: 38, fatG: 2,
                   per100: { kcal: 262, proteinG: 9, carbsG: 47, fatG: 2.5 }, source: "food:F1", createdAt: at + 1 });
    if (d % 2 === 0) exercise.push({ id: id(), day, name: "Bike to work", kcal: 180, minutes: 30 });
    if (d % 2 === 1) weighIns.push({ day, kg: 74 + (d % 3) * 0.2 });
  }
  const data = { format: "strain-backup", version: 1, exportedAt: ref(now), sleepTargetHours: 8, exercises, sessions, checkIns,
                 routines: [{ id: id(), name: "Upper", exerciseIDs: exercises.map(e => e.id), createdAt: ref(now - 30 * DAY) }] };
  const health = { imported: { days, sleepNights, nightVitals: {}, workouts, importedAt: now - DAY, notes: [] }, manual: {} };
  const food = { profile: { startWeightKg: 75, heightCm: 178, setAt: now - 30 * DAY }, targets: { kcal: 2300, proteinG: 140, carbsG: 260, fatG: 70 },
                 energyUnit: "kcal", exerciseInBudget: false, weighIns, entries, exercise,
                 foods: [{ id: "F1", name: "Toast", unit: "g", per100: { kcal: 262, proteinG: 9, carbsG: 47, fatG: 2.5 }, barcode: "9300000000001", createdAt: now - 20 * DAY }] };
  localStorage.setItem("strain.web.data", JSON.stringify(data));
  localStorage.setItem("strain.web.health", JSON.stringify(health));
  localStorage.setItem("strain.web.food", JSON.stringify(food));
  localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg" }));
}

// ------------------------------------------------------------ how to reach each sheet

const tab = name => async page => {
  await page.click(`.tabs a[data-tab="${name}"]`);
  await page.waitForFunction(h => document.querySelector(`.tabs a[data-tab="${h}"]`).getAttribute("aria-current") === "page", name);
};
/** Clicks the first visible match; the sheet body is searched when a sheet is open. */
const tap = selector => async page => {
  const scope = (await page.locator("#sheet[open]").count()) ? "#sheet-body " : "#view ";
  await page.locator(scope + selector).first().click();
};
const sheetIs = title => async page => { await page.waitForSelector("#sheet[open]"); await page.waitForFunction(t => document.querySelector("#sheet-title").textContent === t, title); };

/** title, the steps that open it, and whether it can be reached with no data at all. */
const SHEETS = [
  ["Check-in", [tab("today"), tap("button[aria-label^='How do you feel?']")], true],
  ["Recovery", [tab("today"), tap("button[aria-label^='Recovery parts']")], true],
  ["Training load", [tab("today"), tap("button[aria-label^='Training load']")], true],
  ["How this works", [tab("today"), tap("button[aria-label='How this works']")], true],
  ["Past sessions", [tab("log"), tap("button[aria-label='Past sessions']")], true],
  ["Session", [tab("log"), tap("button[aria-label='Past sessions']"), sheetIs("Past sessions"), tap("button.item")], false],
  ["Routines", [tab("settings"), tap("button:has-text('Routines')")], true],
  ["New routine", [tab("settings"), tap("button:has-text('Routines')"), sheetIs("Routines"), tap("button:has-text('+ New routine')")], true],
  ["Exercises", [tab("settings"), tap("button:has-text('Manage exercises')")], true],
  ["Edit exercise", [tab("settings"), tap("button:has-text('Manage exercises')"), sheetIs("Exercises"), tap("button.item")], true],
  ["Add exercises", [tab("settings"), tap("button:has-text('Manage exercises')"), sheetIs("Exercises"), tap("button:has-text('+ Add exercise')")], true],
  ["New exercise", [tab("settings"), tap("button:has-text('Manage exercises')"), sheetIs("Exercises"), tap("button:has-text('+ Add exercise')"),
                    sheetIs("Add exercises"), tap("button:has-text('+ Make your own exercise')")], true],
  ["Import from Apple Health", [tab("settings"), tap("button:has-text('Import from Apple Health')")], true],
  ["Add Strain to your phone", [tab("settings"), tap("button:has-text('Add Strain to your phone')")], true],
  ["Strength session", [tab("workouts"), tap("button[aria-label^='Strength session,']")], false],
  ["Workout", [tab("workouts"), tap("button[aria-label^='Outdoor run,']")], false],
  // The Food tab asks for weight and height before anything else, so its sheets need data.
  ["Food settings", [tab("food"), tap("button:has-text('Food settings')")], false],
  ["Weight and height", [tab("food"), tap("button:has-text('Food settings')"), sheetIs("Food settings"), tap("button:has-text('Change weight and height')")], false],
  ["Daily targets", [tab("food"), tap("button:has-text('Food settings')"), sheetIs("Food settings"), tap("button:has-text('Type in your own numbers')")], false],
  ["Add food", [tab("food"), tap("button[aria-label='Add to Dinner']")], false],
  ["Quick add", [tab("food"), tap("button[aria-label='Add to Dinner']"), sheetIs("Add food"), tap("button:has-text('Quick add')")], false],
  ["New food", [tab("food"), tap("button[aria-label='Add to Dinner']"), sheetIs("Add food"), tap("button:has-text('Create a food')")], false],
  ["Scan a barcode", [tab("food"), tap("button[aria-label='Add to Dinner']"), sheetIs("Add food"), tap("button:has-text('Scan a barcode')")], false],
  ["Edit", [tab("food"), tap("button[aria-label^='Toast,']")], false],
  ["Copy from a date", [tab("food"), tap("button[aria-label='Copy from a date to Breakfast']")], false],
  ["Weight", [tab("food"), tap("button:has-text('Log weight'), button:has-text('Change weight')")], false],
  ["Log exercise", [tab("food"), tap("button:has-text('+ Log exercise')")], false],
  ["Exercise", [tab("food"), tap("button.item:has-text('Bike to work')")], false],
];
// Welcome to Strain opens by itself on a first visit; it has its own test below.
const ALL = ["Welcome to Strain", ...SHEETS.map(([t]) => t)];

test("the list covers every sheet title in docs/*.js", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const titles = new Set();
  for (const f of readdirSync(docs).filter(f => f.endsWith(".js")))
    for (const [, t] of readFileSync(new URL(f, docs), "utf8").matchAll(/openSheet\("([^"]*)"/g)) titles.add(t);
  assert.deepEqual([...titles].sort(), [...new Set(ALL)].sort());
});

const isOpen = page => page.evaluate(() => document.querySelector("#sheet").open);

async function openSheetBy(page, title, steps) {
  if (await isOpen(page)) await page.click("#sheet-done");
  for (const step of steps) await step(page);
  await sheetIs(title)(page);
  assert.ok((await page.locator("#sheet-body > .stack > *").count()) > 0, `${title} drew nothing`);
}

async function everySheet(t, page, problems, withData) {
  for (const [title, steps, empty] of SHEETS) {
    if (!withData && !empty) continue;
    await t.test(title, async () => {
      await openSheetBy(page, title, steps);
      await page.click("#sheet-done");
      await page.waitForFunction(() => !document.querySelector("#sheet").open);

      await openSheetBy(page, title, steps);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("#sheet").open);
      assert.deepEqual(problems, [], `on ${title}`);
    });
  }
}

test("first visit: the welcome closes with Done and with Escape", async t => {
  for (const close of [p => p.click("#sheet-done"), p => p.keyboard.press("Escape")]) {
    const { page, problems } = await open(t);
    await sheetIs("Welcome to Strain")(page);
    await close(page);
    await page.waitForFunction(() => !document.querySelector("#sheet").open);
    assert.deepEqual(problems, []);
  }
});

test("no data: every sheet that can open, opens and closes cleanly", async t => {
  const { page, problems } = await open(t, { fn: () => localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg" })) });
  assert.equal(await isOpen(page), false);
  await everySheet(t, page, problems, false);
});

test("a month of data: every sheet opens and closes cleanly", async t => {
  const { page, problems } = await open(t, { fn: seedMonth, arg: { now: Date.now() } });
  assert.equal(await isOpen(page), false);
  await everySheet(t, page, problems, true);
});
