// Run with: TZ=UTC node --test web-tests/*.test.js
// Broken and unusual Apple Health exports (all made up). The importer must never crash on a record,
// keep what it can, and say in plain words (result.notes) what it skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { importHealthExport } from "../docs/health.js";
import { zip } from "./helpers/zip.js";

const now = new Date("2026-04-10T12:00:00Z");
const head = (locale = "en_AU") =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [ <!ELEMENT HealthData ANY> ]>\n<HealthData locale="${locale}">\n <ExportDate value="2026-04-10 12:00:00 +0000"/>`;
const doc = (rows, locale) => [head(locale), ...rows, "</HealthData>\n"].join("\n");
const q = (type, start, value, { end = start, source = "Watch", unit = "count/min" } = {}) =>
  `<Record type="HKQuantityTypeIdentifier${type}"${source == null ? "" : ` sourceName="${source}"`} unit="${unit}" creationDate="${start}" startDate="${start}" endDate="${end}" value="${value}"/>`;
const sleep = (start, end, value = "AsleepCore", source = "Watch") =>
  `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="${source}" startDate="${start}" endDate="${end}" value="HKCategoryValueSleepAnalysis${value}"/>`;
const xmlFile = text => importHealthExport(new Blob([text]), { name: "export.xml", now });
const close = (a, b) => Math.abs(a - b) < 1e-9;

test("a file cut off partway keeps everything before the cut and says so", async () => {
  const full = doc([
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "55"),
    sleep("2026-04-08 22:00:00 +0000", "2026-04-09 06:00:00 +0000"),
    `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" startDate="2026-04-09 17:00:00 +0000" endDate="2026-04-09 17:30:00 +0000">`,
    ` <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-04-09 17:00:00 +0000" endDate="2026-04-09 17:30:00 +0000" sum="250" unit="kcal"/>`,
    ` <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="2026-04-09 17:00:00 +0000" endDate="2026-04-09 17:30:00 +0000" average="150" maximum="1`,
  ]);
  const cut = full.slice(0, full.indexOf("</HealthData>"));     // stops mid-tag, inside an open workout
  for (const r of [await xmlFile(cut), await importHealthExport(zip("apple_health_export/export.xml", cut), { name: "export.zip", now })]) {
    assert.equal(r.days["2026-04-08"].restingHR, 55);
    assert.equal(r.days["2026-04-09"].sleepHours, 8);
    assert.deepEqual(r.workouts.map(w => [w.name, w.durationMinutes, w.energyKcal, w.averageHeartRate]), [["Running", 30, 250, null]]);
    assert.match(r.notes[0], /stops partway through/);
  }
});

test("a zip whose compressed data is cut short keeps what came before the cut", async () => {
  const rows = [q("RestingHeartRate", "2026-04-01 08:00:00 +0000", "50")];
  for (let i = 0; i < 4000; i++) rows.push(q("HeartRate", new Date(Date.UTC(2026, 3, 2) + i * 60e3).toISOString().replace("T", " ").slice(0, 19) + " +0000", String(60 + (i * 7919) % 50)));
  const r = await importHealthExport(zip("apple_health_export/export.xml", doc(rows), { cut: 0.6 }), { name: "export.zip", now });
  assert.equal(r.days["2026-04-01"].restingHR, 50);
  assert.ok(r.days["2026-04-02"].heartRate > 0);
  assert.match(r.notes[0], /stops partway through/);
});

test("a zip with its end missing, or cut before any data, fails with a plain message", async () => {
  const good = await zip("apple_health_export/export.xml", doc([q("RestingHeartRate", "2026-04-01 08:00:00 +0000", "50")])).arrayBuffer();
  await assert.rejects(importHealthExport(new Blob([good.slice(0, good.byteLength - 30)]), { name: "export.zip", now }), /cut short or damaged/);
  await assert.rejects(importHealthExport(zip("apple_health_export/export.xml", doc([]), { cut: 0.1 }), { name: "export.zip", now }), /cut short or damaged/);
});

