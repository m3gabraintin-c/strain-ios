import * as E from "./engine.js";
import { $, caption, card, changed, dayText, energyText, entriesOn, food, h, nowRef, openSheet, plural, portionText, replaceSheet, sumOf, today, undoable, uuid } from "./ui.js";
import { MEAL_NAME } from "./food.js";

// ============================================================ copying a meal from another day (Strain/Food/MealCopy.swift)

const mealOn = (day, meal) => entriesOn(day).filter(e => e.meal === meal).sort((a, b) => a.createdAt - b.createdAt);

/** Adds copies of the entries to a day, after anything already there, and offers Undo. The originals stay as they are. */
function copyEntries(entries, day, meal) {
  const now = nowRef(), copies = entries.map((e, i) => ({ ...e, id: uuid(), day, createdAt: now + i / 1000 }));   // a millisecond apart keeps their order
  const ids = new Set(copies.map(e => e.id));
  food.entries.push(...copies);
  changed();
  undoable(`Copied ${plural(copies.length, "food")} to ${MEAL_NAME[meal].toLowerCase()}.`,
    () => { food.entries = food.entries.filter(e => !ids.has(e.id)); }, "Copy undone.");
}

/** The two copy buttons under a meal. */
export function copyButtons(day, meal) {
  const before = mealOn(E.shiftKey(day, -1), meal), from = day === today() ? "Copy from yesterday" : "Copy from the day before", to = `to ${MEAL_NAME[meal]}`;
  return h("div", { class: "row copy-row" },
    h("button", { class: "btn quiet", type: "button", "aria-label": `${from} ${to}`, disabled: !before.length, onclick: () => copyEntries(before, day, meal) }, from),
    h("button", { class: "btn quiet", type: "button", "aria-label": `Copy from a date ${to}`, onclick: () => {
      const source = E.copySource(new Set(food.entries.filter(e => e.meal === meal).map(e => e.day)), day, today()) ?? E.shiftKey(day, -1);
      openSheet("Copy from a date", () => copySheet(day, meal, source));
    } }, "Copy from a date"));
}

function copySheet(day, meal, source) {
  const list = source === day ? [] : mealOn(source, meal), name = MEAL_NAME[meal].toLowerCase();
  return [
    card(h("label", { class: "field" }, "Day to copy from", h("input", { type: "date", value: source, max: today(),
      onchange: e => e.target.value && replaceSheet(() => copySheet(day, meal, e.target.value)) }))),
    list.length
      ? card(h("div", { class: "list" }, list.map(e => h("div", { class: "item", style: "cursor:default" },
          h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, e.name), portionText(e) && h("small", null, portionText(e))),
          h("span", { style: "font-variant-numeric:tabular-nums" }, energyText(e.kcal))))), caption(`${energyText(sumOf(list, "kcal"))} in all`))
      : caption(source === day ? "That's the day you're copying to. Pick another one." : `No ${name} logged on ${dayText(source)}.`),
    h("button", { class: "btn primary wide", type: "button", disabled: !list.length, onclick: () => { $("sheet").close(); copyEntries(list, day, meal); } },
      list.length ? `Copy ${plural(list.length, "food")} to ${name}` : "Copy"),
  ];
}
