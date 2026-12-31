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
  page.on("requestfailed", r => {
    // A test that reloads straight away cuts off the page's background check for a new release (HEAD requests in app.js).
    if (r.method() === "HEAD" && r.failure()?.errorText === "net::ERR_ABORTED") return;
    problems.push(`request failed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`);
  });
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

test("set types: warm-ups stay out of records and load, and travel through CSV and backup", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem("strain.web.data")));
  const add = async (weight, type) => {
    await page.fill("#weight", String(weight));
    if (type) await page.selectOption("#set-type", type);
    await page.click("button:has-text('+ Add set')");
    await page.waitForFunction(w => JSON.parse(localStorage.getItem("strain.web.data")).sessions.some(s => s.sets.some(x => x.weightKg === w)), weight);
  };
  await page.click(`.tabs a[data-tab="log"]`);
  await page.click(".chips .chip:has-text('Bench press')");
  await add(300, "warmup");
  assert.equal(await page.locator(".best-notice").count(), 0, "a warm-up is never a personal best");
  assert.equal(await page.inputValue("#set-type"), "normal", "the menu goes back to normal");
  await page.fill("input[type=number][max='600']", "40"); await page.keyboard.press("Tab");
  await page.waitForSelector("text=Only warm-ups so far");
  await page.waitForSelector("button:has-text('(warm-up)')");

  await page.click(".chips .chip:has-text('Push-ups')");
  await page.click(".chips .chip:has-text('Bench press')");
  assert.equal(await page.inputValue("#weight"), "53", "pre-filled from the last set that wasn't a warm-up");
  await add(100, "failure");
  await page.waitForSelector(".best-notice:has-text('100 kg')");
  assert.equal(await page.locator("text=Only warm-ups so far").count(), 0);

  // Change it afterwards, from the session list.
  await page.click(".list .item:has-text('To failure')");
  await page.selectOption("#edit-type", "drop");
  await page.click("#sheet-body button:has-text('Save')");
  await page.waitForSelector(".list .item:has-text('Drop set')");

  await page.click(`.tabs a[data-tab="workouts"]`);
  await page.click(".segmented button:has-text('Progress')");
  await page.click("button.card:has-text('Bench press')");
  assert.match(await page.textContent("#sheet-body"), /100 kg × \d+Best set/);
  assert.match(await page.textContent("#sheet-body"), /Warm-ups aren't counted on this page/);
  await page.click("#sheet-done");

  await page.click(`.tabs a[data-tab="settings"]`);
  const save = async label => { const [d] = await Promise.all([page.waitForEvent("download"), page.click(`button:has-text('${label}')`)]); return readFile(await d.path(), "utf8"); };
  const lines = (await save("Export sets (CSV)")).trim().split("\n");
  assert.match(lines[0], /,effort,set_type$/);
  assert.deepEqual(lines.slice(-2).map(l => l.split(",").at(-1)), ["warmup", "drop"]);
  assert.match(lines[1], /,normal$/, "sets from before set types");

  const backup = await save("Export full backup (JSON)");
  assert.deepEqual(JSON.parse(backup).sessions.at(-1).sets.map(x => x.type), ["warmup", "drop"]);
  const before = await data();
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("strain.web.data")); d.sessions.pop(); localStorage.setItem("strain.web.data", JSON.stringify(d)); });
  await page.reload();
  page.on("dialog", d => d.accept());
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("button:has-text('Restore from backup')")]);
  await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await page.waitForFunction(n => JSON.parse(localStorage.getItem("strain.web.data")).sessions.length === n, before.sessions.length);
  assert.deepEqual((await data()).sessions.at(-1).sets.map(x => x.type), ["warmup", "drop"]);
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

test("favourite and recent foods come first, with the last amount filled in", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  await page.evaluate(() => {
    const per100 = { kcal: 100, proteinG: 5, carbsG: 10, fatG: 2 }, day = "2026-01-05";
    const entries = Array.from({ length: 12 }, (_, i) => ({ id: `E${i}`, day, meal: "lunch", name: `Food ${i}`, kcal: 150, per100, unit: "g",
      qty: 1.5, portion: "1 bowl", portionAmount: 100, source: null, createdAt: i }));   // Food 11 is the newest
    localStorage.setItem("strain.web.food", JSON.stringify({ profile: { startWeightKg: 75, heightCm: 178, setAt: 0 }, entries }));
  });
  await page.reload();
  await page.click(`.tabs a[data-tab="food"]`);
  await page.click("button[aria-label='Add to Lunch']");
  const lists = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#add-results h3")]
    .map(x => [x.textContent, [...x.nextElementSibling.querySelectorAll(".item b")].map(b => b.textContent)])));
  const names = (...n) => n.map(i => `Food ${i}`);
  assert.deepEqual(await lists(), { Recent: names(11, 10, 9, 8, 7, 6, 5, 4, 3, 2) });

  await page.click("button[aria-label='Favourite Food 5']");
  assert.deepEqual(await lists(), { Favourites: names(5), Recent: names(11, 10, 9, 8, 7, 6, 4, 3, 2, 1) });
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Favourite Food 5", "the star keeps focus");
  assert.equal(await page.getAttribute("button[aria-label='Favourite Food 5']", "aria-pressed"), "true");

  await page.click("#add-results .item:has-text('Food 5')");
  assert.equal(await page.inputValue("#sheet-body input[type=number]"), "1.5");
  assert.equal(await page.locator("#sheet-body select option:checked").textContent(), "1 bowl (100 g)");
  await page.click("#sheet-body button:has-text('Add to lunch')");
  await page.waitForSelector("#toast:has-text('Added Food 5 to lunch.')");

  await page.reload();   // the star is saved
  await page.click("button[aria-label='Add to Lunch']");
  assert.deepEqual((await lists()).Favourites, names(5));
  await page.click("button[aria-label='Favourite Food 5']");
  assert.deepEqual(await lists(), { Recent: names(5, 11, 10, 9, 8, 7, 6, 4, 3, 2) });
  assert.deepEqual(problems, []);
});

