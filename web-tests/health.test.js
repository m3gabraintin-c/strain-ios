// Run with: TZ=UTC node --test web-tests/
// Made-up export.xml in the Health app's format, zipped in memory, read by docs/health.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync, crc32 } from "node:zlib";
import { importHealthExport } from "../docs/health.js";

const now = new Date("2026-03-10T12:00:00Z");
const rec = (type, start, end, value, extra = "") =>
  `<Record type="${type}" sourceName="Watch" unit="x" creationDate="${start}" startDate="${start}" endDate="${end}" value="${value}"${extra}>\n <MetadataEntry key="k" value="v"/>\n</Record>`;
const xml = [
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [ <!ELEMENT HealthData ANY> ]>\n<HealthData locale="en_GB">`,
  rec("HKQuantityTypeIdentifierRestingHeartRate", "2026-03-09 08:00:00 +0000", "2026-03-09 08:00:00 +0000", "54"),
  rec("HKQuantityTypeIdentifierRestingHeartRate", "2026-03-09 20:00:00 +0000", "2026-03-09 20:00:00 +0000", "56"),
  rec("HKQuantityTypeIdentifierHeartRateVariabilitySDNN", "2026-03-09 03:00:00 +0000", "2026-03-09 03:01:00 +0000", "48.5"),
  // 23:30 at +0100 is 22:30 UTC on the 8th: days follow this device's time zone, like HealthKit.
  rec("HKQuantityTypeIdentifierHeartRate", "2026-03-08 23:30:00 +0100", "2026-03-08 23:30:00 +0100", "70"),
  // Two sources for the same day: the larger one is kept, not the sum.
  `<Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="Watch" unit="kcal" startDate="2026-03-09 10:00:00 +0000" endDate="2026-03-09 11:00:00 +0000" value="300"/>`,
  `<Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="Watch" unit="kJ" startDate="2026-03-09 12:00:00 +0000" endDate="2026-03-09 13:00:00 +0000" value="418.4"/>`,
  `<Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="iPhone" unit="kcal" startDate="2026-03-09 10:00:00 +0000" endDate="2026-03-09 11:00:00 +0000" value="250"/>`,
  // Sleep: iPhone and Watch overlap, "in bed" ignored, the night counts for the wake day.
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-03-08 23:00:00 +0000" endDate="2026-03-09 03:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepCore"/>`,
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-03-09 02:00:00 +0000" endDate="2026-03-09 06:30:00 +0000" value="HKCategoryValueSleepAnalysisAsleepUnspecified"/>`,
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-03-08 22:00:00 +0000" endDate="2026-03-09 07:00:00 +0000" value="HKCategoryValueSleepAnalysisInBed"/>`,
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-03-09 06:30:00 +0000" endDate="2026-03-09 06:45:00 +0000" value="HKCategoryValueSleepAnalysisAwake"/>`,
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-03-09 06:45:00 +0000" endDate="2026-03-09 07:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepREM"/>`,
  // Overnight readings: inside the night count, the afternoon one doesn't. Oxygen comes as a fraction.
  rec("HKQuantityTypeIdentifierRespiratoryRate", "2026-03-09 02:00:00 +0000", "2026-03-09 02:00:00 +0000", "14"),
  rec("HKQuantityTypeIdentifierRespiratoryRate", "2026-03-09 04:00:00 +0000", "2026-03-09 04:00:00 +0000", "15"),
  rec("HKQuantityTypeIdentifierRespiratoryRate", "2026-03-09 15:00:00 +0000", "2026-03-09 15:00:00 +0000", "30"),
  rec("HKQuantityTypeIdentifierOxygenSaturation", "2026-03-09 03:00:00 +0000", "2026-03-09 03:00:00 +0000", "0.97"),
  // Heart rate during the run: every 5 s is thinned to every 10 s; the one after the run is left out.
  rec("HKQuantityTypeIdentifierHeartRate", "2026-03-09 17:00:05 +0000", "2026-03-09 17:00:05 +0000", "120"),
  rec("HKQuantityTypeIdentifierHeartRate", "2026-03-09 17:00:00 +0000", "2026-03-09 17:00:00 +0000", "110"),
  rec("HKQuantityTypeIdentifierHeartRate", "2026-03-09 17:00:10 +0000", "2026-03-09 17:00:10 +0000", "130"),
  rec("HKQuantityTypeIdentifierHeartRate", "2026-03-09 17:45:00 +0000", "2026-03-09 17:45:00 +0000", "80"),
  // Too old: outside the 120 days.
  rec("HKQuantityTypeIdentifierRestingHeartRate", "2025-01-01 08:00:00 +0000", "2025-01-01 08:00:00 +0000", "99"),
  `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="0.5" durationUnit="hr" startDate="2026-03-09 17:00:00 +0000" endDate="2026-03-09 17:30:00 +0000">`,
  ` <WorkoutEvent type="HKWorkoutEventTypeSegment" date="2026-03-09 17:00:00 +0000"/>`,
  ` <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-03-09 17:00:00 +0000" endDate="2026-03-09 17:30:00 +0000" sum="320" unit="kcal"/>`,
  ` <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="2026-03-09 17:00:00 +0000" endDate="2026-03-09 17:30:00 +0000" average="142" minimum="90" maximum="171" unit="count/min"/>`,
  ` <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-03-09 17:00:00 +0000" endDate="2026-03-09 17:30:00 +0000" sum="3.1" unit="mi"/>`,
  `</Workout>`,
  `<Workout workoutActivityType="HKWorkoutActivityTypeKickboxing" duration="20" durationUnit="min" totalEnergyBurned="150" totalEnergyBurnedUnit="kcal" startDate="2026-03-07 17:00:00 +0000" endDate="2026-03-07 17:20:00 +0000"/>`,
  "<!-- " + "x".repeat(1.5e6) + " -->",   // pushes later records past the first scan, across chunk boundaries
  rec("HKQuantityTypeIdentifierRestingHeartRate", "2026-03-10 08:00:00 +0000", "2026-03-10 08:00:00 +0000", "52"),
  `</HealthData>\n`,
].join("\n");

