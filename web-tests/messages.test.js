// The recommendation text as keys (docs/messages.js), checked against the Swift and the app's string catalog.
// Run with: TZ=UTC node --test web-tests/messages.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as E from "../docs/engine.js";
import { ENGLISH, message, messageText } from "../docs/messages.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const swift = Object.fromEntries([...read("../Packages/StrainCore/Sources/StrainCore/CallText.swift")
  .matchAll(/^ {8}("[^"]+"): ("(?:[^"\\]|\\.)*"),$/gm)].map(m => [JSON.parse(m[1]), JSON.parse(m[2])]));
const golden = JSON.parse(read("golden.json"));
const cases = [...golden.engine, ...golden.edges.engine];

test("the web has the same keys and English as StrainCore, apart from the widget's", () => {
  assert.ok(Object.keys(swift).length > 50);
  assert.deepEqual(ENGLISH, Object.fromEntries(Object.entries(swift).filter(([k]) => !k.startsWith("widget."))));
});

test("the app's string catalog has every key with the same English", () => {
  const { strings } = JSON.parse(read("../Strain/Localizable.xcstrings"));
  for (const [key, english] of Object.entries(swift))
    assert.equal(strings[key]?.localizations?.en?.stringUnit?.value, english, key);
  for (const key of Object.keys(strings))
    if (/^(advice|measure|list|status|reason|note|widget)\./.test(key)) assert.ok(key in swift, `${key} is in the catalog but not in CallText.swift`);
});

test("templates fill arguments in any order", () => {
  const m = message("reason.sleep", "6.9", "81", "8.5");
  assert.equal(messageText(m), "You slept 6.9 h, 81% of your 8.5 h target.");
  assert.equal(messageText(m, { "reason.sleep": "%3$@ / %1$@ (%2$@%%) %4$@ 100%" }), "8.5 / 6.9 (81%) %4$@ 100%");
});

test("lists translate their names and separator", () => {
  const m = message("note.absent", { list: [message("measure.inline.hrv"), message("measure.inline.sleep")], separator: "list.or" });
  assert.equal(messageText(m), "No heart rate variability or sleep today, so the other measures count more.");
  const marked = Object.fromEntries(Object.entries(ENGLISH).map(([k, v]) => [k, `[${v}]`]));
  assert.equal(messageText(m, marked), "[No [heart rate variability][ or ][sleep] today, so the other measures count more.]");
});

/** The same heart measures every day for 28 days, so there is no spread to compare with. */
const flat = () => E.assess({ today: "2026-03-01", days: Object.fromEntries(Array.from({ length: 29 }, (_, i) =>
  [E.shiftKey("2026-03-01", -i), { hrvMs: 50, restingHR: 56 }])) });

test("a baseline with no spread says the usual value", () => {
  assert.deepEqual(flat().reasons, ["Heart rate variability is 50 ms; your usual is 50 ms.", "Resting heart rate is 56 bpm; your usual is 56 bpm."]);
});

test("no reason or note has text outside its key, and every reason and note key is used", () => {
  assert.ok(cases.length > 100);
  const used = new Set();
  // Every template becomes its arguments only, so anything left that isn't a number was hard-coded.
  const bare = Object.fromEntries(Object.entries(ENGLISH).map(([k, v]) => [k, (v.match(/%\d+\$@/g) ?? []).join(" ")]));
  for (const { input, expected } of cases) {
    const a = E.assess(input);
    assert.deepEqual(a.reasons, expected.reasons);
    for (const m of [...a.reasonTexts, ...a.noteTexts]) {
      used.add(m.key);
      assert.match(messageText(m, bare), /^[\d. -]*$/, m.key);
    }
  }
  for (const m of flat().reasonTexts) used.add(m.key);
  const unused = Object.keys(ENGLISH).filter(k => /^(reason|note)\./.test(k) && !used.has(k));
  assert.deepEqual(unused, []);
});