test("a meal can be copied from yesterday or a date, and undone", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const original = { day: day(1), meal: "breakfast", name: "Toast", kcal: 200, proteinG: 8, carbsG: 30, fatG: 4, unit: "g",
    per100: { kcal: 250, proteinG: 10, carbsG: 37.5, fatG: 5 }, qty: 2, portion: "1 slice", portionAmount: 40, source: "food:F1" };
  const quick = { ...original, name: "Quick add", kcal: 90, proteinG: null, carbsG: null, fatG: null, unit: null, per100: null, qty: null, portion: null, portionAmount: null, source: null };
  const start = [{ ...quick, id: "B", createdAt: 2 }, { ...original, id: "A", createdAt: 1 },   // stored out of order: A was logged first
    { ...original, id: "C", day: day(5), meal: "dinner", name: "Rice", createdAt: 0 }, { ...original, id: "D", day: day(1), meal: "lunch", createdAt: 3 }];
  await page.evaluate(entries => localStorage.setItem("strain.web.food", JSON.stringify({ profile: { startWeightKg: 75, heightCm: 178, setAt: 0 }, entries })), start);
  await page.reload();
  await page.click(`.tabs a[data-tab="food"]`);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("strain.web.food")).entries);
  const added = async () => (await saved()).filter(e => !["A", "B", "C", "D"].includes(e.id));

  await page.click("button[aria-label='Copy from yesterday to Breakfast']");
  await page.waitForSelector("#toast:has-text('Copied 2 foods to breakfast.')");
  const copies = await added();
  assert.deepEqual(copies.map(({ id, createdAt, ...e }) => e), [{ ...original, day: day(0) }, { ...quick, day: day(0) }], "same food and amounts, today, in the order eaten");
  assert.ok(copies[0].createdAt < copies[1].createdAt && copies[0].id !== copies[1].id);
  await page.click("#toast button:has-text('Undo')");
  await page.waitForSelector("#toast:has-text('Copy undone.')");
  assert.deepEqual(await saved(), start, "undo leaves the log as it was");

  // Dinner wasn't logged yesterday; the date sheet starts on the last day it was.
  assert.equal(await page.isDisabled("button[aria-label='Copy from yesterday to Dinner']"), true);
  await page.click("button[aria-label='Copy from a date to Dinner']");
  const date = "#sheet-body input[type=date]", copy = "#sheet-body .btn.primary";
  assert.equal(await page.inputValue(date), day(5));
  assert.equal(await page.textContent(copy), "Copy 1 food to dinner");
  await page.fill(date, day(1));
  await page.waitForSelector("#sheet-body >> text=No dinner logged on");
  assert.equal(await page.isDisabled(copy), true);
  await page.fill(date, day(0));
  await page.waitForSelector("#sheet-body >> text=That's the day you're copying to.");
  await page.fill(date, day(5));
  await page.click(copy);
  await page.waitForSelector("#toast:has-text('Copied 1 food to dinner.')");
  assert.deepEqual((await added()).map(e => [e.name, e.day, e.meal]), [["Rice", day(0), "dinner"]]);
  await page.click("#toast button:has-text('Undo')");
  assert.deepEqual(await saved(), start);

  await page.click("button[aria-label='Previous day']");   // on an earlier day, "yesterday" would be the wrong word
  assert.equal(await page.textContent("button[aria-label='Copy from the day before to Lunch']"), "Copy from the day before");
  assert.deepEqual(problems, []);
});

