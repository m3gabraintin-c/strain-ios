// Big Health exports: docs/health.js reads the file a piece at a time and stops when told to.
// browser/smoke.test.js checks the page stays usable meanwhile, and bench-health.mjs times a 1 GB export.
// Run with: TZ=UTC node --test web-tests/health-big.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { importHealthExport } from "../docs/health.js";
import { zip } from "./helpers/zip.js";

const now = new Date("2026-03-10T12:00:00Z");
const RECORDS = 60000;     // about 13 MB, a dozen pieces
const row = i => `<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="2026-03-0${1 + i % 9} 08:00:00 +0000" endDate="2026-03-0${1 + i % 9} 08:00:00 +0000" value="${60 + i % 9}"/>\n`;
const xml = `<HealthData locale="en_AU">\n${Array.from({ length: RECORDS }, (_, i) => row(i)).join("")}</HealthData>\n`;
const files = [["export.xml", new Blob([xml])], ["export.zip", zip("apple_health_export/export.xml", xml)]];

for (const [name, file] of files) {
  test(`${name}: every record is read, with progress up to the end`, async () => {
    const seen = [];
    const r = await importHealthExport(file, { name, now, onProgress: f => seen.push(f), signal: new AbortController().signal });
    assert.deepEqual(Object.entries(r.days).map(([day, d]) => [day, d.heartRate]).sort(), Array.from({ length: 9 }, (_, i) => [`2026-03-0${i + 1}`, 60 + i]));
    assert.ok(!r.notes.some(n => /partway|Skipped/.test(n)), r.notes.join(" "));
    assert.equal(seen.at(-1), 1);
    assert.ok(seen.every((f, i) => i === 0 || f >= seen[i - 1]));
  });

  test(`${name}: cancelling partway stops the import`, async () => {
    const run = new AbortController();
    await assert.rejects(importHealthExport(file, { name, now, signal: run.signal, onProgress: () => run.abort() }), { name: "AbortError" });
  });
}

test("cancelled before it starts", async () => {
  await assert.rejects(importHealthExport(files[0][1], { name: "export.xml", now, signal: AbortSignal.abort() }), { name: "AbortError" });
});

test("cancelling works while the file itself is stuck", async () => {
  let cancelled = false;
  const stuck = { size: 100, stream: () => new ReadableStream({ cancel() { cancelled = true; } }) };   // e.g. a file still coming from iCloud
  const run = new AbortController();
  setTimeout(() => run.abort(), 20);
  await assert.rejects(importHealthExport(stuck, { name: "export.xml", now, signal: run.signal }), { name: "AbortError" });
  await new Promise(r => setTimeout(r, 20));
  assert.ok(cancelled, "the file is let go");
});