/** Minimal zip writer: one entry, deflated. */
function zip(name, text) {
  const data = Buffer.from(text), packed = deflateRawSync(data), n = Buffer.from(name), crc = crc32(data);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(n.length, 28);
  const cdOffset = 30 + n.length + packed.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  return new Blob([local, n, packed, central, n, end]);
}

function check(r) {
  const d = r.days;
  assert.equal(d["2026-03-09"].restingHR, 55);
  assert.equal(d["2026-03-10"].restingHR, 52);
  assert.equal(d["2026-03-09"].hrvMs, 48.5);
  assert.equal(d["2026-03-08"].heartRate, 70);
  assert.deepEqual(r.nightVitals["2026-03-09"], { breathsPerMinute: 14.5, oxygenPercent: 97 });
  assert.deepEqual(r.workouts[0].heartRates, [[0, 110], [10, 130]]);
  assert.equal(r.workouts[1].heartRates, undefined);
  assert.ok(Math.abs(d["2026-03-09"].activeEnergyKcal - 400) < 1e-9);   // Watch 300 + 100 (418.4 kJ); iPhone's 250 is a smaller source
  assert.equal(d["2026-03-09"].sleepHours, 7.75);                        // 23:00-06:30 merged plus REM 06:45-07:00, in-bed ignored
  // Stages: the Watch's core beats the iPhone's plain asleep where they overlap; awake inside the night counts.
  assert.deepEqual(r.sleepNights["2026-03-09"].hours, { core: 4, unspecified: 3.5, awake: 0.25, rem: 0.25 });
  assert.ok(!Object.values(d).some(x => x.restingHR === 99));
  assert.deepEqual(r.workouts.map(w => [w.name, w.durationMinutes, w.energyKcal, w.averageHeartRate, w.maxHeartRate]),
    [["Running", 30, 320, 142, 171], ["Kickboxing", 20, 150, null, null]]);
  assert.ok(Math.abs(r.workouts[0].distanceKm - 4.988966) < 1e-5 && r.workouts[1].distanceKm === null);
}

test("reads export.zip", async () => {
  let last = 0;
  check(await importHealthExport(zip("apple_health_export/export.xml", xml), { name: "export.zip", now, onProgress: f => (last = f) }));
  assert.equal(last, 1);
});

test("reads an unzipped export.xml", async () => {
  check(await importHealthExport(new Blob([xml]), { name: "export.xml", now }));
});

test("rejects files that aren't Health exports", async () => {
  await assert.rejects(importHealthExport(zip("notes.txt", "hello"), { name: "x.zip", now }), /no export.xml/);
  await assert.rejects(importHealthExport(new Blob(["<a/>"]), { name: "x.xml", now }), /Apple Health export/);
  await assert.rejects(importHealthExport(new Blob(["not a zip"]), { name: "x.zip", now }), /isn't a zip/);
});

test("CSV of daily numbers", async () => {
  const { parseHealthCSV } = await import("../docs/health.js");
  assert.deepEqual(parseHealthCSV("﻿Date;HRV_ms;sleep_hours\r\n2026-12-09;61;7.4\n2026-12-10;;6\n"),
    { "2026-12-09": { hrvMs: 61, sleepHours: 7.4 }, "2026-12-10": { sleepHours: 6 } });
  assert.throws(() => parseHealthCSV("day,sleep\n2026-12-09,7"), /first line/);
  assert.throws(() => parseHealthCSV("date,sleep_hours\n9/12/2026,7"), /line 2/);
  assert.throws(() => parseHealthCSV("date,resting_hr\n2026-12-09,900"), /between/);
});
