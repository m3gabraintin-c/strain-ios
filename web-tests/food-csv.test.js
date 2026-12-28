import assert from "node:assert/strict";
import test from "node:test";
import * as E from "../docs/engine.js";

// StrainCoreTests/FoodCSVTests.swift expects the same text from the same rows.
test("food CSV sorts by day and meal, quotes names and leaves missing numbers empty, like Swift", () => {
  const rows = [
    { day: "2026-03-01", meal: "other", food: "Two\nlines", amount: null, isMl: false, kcal: 1200, proteinG: null, carbsG: null, fatG: null },
    { day: "2026-03-01", meal: "breakfast", food: "Milk", amount: 250, isMl: true, kcal: 490.0 / 3, proteinG: 8.5, carbsG: 12, fatG: 8.75 },
    { day: "2026-02-28", meal: "dinner", food: "Soup, \"thick\"", amount: 250.5, isMl: false, kcal: 100, proteinG: 4, carbsG: null, fatG: 0 },
    { day: "2026-03-01", meal: "breakfast", food: "Toast", amount: 60, isMl: false, kcal: 150.1, proteinG: null, carbsG: null, fatG: null },
  ];
  assert.equal(E.foodCSV(rows), [
    "date,meal,food,grams,kcal,protein_g,carbs_g,fat_g,ml",
    "2026-02-28,dinner,\"Soup, \"\"thick\"\"\",250.5,100,4,,0,",
    "2026-03-01,breakfast,Milk,,163.333333,8.5,12,8.75,250",
    "2026-03-01,breakfast,Toast,60,150.1,,,,",
    "2026-03-01,snacks,\"Two\nlines\",,1200,,,,",
  ].join("\n") + "\n");
  assert.equal(E.foodCSV([]), "date,meal,food,grams,kcal,protein_g,carbs_g,fat_g,ml\n");
  assert.equal(E.csvField("a\r\nb"), '"a\r\nb"');
});
