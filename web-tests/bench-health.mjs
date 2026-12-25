// Times docs/health.js on a big made-up Apple Health export. Not part of the test run.
//   node web-tests/bench-health.mjs [megabytes=1024] [--browser] [--slow=N] [--keep]
// Writes export.xml of that size (and the same file as export.zip) to a temporary folder, imports both, and
// prints seconds, speed and peak memory. --browser times it in Chromium instead of Node (needs Playwright);
// --slow=4 makes Chromium's processor 4 times slower, roughly a mid-range phone. --keep leaves the files behind.
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { crc32, createDeflateRaw } from "node:zlib";

const args = process.argv.slice(2);
const megabytes = Number(args.find(a => /^\d+(\.\d+)?$/.test(a)) ?? 1024);
const slow = Number(args.find(a => a.startsWith("--slow="))?.slice(7) ?? 1);
const now = new Date("2026-03-10T12:00:00Z");
const DAY = 864e5;

// Like the real file: records grouped by type, oldest first, several years of them, mostly heart rate, energy and steps.
const KINDS = [
  ["HKQuantityTypeIdentifierStepCount", "count", 0.16, r => String(1 + Math.floor(r * 200))],
  ["HKQuantityTypeIdentifierDistanceWalkingRunning", "km", 0.12, r => (r * 0.2).toFixed(5)],
  ["HKQuantityTypeIdentifierHeartRate", "count/min", 0.3, r => String(50 + Math.floor(r * 90)), '\n  <MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="1"/>\n </Record>'],
  ["HKQuantityTypeIdentifierBasalEnergyBurned", "kcal", 0.17, r => (r * 20).toFixed(3)],
  ["HKQuantityTypeIdentifierActiveEnergyBurned", "kcal", 0.2, r => (r * 2).toFixed(3)],
  ["HKQuantityTypeIdentifierOxygenSaturation", "%", 0.02, r => (0.94 + r * 0.06).toFixed(2)],
  ["HKQuantityTypeIdentifierRespiratoryRate", "count/min", 0.02, r => (12 + r * 6).toFixed(1)],
  ["HKQuantityTypeIdentifierRestingHeartRate", "count/min", 0.002, r => String(48 + Math.floor(r * 12))],
  ["HKQuantityTypeIdentifierHeartRateVariabilitySDNN", "ms", 0.004, r => (30 + r * 50).toFixed(4)],
  ["HKCategoryTypeIdentifierSleepAnalysis", null, 0.004, r => "HKCategoryValueSleepAnalysisAsleep" + ["Core", "Deep", "REM"][Math.floor(r * 3)]],
];
const YEARS = 6, BYTES_PER_RECORD = 414;
const stamp = ms => `${new Date(ms).toISOString().slice(0, 19).replace("T", " ")} +0000`;

function* exportXML(bytes) {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;     // the same file every run
  yield `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n<!ELEMENT HealthData ANY>\n]>\n<HealthData locale="en_AU">\n <ExportDate value="${stamp(now)}"/>\n`;
  const device = "&lt;&lt;HKDevice: 0x300000000&gt;, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch7,1, software:11.2&gt;";
  let part = "";
  for (const [type, unit, share, value, close] of KINDS) {
    const n = Math.ceil(bytes * share / BYTES_PER_RECORD), step = YEARS * 365 * DAY / n;
    for (let i = 0; i < n; i++) {
      const start = now - (n - i) * step, end = start + Math.min(step, 6e5);
      part += ` <Record type="${type}" sourceName="Made-up Apple Watch" sourceVersion="11.2" device="${device}"${unit ? ` unit="${unit}"` : ""}` +
        ` creationDate="${stamp(end)}" startDate="${stamp(start)}" endDate="${stamp(end)}" value="${value(random())}"${close ? ">" + close : "/>"}\n`;
      if (part.length > 1 << 20) { yield part; part = ""; }
    }
  }
  for (let d = YEARS * 365; d > 0; d -= 2) {
    const start = now - d * DAY, when = `startDate="${stamp(start)}" endDate="${stamp(start + 18e5)}"`;
    part += ` <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Made-up Apple Watch" ${when}>\n` +
      `  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" ${when} sum="300" unit="kcal"/>\n </Workout>\n`;
  }
  yield part + "</HealthData>\n";
}

