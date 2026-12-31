// Publishes a new version of the web page while a copy is open: the page must show "Strain was updated" and wait
// for a tap, whether the news comes from the service worker or from a changed file. The server is a copy of docs/
// held in memory, so a test can edit it.
// Run with: TZ=UTC node --test web-tests/browser/update.test.js   (needs Playwright with Chromium; see .github/workflows/ci.yml)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../../docs/", import.meta.url);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
                ".webmanifest": "application/manifest+json", ".png": "image/png" };
const VERSION = Number(readFileSync(new URL("ui.js", docs), "utf8").match(/VERSION = (\d+)/)[1]);

let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser?.close());

/** A site serving its own copy of docs/, and a returning user's page on it with the service worker running. */
async function open(t) {
  const files = new Map(readdirSync(docs, { withFileTypes: true }).filter(f => f.isFile()).map(f => [f.name, readFileSync(new URL(f.name, docs))]));
  const server = createServer((req, res) => {
    const name = new URL(req.url, "http://x").pathname.slice(1) || "index.html", body = files.get(name);
    if (!body) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(name)] ?? "application/octet-stream", etag: `"${createHash("sha1").update(body).digest("hex")}"` });
    res.end(req.method === "HEAD" ? undefined : body);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const context = await browser.newContext({ locale: "en-AU", timezoneId: "UTC" });
  t.after(async () => { await context.close(); server.close(); });
  await context.addInitScript(() => localStorage.getItem("strain.web.prefs") ?? localStorage.setItem("strain.web.prefs", JSON.stringify({ sickDay: "", welcomed: true, unit: "kg" })));
  const page = await context.newPage(), problems = [];
  page.on("pageerror", e => problems.push(e.message));
  let loads = 0;
  page.on("load", () => loads++);
  // The first look at the site's files is what later looks are compared with.
  const firstLook = page.waitForResponse(r => r.request().method() === "HEAD" && r.url().endsWith("/style.css"));
  await page.goto(`http://127.0.0.1:${server.address().port}/#settings`);
  await firstLook;
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await page.waitForLoadState("networkidle");
  const edit = (name, from, to) => {
    const text = files.get(name).toString();
    assert.ok(text.includes(from), `${name} has no ${from}`);
    files.set(name, Buffer.from(text.replace(from, to)));
  };
  return {
    context, page, problems, edit, loads: () => loads,
    release(n) { edit("ui.js", `VERSION = ${VERSION};`, `VERSION = ${n};`); edit("sw.js", `strain-v${VERSION}`, `strain-v${n}`); },
    comeBack: () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
  };
}
const bar = "#update:has-text('Strain was updated.')";
const settle = page => page.waitForTimeout(500);   // long enough for a bar that shouldn't be there to appear

test("a new service worker shows the bar, and Reload brings the new version", async t => {
  const { context, page, problems, release, loads } = await open(t);
  assert.equal(await page.textContent("#version"), `Strain web version ${VERSION}`);
  await settle(page);
  assert.equal(await page.isVisible("#update"), false, "no bar on a first visit");

  release(VERSION + 1);
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });   // only the worker's route, not the file check
  await page.waitForSelector(bar);
  assert.equal(loads(), 1, "the page doesn't reload by itself");
  assert.equal(await page.textContent("#version"), `Strain web version ${VERSION}`);
  assert.deepEqual(await page.evaluate(() => caches.keys()), [`strain-v${VERSION + 1}`], "the old copy is cleared");

  await page.click("#update button");
  await page.waitForSelector(`#version:has-text('${VERSION + 1}')`);
  await settle(page);
  assert.equal(await page.isVisible("#update"), false, "the bar is gone once you're up to date");

  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.textContent("#version"), `Strain web version ${VERSION + 1}`, "and it works offline");
  assert.deepEqual(problems, []);
});

test("opening Strain after a release goes straight to the new version, with no bar", async t => {
  const { page, problems, release } = await open(t);
  release(VERSION + 1);
  await page.reload();   // the old worker is still in charge, and the new one installs behind this page
  await page.waitForFunction(async v => (await caches.keys()).join() === v, `strain-v${VERSION + 1}`);
  await settle(page);
  assert.equal(await page.textContent("#version"), `Strain web version ${VERSION + 1}`);
  assert.equal(await page.isVisible("#update"), false);
  assert.deepEqual(problems, []);
});

test("a changed file alone shows the bar when you come back, and keeps what you're typing", async t => {
  const { page, problems, edit, comeBack, loads } = await open(t);
  await page.click(`.tabs a[data-tab="settings"]`);
  await page.click("button:has-text('Import from Apple Health')");
  await page.fill("#csv-paste", "date,sleep_hours");
  edit("style.css", ":root {", "/* changed */ :root {");
  await comeBack();
  await page.waitForSelector(bar);
  await comeBack();
  assert.equal(await page.locator("#update button").count(), 1, "one bar, however often it checks");
  assert.equal(await page.inputValue("#csv-paste"), "date,sleep_hours");
  assert.equal(loads(), 1);
  assert.deepEqual(problems, []);
});