test("the food CSV adds up to the totals on the Food tab", async t => {
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  const today = new Date().toISOString().slice(0, 10);
  await page.click(`.tabs a[data-tab="settings"]`);
  assert.equal(await page.locator("button:has-text('Export food log (CSV)')").count(), 0, "nothing to export yet");

  const entries = Array.from({ length: 12 }, (_, i) => ({ id: `E${i}`, day: today, meal: ["breakfast", "lunch", "dinner", "snacks"][i % 4], name: `Food ${i}, plain`,
    kcal: 100 / 3 + i * 7.7, proteinG: i % 5 ? i / 7 : null, carbsG: i / 3, fatG: i / 9, unit: i % 3 ? "g" : "ml",
    per100: { kcal: 50, proteinG: null, carbsG: null, fatG: null }, qty: 1.5, portion: null, portionAmount: 40, source: null, createdAt: i }));
  await page.evaluate(entries => localStorage.setItem("strain.web.food", JSON.stringify({ profile: { startWeightKg: 75, heightCm: 178, setAt: 0 }, entries })), entries);
  await page.reload();
  const [file] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Export food log (CSV)')")]);
  assert.equal(file.suggestedFilename(), `strain-food-${today}.csv`);
  const lines = (await readFile(await file.path(), "utf8")).trimEnd().split("\n").slice(1);
  assert.equal(lines.length, 12);
  assert.ok(lines[0].startsWith(`${today},breakfast,"Food 0, plain",,33.333333,,0,0,60`), lines[0]);   // mL has its own column, no protein stays empty
  const rows = lines.map(l => l.replace(/"[^"]*"/, "food").split(",")), sum = i => Math.round(rows.reduce((a, r) => a + Number(r[i]), 0));

  await page.click(`.tabs a[data-tab="food"]`);
  await page.waitForSelector(`h2:has-text("Meals · ${sum(4).toLocaleString("en-US")} kcal")`);
  const tiles = await page.locator(".tiles").first().textContent();
  for (const [name, i] of [["Protein", 5], ["Carbs", 6], ["Fat", 7]]) assert.match(tiles, new RegExp(`${name}\\s*${sum(i)} g`));
  assert.deepEqual(problems, []);
});

test("a big Health import shows progress, can be cancelled, and holds back an update", async t => {
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const record = `<Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="${day} 08:00:00 +0000" endDate="${day} 08:00:00 +0000" value="54"/>\n`;
  const file = { name: "export.xml", mimeType: "text/xml", buffer: Buffer.from(`<HealthData locale="en_AU">\n${record}</HealthData>\n`) };
  // The file arrives in two halves, the second only when the test says so, like a big file that takes a while.
  const { page, problems } = await open(t, { fn: seed, arg: { now: Date.now() } });
  await page.evaluate(() => {
    Blob.prototype.stream = function () {
      const half = Math.floor(this.size / 2), piece = async (a, b) => new Uint8Array(await this.slice(a, b).arrayBuffer());
      return new ReadableStream({
        async start(c) { c.enqueue(await piece(0, half)); await new Promise(r => { window.sendRest = r; }); try { c.enqueue(await piece(half, this.size)); c.close(); } catch { /* cancelled */ } },
      });
    };
  });
  const imported = () => page.evaluate(() => JSON.parse(localStorage.getItem("strain.web.health") ?? "{}").imported ?? null);
  await page.click(`.tabs a[data-tab="settings"]`);

  await page.setInputFiles("#health-file", file);
  await page.waitForFunction(() => { const v = document.querySelector("progress")?.value; return v > 0.4 && v < 0.6; });
  await page.click("button:has-text('Cancel import')");
  await page.waitForSelector("#toast:has-text('Import cancelled. Nothing was changed.')");
  assert.equal(await page.locator("progress").count(), 0);
  assert.equal(await page.locator("#view button:has-text('Import from Apple Health')").isEnabled(), true);
  assert.equal(await imported(), null);

  await page.setInputFiles("#health-file", file);
  await page.waitForFunction(() => document.querySelector("progress")?.value > 0.4);
  await page.evaluate(() => { document.activeElement?.blur(); window.samePage = true; });
  await page.route("**/health.js", r => r.fulfill({ status: 200, headers: { etag: "a-new-release" } }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.click("#update button:has-text('Reload')");
  await page.waitForSelector("#toast:has-text('Your Health import is still running.')");
  assert.equal(await page.evaluate(() => window.samePage), true, "the page didn't reload during the import");
  await page.evaluate(() => window.sendRest());
  await page.waitForSelector("#toast:has-text('Imported 1 day and 0 workouts.')");
  assert.equal((await imported()).days[day].restingHR, 54);
  assert.deepEqual(problems, []);
});

test("the page keeps drawing while a Health export is read", async t => {
  const { page, problems } = await open(t);
  const frames = await page.evaluate(async () => {
    const { importHealthExport } = await import("./health.js");
    // Pieces that are always ready, as from a fast disk, adding up to over half a second of work.
    const encode = text => new TextEncoder().encode(text), piece = encode("<Record/>\n".repeat(1000));
    let left = 120, drawn = 0, reading = true;
    const file = { size: piece.length * left, stream: () => new ReadableStream({
      start(c) { c.enqueue(encode("<HealthData>")); },
      pull(c) { for (const t = performance.now(); performance.now() - t < 5;); if (left-- > 0) c.enqueue(piece); else c.close(); },
    }) };
    const frame = () => { if (reading) { drawn++; requestAnimationFrame(frame); } };
    requestAnimationFrame(frame);
    await importHealthExport(file, { name: "export.xml" });
    reading = false;
    return drawn;
  });
  assert.ok(frames >= 4, `only ${frames} frames`);
  assert.deepEqual(problems, []);
});