/** Writes export.xml and export.zip side by side. The zip has one entry, export.xml, compressed. */
async function writeExports(folder) {
  const xmlPath = join(folder, "export.xml"), zipPath = join(folder, "export.zip"), name = Buffer.from("apple_health_export/export.xml");
  const xml = createWriteStream(xmlPath), zip = createWriteStream(zipPath), deflate = createDeflateRaw({ level: 6 });
  const write = (s, x) => s.write(x) || new Promise(r => s.once("drain", r));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
  await write(zip, Buffer.concat([local, name]));
  const zipped = (async () => { let n = 0; for await (const c of deflate) { n += c.length; await write(zip, c); } return n; })();
  let crc = 0, size = 0;
  for (const text of exportXML(megabytes * 2 ** 20)) {
    const bytes = Buffer.from(text);
    crc = crc32(bytes, crc); size += bytes.length;
    await write(xml, bytes); await write(deflate, bytes);
  }
  deflate.end();
  const packed = await zipped;
  if (size >= 2 ** 32) throw new Error("Keep it under 4 GB: this script doesn't write ZIP64.");
  const central = Buffer.alloc(46), end = Buffer.alloc(22);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed, 20); central.writeUInt32LE(size, 24); central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + packed, 16);
  zip.end(Buffer.concat([central, name, end])); xml.end();
  await Promise.all([xml, zip].map(s => new Promise((ok, no) => s.once("close", ok).once("error", no))));
  return [xmlPath, zipPath];
}

const report = (path, bytes, seconds, more) =>
  console.log(`${path.split("/").pop()}: ${(bytes / 2 ** 20).toFixed(0)} MB in ${seconds.toFixed(1)} s${more}`);

async function inNode(paths) {
  const { importHealthExport } = await import("../docs/health.js");
  for (const path of paths) {
    let peak = 0;
    const watch = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 50);
    const t = performance.now();
    const r = await importHealthExport(await openAsBlob(path), { name: path, now });
    const seconds = (performance.now() - t) / 1000;
    clearInterval(watch);
    report(path, (await stat(path)).size, seconds, `, peak memory ${(peak / 2 ** 20).toFixed(0)} MB, ${Object.keys(r.days).length} days, ${r.workouts.length} workouts`);
  }
}

async function inChromium(paths) {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const docs = new URL("../docs/", import.meta.url), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
    try { const body = await readFile(new URL(path, docs)); res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch();
  try {
    for (const path of paths) {
      const page = await browser.newPage({ serviceWorkers: "block" });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const cdp = await page.context().newCDPSession(page);
      if (slow > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
      await page.evaluate(() => { const i = document.createElement("input"); i.type = "file"; i.id = "bench"; document.body.append(i); });
      await page.setInputFiles("#bench", path);
      // The longest gap between two frames is how long the page can freeze, so how late a tap on Cancel can be.
      const r = await page.evaluate(async now => {
        const { importHealthExport } = await import("./health.js");
        let on = true, last = performance.now(), gap = 0, heap = 0;
        const frame = () => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; heap = Math.max(heap, performance.memory?.usedJSHeapSize ?? 0); if (on) requestAnimationFrame(frame); };
        requestAnimationFrame(frame);
        const t = performance.now();
        const got = await importHealthExport(document.getElementById("bench").files[0], { now: new Date(now) });
        const seconds = (performance.now() - t) / 1000;
        on = false;
        return { seconds, gap, heap, days: Object.keys(got.days).length, workouts: got.workouts.length };
      }, now.getTime());
      report(path, (await stat(path)).size, r.seconds, `, longest freeze ${r.gap.toFixed(0)} ms, script memory ${(r.heap / 2 ** 20).toFixed(0)} MB, ${r.days} days, ${r.workouts} workouts`);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
}

const folder = await mkdtemp(join(tmpdir(), "strain-bench-"));
try {
  console.log(`Writing a made-up ${megabytes} MB export to ${folder}`);
  const paths = await writeExports(folder);
  await (args.includes("--browser") ? inChromium : inNode)(paths);
} finally { if (!args.includes("--keep")) await rm(folder, { recursive: true, force: true }); }
