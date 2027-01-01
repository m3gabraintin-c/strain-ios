// Bugs that were fixed once and should stay fixed, each through the real page in Chromium. Made-up data only.
// Run with: TZ=UTC node --test web-tests/browser/fixes.test.js   (needs Playwright with Chromium; see .github/workflows/ci.yml)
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
const DAY = 864e5, REF = 978307200, ref = ms => ms / 1000 - REF;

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

/** The page with one bench press session of 60 kg two days ago. `now` stops at a fixed time until the test moves the clock. */
async function open(t, { now = Date.now(), timezoneId = "UTC", prefs = {}, health, hash = "#log" } = {}) {
  const context = await browser.newContext({ locale: "en-AU", timezoneId, serviceWorkers: "block" });
  t.after(() => context.close());
  const page = await context.newPage(), problems = [];
  page.on("pageerror", e => problems.push(`script error: ${e.message}`));
  await page.clock.install({ time: now });
  const at = ref(now - 2 * DAY);
  const data = { format: "strain-backup", version: 1, exportedAt: ref(now), sleepTargetHours: 8, checkIns: [], routines: [],
    exercises: [{ id: "BENCH", name: "Bench press", kind: "weighted", perArm: false, isArchived: false, createdAt: 0 }],
    sessions: [{ id: "S1", date: at, durationMinutes: 45, effort: 6, sets: [{ id: "A", exerciseID: "BENCH", reps: 5, weightKg: 60, note: "", createdAt: at + 60 }] }] };
  await page.addInitScript(({ data, prefs, health }) => {
    if (localStorage.getItem("strain.web.data")) return;
    localStorage.setItem("strain.web.data", JSON.stringify(data));
    localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg", ...prefs }));
    localStorage.setItem("strain.web.food", JSON.stringify({ profile: { startWeightKg: 75, heightCm: 178, setAt: 0 } }));
    if (health) localStorage.setItem("strain.web.health", JSON.stringify(health));
  }, { data, prefs, health });
  await page.goto(base + hash);
  const sessions = () => page.evaluate(() => JSON.parse(localStorage.getItem("strain.web.data")).sessions);
  return { page, problems, sessions };
}

test("the rest timer and personal-best notice go away without wiping what's being typed", async t => {
  const { page, problems } = await open(t, { prefs: { restSeconds: 30 } });
  await page.fill("#weight", "70");
  await page.click("button:has-text('+ Add set')");
  await page.waitForSelector(".best-notice");
  await page.fill("#note", "slow on the way");
  await page.click(".list .item:has-text('70 kg')");
  await page.fill("#edit-note", "half a no");
  await page.clock.runFor(6e3);
  assert.equal(await page.locator(".best-notice").count(), 0);
  assert.equal(await page.inputValue("#edit-note"), "half a no", "after the notice");
  await page.clock.runFor(30e3);
  assert.equal(await page.locator(".rest-bar").count(), 0);
  assert.equal(await page.inputValue("#edit-note"), "half a no", "after the rest timer");
  await page.click("#sheet-done");
  await page.selectOption("label:has-text('Effort') select", "7");   // redraws the page
  assert.equal(await page.inputValue("#note"), "slow on the way");
  await page.click("button:has-text('+ Add set')");
  assert.equal(await page.inputValue("#note"), "", "a logged note doesn't carry over");
  assert.deepEqual(problems, []);
});

test("in pounds, a weight that wasn't changed stays exactly the same", async t => {
  const { page, sessions } = await open(t, { prefs: { unit: "lb" } });
  assert.equal(await page.inputValue("#weight"), "132.28");
  await page.click("button:has-text('+ Add set')");
  assert.equal((await sessions())[1].sets[0].weightKg, 60);
  assert.equal(await page.locator(".best-notice").count(), 0, "the same weight isn't a personal best");
  await page.click(".list .item:has-text('132.3 lb')");
  await page.fill("#edit-note", "easy");
  await page.click("#sheet-body button:has-text('Save')");
  const set = (await sessions())[1].sets[0];
  assert.deepEqual([set.weightKg, set.note], [60, "easy"]);
});

test("moving a session to another day takes its sets along", async t => {
  const { page, sessions } = await open(t, { now: Date.parse("2026-03-20T12:00:00Z") });
  await page.click("button:has-text('Past sessions')");
  await page.click("#sheet-body .item");
  await page.fill("#sheet-body input[type=datetime-local]", "2026-03-04T12:00");
  await page.dispatchEvent("#sheet-body input[type=datetime-local]", "change");
  const [s] = await sessions();
  assert.equal(s.date, ref(Date.parse("2026-03-04T12:00:00Z")));
  assert.equal(s.sets[0].createdAt, s.date + 60);
});

test("a food opened for one meal, then for another, goes to the second", async t => {
  const { page } = await open(t, { hash: "#food" });
  await page.click("button[aria-label='Add to Breakfast']");
  await page.click("#sheet-body button:has-text('Quick add')");
  await page.click("#sheet-back");
  await page.click("#sheet-body button:has-text('Lunch')");
  await page.click("#sheet-body button:has-text('Quick add')");
  assert.equal(await page.locator("#sheet-body .btn.primary").textContent(), "Log to lunch");
});

test("usual sleep times are right on the day the clocks change", async t => {
  // Melbourne's clocks went forward at 2 am on 4 October 2026. Asleep 11 pm to 7 am on the three nights before.
  const sleepNights = Object.fromEntries([1, 2, 3].map(d => [`2026-10-0${d}`,
    { start: Date.parse(`2026-10-0${d}T07:00:00+10:00`) - 8 * 3600e3, end: Date.parse(`2026-10-0${d}T07:00:00+10:00`), hours: { core: 8 } }]));
  const days = Object.fromEntries(Object.keys(sleepNights).map(d => [d, { sleepHours: 8 }]));
  const { page } = await open(t, { now: Date.parse("2026-10-04T12:00:00+11:00"), timezoneId: "Australia/Melbourne", hash: "#trends",
    health: { imported: { days, sleepNights, nightVitals: {}, workouts: [], importedAt: 0, notes: [] }, manual: {} } });
  await page.click("#view button[aria-label^='Sleep']");
  const text = await page.textContent("#sheet-body");
  assert.match(text, /Usually asleep\s*11:00/);
  assert.match(text, /Usually awake\s*7:00/);
});
