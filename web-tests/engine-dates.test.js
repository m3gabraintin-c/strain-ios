// Date helpers in docs/engine.js. Run with: TZ=UTC node --test web-tests/*.test.js
// Dates are built with local-time constructors, so these cases hold in any time zone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayKey, keyToDate, shiftKey, daysBetween, lastDays, weekStart, fromNoon } from "../docs/engine.js";

test("dayKey writes the local calendar day, zero-padded", () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(dayKey(new Date(2026, 11, 31, 23, 59, 59, 999)), "2026-12-31");
  assert.equal(dayKey(new Date(2027, 0, 1, 0, 0, 0, 0)), "2027-01-01");
  assert.equal(dayKey(new Date(2028, 1, 29, 12)), "2028-02-29");
  assert.equal(dayKey(new Date(987, 6, 4)), "987-07-04", "years are not padded to four digits");
});

test("dayKey with no argument is today", () => {
  const before = dayKey(new Date());
  const got = dayKey();
  const after = dayKey(new Date());
  assert.ok(got === before || got === after);
});

test("keyToDate gives local midnight of that day", () => {
  const d = keyToDate("2026-03-09");
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2026, 2, 9, 0, 0]);
  const leap = keyToDate("2028-02-29");
  assert.deepEqual([leap.getFullYear(), leap.getMonth(), leap.getDate()], [2028, 1, 29]);
  const nye = keyToDate("2026-12-31");
  assert.deepEqual([nye.getFullYear(), nye.getMonth(), nye.getDate()], [2026, 11, 31]);
});

test("dayKey and keyToDate round-trip", () => {
  for (const k of ["2026-01-01", "2026-12-31", "2028-02-29", "2027-02-28", "2026-06-15", "2030-10-05"])
    assert.equal(dayKey(keyToDate(k)), k);
  // And from a date at any hour back to the same day.
  for (const d of [new Date(2026, 4, 17, 0, 0), new Date(2026, 4, 17, 13, 30), new Date(2026, 4, 17, 23, 59)])
    assert.equal(dayKey(keyToDate(dayKey(d))), "2026-05-17");
});

test("shiftKey moves by whole days across month and year ends", () => {
  assert.equal(shiftKey("2026-01-31", 1), "2026-02-01");
  assert.equal(shiftKey("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftKey("2027-01-01", -1), "2026-12-31");
  assert.equal(shiftKey("2026-03-01", -1), "2026-02-28", "2026 is not a leap year");
  assert.equal(shiftKey("2026-04-30", 1), "2026-05-01");
});

test("shiftKey handles leap years", () => {
  assert.equal(shiftKey("2028-02-28", 1), "2028-02-29");
  assert.equal(shiftKey("2028-02-29", 1), "2028-03-01");
  assert.equal(shiftKey("2028-03-01", -1), "2028-02-29");
  assert.equal(shiftKey("2028-02-29", 365), "2029-02-28");
  assert.equal(shiftKey("2028-02-29", 366), "2029-03-01");
});

test("shiftKey by zero or by negative days", () => {
  assert.equal(shiftKey("2026-07-14", 0), "2026-07-14");
  assert.equal(shiftKey("2028-02-29", 0), "2028-02-29");
  assert.equal(shiftKey("2026-07-14", -14), "2026-06-30");
  assert.equal(shiftKey("2026-01-10", -40), "2025-12-01");
  assert.equal(shiftKey("2026-07-14", -365), "2025-07-14");
});

test("daysBetween counts calendar days, signed", () => {
  assert.equal(daysBetween("2026-07-14", "2026-07-14"), 0);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(daysBetween("2027-01-01", "2026-12-31"), -1);
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2, "leap day counted");
  assert.equal(daysBetween("2026-02-28", "2026-03-01"), 1, "no leap day in 2026");
  assert.equal(daysBetween("2026-01-01", "2027-01-01"), 365);
  assert.equal(daysBetween("2028-01-01", "2029-01-01"), 366);
});

test("daysBetween undoes shiftKey", () => {
  for (const k of ["2026-01-01", "2028-02-29", "2026-12-31"])
    for (const n of [-400, -31, -1, 0, 1, 29, 366])
      assert.equal(daysBetween(k, shiftKey(k, n)), n, `${k} ${n}`);
});

test("lastDays lists count days ending today, oldest first", () => {
  assert.deepEqual(lastDays("2026-03-02", 3), ["2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.deepEqual(lastDays("2028-03-01", 3), ["2028-02-28", "2028-02-29", "2028-03-01"]);
  assert.deepEqual(lastDays("2027-01-01", 2), ["2026-12-31", "2027-01-01"]);
  assert.deepEqual(lastDays("2026-07-14", 1), ["2026-07-14"]);
  assert.deepEqual(lastDays("2026-07-14", 0), []);
  const month = lastDays("2026-07-14", 28);
  assert.equal(month.length, 28);
  assert.equal(month[0], "2026-06-17");
  assert.equal(month.at(-1), "2026-07-14");
});

test("weekStart for every day of one week, Monday start", () => {
  // 14-20 December 2026 runs Monday to Sunday.
  for (let d = 14; d <= 20; d++)
    assert.equal(weekStart(new Date(2026, 11, d, 15), 1), "2026-12-14", `Dec ${d}`);
  assert.equal(weekStart(new Date(2026, 11, 21), 1), "2026-12-21");
});

test("weekStart for every day of one week, Sunday start", () => {
  // firstDay 7 = Sunday: 13-19 December 2026.
  for (let d = 13; d <= 19; d++)
    assert.equal(weekStart(new Date(2026, 11, d, 8), 7), "2026-12-13", `Dec ${d}`);
  assert.equal(weekStart(new Date(2026, 11, 20, 23, 59), 7), "2026-12-20");
});

test("weekStart crosses month and year ends and ignores the time of day", () => {
  assert.equal(weekStart(new Date(2027, 0, 1, 23, 59), 1), "2026-12-28", "Friday 1 Jan 2027");
  assert.equal(weekStart(new Date(2028, 2, 1), 1), "2028-02-28", "Wednesday 1 Mar 2028, leap year");
  assert.equal(weekStart(new Date(2028, 2, 1), 3), "2028-03-01", "Wednesday start on a Wednesday");
  assert.equal(weekStart(new Date(2028, 2, 1), 4), "2028-02-24", "Thursday start goes back six days");
});

test("fromNoon gives minutes after noon by the clock", () => {
  const at = (h, m = 0, s = 0, ms = 0) => new Date(2026, 5, 10, h, m, s, ms).getTime();
  assert.equal(fromNoon(at(12)), 0);
  assert.equal(fromNoon(at(23)), 660);
  assert.equal(fromNoon(at(0)), 720, "midnight");
  assert.equal(fromNoon(at(1)), 780);
  assert.equal(fromNoon(at(11, 59)), 1439);
  assert.equal(fromNoon(at(22, 30, 30)), 630.5);
  assert.equal(fromNoon(at(6, 0, 0, 30000)), 1080.5, "milliseconds count");
});

test("fromNoon ignores the date, only the clock", () => {
  const a = new Date(2026, 0, 1, 23, 15).getTime(), b = new Date(2028, 1, 29, 23, 15).getTime();
  assert.equal(fromNoon(a), fromNoon(b));
  assert.equal(fromNoon(a), 675);
  assert.ok(fromNoon(new Date(2026, 0, 2, 0, 15).getTime()) > fromNoon(a), "00:15 sorts after 23:15");
});
