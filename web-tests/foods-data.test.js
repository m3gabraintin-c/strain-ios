// Run with: TZ=UTC node --test web-tests/*.test.js
// Shape check for docs/foods.json: [id, name, unit, kcal, protein, carbs, fat, portions] per row.
// This test only reads the file; if a row fails, the assertion message lists it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("../docs/foods.json", import.meta.url), "utf8"));
const foods = data.foods;

const isText = v => typeof v === "string" && v.trim() !== "";
const isNumber = v => typeof v === "number" && Number.isFinite(v);
const label = (row, i) => (Array.isArray(row) && typeof row[0] === "string" ? `row ${i} (${row[0]})` : `row ${i}`);
const isPortion = p => Array.isArray(p) && p.length === 2 && isText(p[0]) && isNumber(p[1]) && p[1] > 0;

test("foods.json has a source line", () => {
  assert.equal(typeof data.source, "string", "source must be a string");
  assert.ok(data.source.trim().length >= 20, "source should say where the data came from");
  assert.ok(!/[\x00-\x1f]/.test(data.source), "source should be one clean line of text");
});

test("foods is a non-empty list of rows", () => {
  assert.ok(Array.isArray(foods), "foods must be a list");
  assert.ok(foods.length > 0, "foods must not be empty");
});

test("the first rows have the shape [id, name, unit, four numbers, list]", () => {
  for (const row of foods.slice(0, 5)) {
    assert.ok(Array.isArray(row), "each food must be a list");
    assert.equal(row.length, 8, `${label(row, foods.indexOf(row))}: expected 8 fields, got ${row.length}`);
    assert.ok(isText(row[0]), "id is text");
    assert.ok(isText(row[1]), "name is text");
    assert.equal(typeof row[2], "string", "unit is text");
    for (let k = 3; k <= 6; k++) assert.ok(isNumber(row[k]), `field ${k} is a number`);
    assert.ok(Array.isArray(row[7]), "portions is a list");
  }
});

test("every row has the same shape as the first rows", () => {
  const bad = [];
  foods.forEach((row, i) => {
    if (!Array.isArray(row)) return bad.push(`row ${i}: not a list`);
    if (row.length !== 8) bad.push(`${label(row, i)}: ${row.length} fields, expected 8`);
    if (!isText(row[0])) bad.push(`row ${i}: id is empty or not text`);
    if (!isText(row[1])) bad.push(`${label(row, i)}: name is empty or not text`);
    if (row[2] !== "g" && row[2] !== "ml") bad.push(`${label(row, i)}: unit ${JSON.stringify(row[2])} is not "g" or "ml"`);
    for (let k = 3; k <= 6; k++) if (!isNumber(row[k])) bad.push(`${label(row, i)}: field ${k} is ${JSON.stringify(row[k])}, expected a number`);
    if (!Array.isArray(row[7])) bad.push(`${label(row, i)}: portions is not a list`);
    else row[7].forEach((p, j) => { if (!isPortion(p)) bad.push(`${label(row, i)}: portion ${j} is ${JSON.stringify(p)}, expected [label, positive number]`); });
  });
  assert.deepEqual(bad, [], `rows that do not match the shape:\n${bad.join("\n")}`);
});

test("ids are unique and non-empty", () => {
  const seen = new Map(), bad = [];
  foods.forEach((row, i) => {
    const id = Array.isArray(row) ? row[0] : undefined;
    if (!isText(id)) return bad.push(`row ${i}: missing id`);
    if (seen.has(id)) bad.push(`duplicate id ${id} at rows ${seen.get(id)} and ${i}`);
    else seen.set(id, i);
  });
  assert.deepEqual(bad, [], bad.join("\n"));
});

test("names are not empty", () => {
  const bad = [];
  foods.forEach((row, i) => { if (!Array.isArray(row) || !isText(row[1])) bad.push(`${label(row, i)}: empty name`); });
  assert.deepEqual(bad, [], bad.join("\n"));
});

test("no number is negative or missing", () => {
  const bad = [];
  foods.forEach((row, i) => {
    if (!Array.isArray(row)) return;
    for (let k = 3; k <= 6; k++) {
      const v = row[k];
      if (!isNumber(v)) bad.push(`${label(row, i)}: field ${k} is missing or not a number (${JSON.stringify(v)})`);
      else if (v < 0) bad.push(`${label(row, i)}: field ${k} is negative (${v})`);
    }
    if (Array.isArray(row[7])) row[7].forEach((p, j) => {
      if (Array.isArray(p) && isNumber(p[1]) && p[1] < 0) bad.push(`${label(row, i)}: portion ${j} amount is negative (${p[1]})`);
    });
  });
  assert.deepEqual(bad, [], bad.join("\n"));
});
