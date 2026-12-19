// Opens the web version in Chromium and goes through every tab, empty and with a month of data, failing on
// any script error. Catches what the maths tests can't: a screen file that throws, a broken import, a
// missing export after moving code between docs/*.js files.
// Run with: TZ=UTC node --test web-tests/browser/smoke.test.js   (needs Playwright with Chromium; see .github/workflows/ci.yml)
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

async function visitEveryTab(page, problems) {
  for (const [hash, title] of TABS) {
    await page.click(`.tabs a[data-tab="${hash}"]`);
    await page.waitForFunction(h => document.querySelector(`.tabs a[data-tab="${h}"]`).getAttribute("aria-current") === "page", hash);
    assert.equal(await page.textContent("#title"), title);
    assert.ok((await page.locator("#view > .stack > *").count()) > 0, `${title} drew nothing`);
    assert.deepEqual(problems, [], `on ${title}`);
  }
}

test("first visit: welcome, then every tab", async t => {
  const { page, problems } = await open(t);
  await page.waitForSelector("#sheet[open]");
  assert.equal(await page.textContent("#sheet-title"), "Welcome to Strain");
  await page.click("#sheet-body button:has-text('Start')");
  await page.waitForSelector("#sheet:not([open])", { state: "attached" });
  await visitEveryTab(page, problems);
});

/** Four weeks of strength sessions, in the backup format the iPhone app restores. */
function seed({ now, routine = false }) {
  const REF = 978307200, ref = ms => ms / 1000 - REF, id = () => crypto.randomUUID().toUpperCase();
  const ex = (name, kind, perArm = false) => ({ id: id(), name, kind, perArm, isArchived: false, createdAt: ref(now - 40 * 864e5) });
  const exercises = [ex("Push-ups", "bodyweight"), ex("Bench press", "weighted"), ex("Bicep curls", "weighted", true)];
  const sessions = [];
  for (let d = 28; d >= 1; d -= 2) {
    const at = now - d * 864e5;
    sessions.push({ id: id(), date: ref(at), durationMinutes: 45, effort: 6 + (d % 3), sets: exercises.flatMap((e, i) =>
      [0, 1, 2].map(k => ({ id: id(), exerciseID: e.id, reps: 8 + k + (28 - d) / 4 | 0, weightKg: e.kind === "bodyweight" ? 0 : 20 + i * 20 + (28 - d) / 2,
                            note: "", createdAt: ref(at + (i * 3 + k) * 120e3) })))});
  }
  const data = { format: "strain-backup", version: 1, exportedAt: ref(now), sleepTargetHours: 8, exercises, sessions, checkIns: [],
                 routines: routine ? [{ id: id(), name: "Upper", exerciseIDs: [exercises[1].id, exercises[0].id, exercises[2].id], createdAt: ref(now - 30 * 864e5) }] : [] };
  if (!localStorage.getItem("strain.web.data")) {
    localStorage.setItem("strain.web.data", JSON.stringify(data));
    localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg" }));
  }
}

test("a month of data: CSV import, log a set, then every tab", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  assert.equal(await page.locator("#sheet[open]").count(), 0, "returning users skip the welcome");

  const days = Array.from({ length: 21 }, (_, i) => new Date(Date.now() - (21 - i) * 864e5).toISOString().slice(0, 10));
  const csv = ["date,sleep_hours,resting_hr,hrv_ms,active_kcal",
               ...days.map((d, i) => `${d},${(6.5 + (i % 4) * 0.5).toFixed(1)},${52 + (i % 5)},${55 + (i % 7) * 2},${400 + i * 10}`)].join("\n");
  await page.click(`.tabs a[data-tab="settings"]`);
  await page.click("button:has-text('Import from Apple Health')");
  await page.fill("#csv-paste", csv);
  await page.click("#sheet-body button:has-text('Check my CSV')");
  await page.click(`#sheet-body button:has-text('Import ${days.length} days')`);
  await page.waitForSelector(`#toast:has-text('Imported ${days.length} days')`);
  if (await page.locator("#sheet[open]").count()) await page.click("#sheet-done");

  await page.click(`.tabs a[data-tab="log"]`);
  await page.click("button:has-text('+ Add set')");
  await page.waitForSelector("#toast:has-text('Added:')");

  await visitEveryTab(page, problems);
});

test("start a routine in one tap, reorder and skip for today, then end it", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now(), routine: true } });
  const chips = () => page.locator(".chips .chip").allTextContents();
  await page.click(`.tabs a[data-tab="log"]`);
  await page.click("button:has-text('Start Upper')");
  assert.deepEqual(await chips(), ["Bench press", "Push-ups", "Bicep curls"]);
  assert.equal(await page.inputValue("#weight"), "53", "bench pre-filled from its last set");

  await page.click("button:has-text('Reorder or skip for today')");
  await page.click("#sheet-body button[aria-label='Skip Push-ups today']");
  await page.click("#sheet-body button[aria-label='Move Bicep curls up']");
  await page.click("#sheet-done");
  assert.deepEqual(await chips(), ["Bicep curls", "Bench press"]);

  await page.click("button:has-text('+ Add set')");
  await page.waitForSelector("#toast:has-text('Added:')");
  assert.equal(await page.textContent("button.link.strong"), "Next: Bicep curls", "bench (still selected) is done, so curls are next");

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("strain.web.data")).routines[0].exerciseIDs.length);
  assert.equal(saved, 3, "the saved routine keeps all its exercises");

  await page.click("button:has-text('Reorder or skip for today')");
  await page.click("#sheet-body button:has-text('End routine')");
  await page.waitForSelector("button:has-text('Start Upper')");
  assert.equal((await chips()).length, 3);
  assert.deepEqual(problems, []);
});

test("training calendar: shaded days with words, tap one for its sessions", async t => {
  const now = Date.now();
  const { page, problems } = await open(t, { fn: seed, arg: { now } });
  await page.click(`.tabs a[data-tab="workouts"]`);
  await page.click(".segmented button:has-text('Calendar')");
  // Sessions every other day with effort 6–8, so this month or last has days marked Mod or Hard.
  let days = page.locator("button.cal-day");
  if (!(await days.count())) { await page.click("button[aria-label='Previous month']"); days = page.locator("button.cal-day"); }
  assert.ok((await days.count()) > 0, "some days are marked");
  for (const word of await days.locator("small").allTextContents()) assert.ok(["Mod", "Hard"].includes(word), word);
  assert.match(await days.first().getAttribute("aria-label"), /1 workout, hardest effort [678] of 10, (moderate|hard)\. Shows sessions/);
  await days.first().click();
  await page.waitForSelector("#sheet[open]");
  await page.click("#sheet-body button:has-text('Strength session')");
  await page.waitForSelector("#sheet-title:has-text('Strength session')");
  await page.click("#sheet-done");
  await page.click("button[aria-label='Next month']");
  assert.deepEqual(problems, []);
});