test("exports from phones in other languages read the same", async () => {
  const rows = [
    q("RestingHeartRate", "2026-04-08 08:00:00 +0200", "54", { source: "Apple Watch von Jürgen" }),
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0200", "300", { source: "ティアンのApple Watch", unit: "kcal" }),
    q("ActiveEnergyBurned", "2026-04-08 11:00:00 +0200", "100", { source: "ティアンのApple Watch", unit: "kcal" }),
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0200", "200", { source: "iPhone de Mar&#237;a &amp; Jos&apos;", unit: "kcal" }),
    // Multi-byte text big enough to split characters across the reader's chunks.
    `<!-- ${"é漢字".repeat(400000)} -->`,
    `<Workout workoutActivityType="HKWorkoutActivityTypeSomethingNewInIOS30" duration="45" durationUnit="min" sourceName="Montre de Zoé" startDate="2026-04-09 18:00:00 +0200" endDate="2026-04-09 18:45:00 +0200"/>`,
    sleep("2026-04-08 23:00:00 +0200", "2026-04-09 07:00:00 +0200", "AsleepUnspecified", "Apple Watch von Jürgen"),
  ];
  for (const [name, locale] of [["apple_health_export/export.xml", "de_DE"], ["apple_health_export/exportar.xml", "es_ES"], ["apple_health_export/書き出す.xml", "ja_JP"]]) {
    const r = await importHealthExport(zip(name, doc(rows, locale)), { name: "export.zip", now });
    assert.equal(r.days["2026-04-08"].restingHR, 54, name);
    assert.equal(r.days["2026-04-08"].activeEnergyKcal, 400, name);
    assert.equal(r.days["2026-04-09"].sleepHours, 8, name);
    assert.deepEqual(r.workouts.map(w => [w.name, w.durationMinutes]), [["Workout", 45]], name);
    assert.deepEqual(r.notes, [], name);
  }
});

test("the clinical records copy is never read in place of the export", async () => {
  await assert.rejects(importHealthExport(zip("apple_health_export/export_cda.xml", doc([])), { name: "export.zip", now }), /no export.xml/);
});

test("records from two watches, and repeated records, aren't counted twice", async () => {
  const run = (source, extra) => [
    `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="${source}" startDate="2026-04-09 07:00:00 +0000" endDate="2026-04-09 07:30:00 +0000">`,
    extra, `</Workout>`];
  const r = await xmlFile(doc([
    // The same energy record twice (a restored phone): counted once.
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0000", "300", { source: "Watch", unit: "kcal" }),
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0000", "300", { source: "Watch", unit: "kcal" }),
    // A second watch worn the same day: the day keeps its larger source, not the sum.
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0000", "280", { source: "Old Watch", unit: "kcal" }),
    // Resting heart rate from both: averaged, the repeat dropped.
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "50"),
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "50"),
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "54", { source: "Old Watch" }),
    // Both watches tracked the same night: merged, not doubled.
    sleep("2026-04-08 22:00:00 +0000", "2026-04-09 06:00:00 +0000", "AsleepCore", "Watch"),
    sleep("2026-04-08 22:00:00 +0000", "2026-04-09 06:00:00 +0000", "AsleepCore", "Watch"),
    sleep("2026-04-08 22:30:00 +0000", "2026-04-09 06:00:00 +0000", "AsleepCore", "Old Watch"),
    // Both watches recorded the same run: one workout, with what each knew.
    ...run("Watch", ` <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="320" unit="kcal"/>`),
    ...run("Old Watch", ` <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="140" maximum="170" unit="count/min"/>`),
  ]));
  assert.equal(r.days["2026-04-08"].activeEnergyKcal, 300);
  assert.ok(close(r.days["2026-04-08"].restingHR, 52));
  assert.equal(r.days["2026-04-09"].sleepHours, 8);
  assert.deepEqual(r.sleepNights["2026-04-09"].hours, { core: 8 });
  assert.equal(r.workouts.length, 1);
  assert.deepEqual([r.workouts[0].energyKcal, r.workouts[0].averageHeartRate, r.workouts[0].maxHeartRate], [320, 140, 170]);
  assert.deepEqual(r.notes, [
    "Skipped 3 records that appeared twice, so nothing was counted twice.",
    "1 workout was recorded by two devices and counted once.",
  ]);
});

test("records with no source still count", async () => {
  const r = await xmlFile(doc([
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "58", { source: null }),
    q("ActiveEnergyBurned", "2026-04-08 10:00:00 +0000", "120", { source: null, unit: "kcal" }),
    q("ActiveEnergyBurned", "2026-04-08 11:00:00 +0000", "80", { source: null, unit: "kcal" }),
    `<Record type="HKCategoryTypeIdentifierSleepAnalysis" startDate="2026-04-08 23:00:00 +0000" endDate="2026-04-09 06:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepUnspecified"/>`,
  ]));
  assert.deepEqual(r.days["2026-04-08"], { restingHR: 58, activeEnergyKcal: 200 });
  assert.equal(r.days["2026-04-09"].sleepHours, 7);
  assert.deepEqual(r.notes, []);
});

test("time zones: odd offsets, no offset, and a night across the end of daylight saving", async () => {
  const r = await xmlFile(doc([
    q("RestingHeartRate", "2026-04-01 05:00:00 +0530", "50"),   // 23:30 UTC on the 31st
    q("RestingHeartRate", "2026-04-02 05:45:00 +0545", "51"),   // 00:00 UTC on the 2nd
    q("RestingHeartRate", "2026-04-02 20:00:00 -0930", "52"),   // 05:30 UTC on the 3rd
    q("RestingHeartRate", "2026-04-04 12:00:00 +10:30", "53"),  // with a colon: 01:30 UTC on the 4th
    q("RestingHeartRate", "2026-04-05 10:00:00Z", "57"),
    q("RestingHeartRate", "2026-04-06 10:00:00", "54"),         // no offset: this device's time zone (UTC here)
    // Melbourne: 23:00 AEDT to 07:00 AEST is 9 hours, because 3 am happens twice.
    sleep("2026-04-04 23:00:00 +1100", "2026-04-05 07:00:00 +1000"),
  ]));
  const rhr = Object.fromEntries(Object.entries(r.days).filter(([, d]) => d.restingHR != null).map(([k, d]) => [k, d.restingHR]));
  assert.deepEqual(rhr, { "2026-03-31": 50, "2026-04-02": 51, "2026-04-03": 52, "2026-04-04": 53, "2026-04-05": 57, "2026-04-06": 54 });
  assert.equal(r.days["2026-04-04"].sleepHours, 9);          // wakes 21:00 UTC on the 4th
});

test("an export with no sleep at all imports the rest and says sleep is missing", async () => {
  const r = await xmlFile(doc([
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "55"),
    sleep("2026-04-08 22:00:00 +0000", "2026-04-09 06:00:00 +0000", "InBed"),     // in bed isn't sleep
  ]));
  assert.deepEqual(r.days, { "2026-04-08": { restingHR: 55 } });
  assert.deepEqual(r.sleepNights, {});
  assert.deepEqual(r.notes, ["Found no sleep. Sleep needs an Apple Watch worn to bed, or Sleep set up in the Health app."]);
});

test("an export with nothing recent says so", async () => {
  const r = await xmlFile(doc([q("RestingHeartRate", "2024-01-01 08:00:00 +0000", "55")]));
  assert.deepEqual(r.days, {});
  assert.deepEqual(r.notes, ["Found nothing from the last 120 days."]);
});

test("broken records are skipped and counted, never a crash", async () => {
  const r = await xmlFile(doc([
    q("RestingHeartRate", "2026-04-08 08:00:00 +0000", "55"),
    q("RestingHeartRate", "2026-04-08 yesterday", "99"),
    q("RestingHeartRate", "2026-04-08 09:00:00 +0000", "abc"),
    q("HeartRateVariabilitySDNN", "2026-04-08 03:00:00 +0000", ""),
    q("RespiratoryRate", "2026-04-08 nope", "14"),
    `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-04-08 23:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepCore"/>`,   // no end
    sleep("2026-04-09 06:00:00 +0000", "2026-04-08 23:00:00 +0000"),                                                   // ends before it starts
    sleep("2026-04-01 00:00:00 +0000", "2026-04-03 00:00:00 +0000"),                                                   // two days long
    sleep("2026-04-08 23:00:00 +0000", "2026-04-09 06:00:00 +0000"),
    `<Workout workoutActivityType="HKWorkoutActivityTypeWalking" startDate="2026-04-09 08:00:00 +0000" endDate="2026-04-09 08:40:00 +0000"/>`, // no duration: from the dates
    `<Workout workoutActivityType="HKWorkoutActivityTypeYoga" startDate="2026-04-09 09:00:00 +0000"/>`,                                         // no length at all
    `<Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="20" durationUnit="min" startDate="soon"/>`,
    `<Record type="HKQuantityTypeIdentifierRestingHeartRate"/>`,
    `<WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="150"/>`,                                                              // outside any workout
  ]));
  assert.equal(r.days["2026-04-08"].restingHR, 55);
  assert.equal(r.days["2026-04-08"].hrvMs, undefined);
  assert.equal(r.days["2026-04-09"].sleepHours, 7);
  assert.deepEqual(r.workouts.map(w => [w.name, w.durationMinutes]), [["Walking", 40]]);
  assert.deepEqual(r.notes, [
    "Skipped 3 readings with no readable date.",
    "Skipped 2 readings with no number.",
    "Skipped 2 sleep records that ended before they began or lasted over a day.",
    "Skipped 2 workouts with no readable start time or length.",
  ]);
});
