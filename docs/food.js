import * as E from "./engine.js";
import { $, caption, card, changed, chart, dayText, drawSheet, durationText, energyNum, energyText, energyUnitName, entriesOn,
  exerciseKcalOn, firstWeekday, food, fromUnit, h, header, healthWorkoutsOn, heightText, kgText, kj, nowRef, num, numberOrNull,
  openSheet, PLACEHOLDER, plural, popSheet, portionText, replaceSheet, ring, segmented, shortDate, sumOf, targetOf, tile, toast, today,
  toUnit, undoable, unit, uuid } from "./ui.js";
import { copyButtons } from "./food-copy.js";
import { refresh } from "./app.js";

// ============================================================ Food (Strain/Food/*.swift): calorie tracker

const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snacks", "Snacks"]];
export const MEAL_NAME = Object.fromEntries(MEALS), MEAL_GLYPH = { breakfast: "☀", lunch: "◐", dinner: "☾", snacks: "◇" };
const MACROS = [["Protein", "proteinG"], ["Carbs", "carbsG"], ["Fat", "fatG"]];
const FOOD_SOURCE = "Food database: Australian Food Composition Database – Release 3 (December 2025) and AUSNUT 2023 food measures. © Food Standards Australia New Zealand, used under CC BY 4.0. Energy converted from kJ. FSANZ does not endorse Strain.";
let foodView = "today", foodDay = null, foodMonth = null;
const foodDayKey = () => foodDay ?? today();
/** Opens the Food tab on today: the Today screen's food card. */
export const openFoodToday = () => { foodView = "today"; foodDay = null; location.hash = "food"; };

// ---------------------------------------------------------------- first use: weight and height

function profileFields(p) {
  const totalIn = p ? Math.round(p.heightCm / 2.54) : null;
  return h("div", { class: "stack", style: "gap:10px" },
    h("label", { class: "field" }, `Weight (${unit()})`,
      h("input", { id: "pf-weight", type: "number", inputmode: "decimal", min: 0, step: "0.1", value: p ? +toUnit(p.startWeightKg).toFixed(1) : "" })),
    unit() === "lb"
      ? h("div", { class: "grid2", style: "gap:10px" },
          h("label", { class: "field" }, "Height (feet)", h("input", { id: "pf-ft", type: "number", inputmode: "numeric", min: 0, step: 1, value: p ? Math.floor(totalIn / 12) : "" })),
          h("label", { class: "field" }, "and inches", h("input", { id: "pf-in", type: "number", inputmode: "decimal", min: 0, max: 11.5, step: "0.5", value: p ? totalIn % 12 : "" })))
      : h("label", { class: "field" }, "Height (cm)", h("input", { id: "pf-cm", type: "number", inputmode: "decimal", min: 0, step: "0.5", value: p ? Math.round(p.heightCm) : "" })),
    h("p", { id: "pf-error", class: "caption", role: "alert", style: "color:var(--low)" }));
}
/** Reads the weight and height fields: { startWeightKg, heightCm }, or null after saying what's wrong. */
function readProfile() {
  const n = id => { const v = $(id)?.value.trim(); return v ? Number(v) : NaN; };
  const weightKg = fromUnit(n("pf-weight"));
  let heightCm = n("pf-cm");
  if (unit() === "lb") {
    const inch = $("pf-in").value.trim() ? n("pf-in") : 0;
    heightCm = inch >= 0 && inch < 12 ? (n("pf-ft") * 12 + inch) * 2.54 : NaN;
  }
  const problem = E.checkProfile(weightKg, heightCm);
  if (!problem) return { startWeightKg: weightKg, heightCm };
  const [lo, hi] = problem === "weight" ? E.WEIGHT_RANGE_KG : E.HEIGHT_RANGE_CM;
  $("pf-error").textContent = problem === "weight"
    ? `Enter your weight as a number between ${Math.round(toUnit(lo))} and ${Math.round(toUnit(hi))} ${unit()}.`
    : `Enter your height${unit() === "lb" ? " in feet and inches" : " in cm"}, between ${heightText(lo)} and ${heightText(hi)}.`;
  $(problem === "weight" ? "pf-weight" : unit() === "lb" ? "pf-ft" : "pf-cm").focus();
  return null;
}
function foodSetup() {
  return card(header("Set up food tracking", { color: "energy", glyph: "🍽" }),
    h("p", null, "First, your weight and height. Strain asks only once; you can change them any time in Food settings."),
    profileFields(null),
    caption("Your weight starts your weight trend, and with your height gives your body mass index (BMI). Both stay in this browser."),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const p = readProfile();
      if (!p) return;
      food.profile = { ...p, setAt: nowRef() };
      if (!food.weighIns.some(w => w.day === today())) food.weighIns.push({ day: today(), kg: p.startWeightKg });
      changed(); toast("Saved. Add what you eat with the + buttons.");
    } }, "Save and start"));
}

// ---------------------------------------------------------------- the Food tab

export function renderFood() {
  if (!food.profile) return foodSetup();
  return [
    segmented([["today", "Today"], ["history", "History"], ["progress", "Progress"]], foodView, v => { foodView = v; refresh(); }, "Show"),
    foodView === "history" ? foodHistory() : foodView === "progress" ? foodProgress() : foodToday(),
    h("button", { class: "btn wide", type: "button", onclick: () => openSheet("Food settings", foodSettings) }, "Food settings"),
  ];
}

function foodToday() {
  const day = foodDayKey(), list = entriesOn(day), eaten = sumOf(list, "kcal"), exercise = exerciseKcalOn(day);
  const budget = targetOf("kcal") + (food.exerciseInBudget ? exercise : 0), left = E.remaining(targetOf("kcal"), eaten, exercise, food.exerciseInBudget);
  const isToday = day === today();
  const status = !list.length ? "Nothing logged yet" : left >= 0 ? "On track" : `Over by ${energyText(-left)}`;
  return [
    h("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" },
      h("button", { class: "btn round", type: "button", "aria-label": "Previous day", onclick: () => { foodDay = E.shiftKey(day, -1); refresh(); } }, "‹"),
      h("b", { "aria-live": "polite" }, isToday ? "Today" : day === E.shiftKey(today(), -1) ? "Yesterday" : dayText(day)),
      h("button", { class: "btn round", type: "button", "aria-label": "Next day", disabled: isToday,
                    onclick: () => { foodDay = E.shiftKey(day, 1) >= today() ? null : E.shiftKey(day, 1); refresh(); } }, "›")),
    card(
      h("div", { class: "stack", style: "gap:8px;align-items:center;text-align:center" },
        ring(Math.min(1, eaten / budget), left >= 0 ? "energy" : "low", 190, 9,
          [h("b", { class: "big" }, energyNum(Math.abs(left))), h("small", null, `${energyUnitName()} ${left >= 0 ? "left" : "over"}`)]),
        h("p", { class: "caption" }, `${status} · ${energyNum(eaten)} of ${energyText(budget)} eaten`)),
      h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" },
        MACROS.map(([name, k]) => tile(name, `${Math.round(sumOf(list, k))} g`, `of ${Math.round(targetOf(k))} g`))),
      food.exerciseInBudget && exercise > 0 && caption(`Your budget includes ${energyText(exercise)} of exercise.`),
      food.targets.kcal == null && h("button", { class: "item", type: "button", onclick: () => openSheet("Daily targets", targetsSheet) },
        h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, "Set your daily targets"), h("small", null, `Using ${energyText(PLACEHOLDER.kcal)} for now`)),
        h("span", { class: "chev", "aria-hidden": "true" }, "›"))),
    h("h2", { class: "section-title" }, `Meals · ${energyText(eaten)}`),
    MEALS.map(([m, name]) => mealCard(day, m, name, list.filter(e => e.meal === m))),
    exerciseCard(day, exercise),
    weightCard(day),
  ];
}

function mealCard(day, meal, name, items) {
  return card(header(name, { color: "energy", glyph: MEAL_GLYPH[meal], trailing: items.length ? energyText(sumOf(items, "kcal")) : null }),
    items.length
      ? h("div", { class: "list" }, items.map(e => h("button", { class: "item", type: "button", "aria-label": `${e.name}, ${energyText(e.kcal)}. Edit`, onclick: () => editEntry(e) },
          h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, e.name), portionText(e) && h("small", null, portionText(e))),
          h("span", { style: "font-variant-numeric:tabular-nums" }, energyText(e.kcal)))))
      : caption("Nothing logged yet"),
    h("button", { class: "btn", type: "button", "aria-label": `Add to ${name}`, onclick: () => openAdd(meal, day) }, "+ Add"), copyButtons(day, meal));
}
const editEntry = e => (resetFoodForms(), loadFoodDB(), e.per100 ? openSheet("Edit", () => amountSheet({ entry: e })) : openSheet("Quick add", () => quickAddSheet({ entry: e })));

function exerciseCard(day, total) {
  const ws = healthWorkoutsOn(day), xs = food.exercise.filter(x => x.day === day);
  const line = (name, detail, kcal) => [h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, name), detail && h("small", null, detail)),
                                        h("span", { style: "font-variant-numeric:tabular-nums" }, kcal != null ? energyText(kcal) : "—")];
  return card(header("Exercise", { color: "recovery", glyph: "🏃", trailing: total ? energyText(total) : null }),
    ws.length + xs.length
      ? h("div", { class: "list" },
          ws.map(w => h("div", { class: "item", style: "cursor:default" }, line(w.name, `${durationText(w.durationMinutes)} · from Apple Health`, w.energyKcal))),
          xs.map(x => h("button", { class: "item", type: "button", onclick: () => openSheet("Exercise", () => exerciseSheet(day, x)) },
            line(x.name, x.minutes > 0 && durationText(x.minutes), x.kcal))))
      : caption("Nothing logged yet"),
    caption(food.exerciseInBudget ? "Added to your budget. Change this in Food settings." : "Separate from your budget. Change this in Food settings."),
    h("button", { class: "btn", type: "button", onclick: () => openSheet("Log exercise", () => exerciseSheet(day, null)) }, "+ Log exercise"));
}

function weightCard(day) {
  const w = food.weighIns.find(x => x.day === day);
  return card(header("Weight", { color: "rest", glyph: "⚖", trailing: w ? kgText(w.kg) : null }),
    caption(w ? `Weighed in ${day === today() ? "today" : dayText(day)}.` : "No weigh-in. Weighing in most mornings gives a steady trend."),
    h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight", () => weightSheet(day)) }, w ? "Change weight" : "Log weight"));
}

function weightSheet(day) {
  const w = food.weighIns.find(x => x.day === day), [lo, hi] = E.WEIGHT_RANGE_KG;
  return [
    h("label", { class: "field" }, `Weight on ${dayText(day)} (${unit()})`,
      h("input", { id: "wi", type: "number", inputmode: "decimal", step: "0.1", value: w ? +toUnit(w.kg).toFixed(1) : "" })),
    h("p", { id: "wi-error", class: "caption", role: "alert", style: "color:var(--low)" }),
    h("div", { class: "row" },
      w && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.weighIns = food.weighIns.filter(x => x !== w); popSheet(); changed();
        undoable("Weigh-in deleted.", () => food.weighIns.push(w));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const kg = fromUnit(numberOrNull($("wi").value) ?? NaN);
        if (!(kg >= lo && kg <= hi)) { $("wi-error").textContent = `Enter a number between ${Math.round(toUnit(lo))} and ${Math.round(toUnit(hi))} ${unit()}.`; return; }
        if (w) w.kg = kg; else food.weighIns.push({ day, kg });
        popSheet(); changed();
      } }, "Save")),
  ];
}

function exerciseSheet(day, x) {
  return [
    h("label", { class: "field" }, "What", h("input", { id: "xn", type: "text", maxlength: 60, placeholder: "e.g. Swim", value: x?.name ?? "" })),
    h("div", { class: "grid2", style: "gap:10px" },
      h("label", { class: "field" }, `Energy burned (${energyUnitName()})`, h("input", { id: "xk", type: "number", inputmode: "numeric", min: 0, value: x ? Math.round(kj() ? x.kcal * E.KJ_PER_KCAL : x.kcal) : "" })),
      h("label", { class: "field" }, "Minutes (optional)", h("input", { id: "xm", type: "number", inputmode: "numeric", min: 0, value: x?.minutes ?? "" }))),
    caption("Use the number from your watch or the machine. Workouts in your Apple Health import are listed already; don't add them twice."),
    h("p", { id: "x-error", class: "caption", role: "alert", style: "color:var(--low)" }),
    h("div", { class: "row" },
      x && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.exercise = food.exercise.filter(y => y !== x); popSheet(); changed();
        undoable(`Deleted ${x.name}.`, () => food.exercise.push(x));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const name = $("xn").value.trim(), energy = numberOrNull($("xk").value), minutes = numberOrNull($("xm").value);
        const kcal = energy != null && kj() ? energy / E.KJ_PER_KCAL : energy;
        if (!name || !(kcal > 0 && kcal <= 5000) || (minutes != null && !(minutes > 0 && minutes <= 1440))) {
          $("x-error").textContent = "Give it a name and the energy burned (up to 5,000 kcal); minutes, if you add them, between 1 and 1,440."; return;
        }
        const data = { name, kcal, minutes };
        if (x) Object.assign(x, data); else food.exercise.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        popSheet(); changed();
      } }, x ? "Save" : "Log exercise")),
  ];
}

// ---------------------------------------------------------------- adding food

let addState = null, foodDB = null, foodDBState = "idle";
function loadFoodDB() {
  if (foodDBState !== "idle") return;
  foodDBState = "loading";
  fetch("foods.json").then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then(d => {
      foodDB = d.foods.map(([key, name, unit, kcal, proteinG, carbsG, fatG, portions]) =>
        ({ key, name, unit, per100: { kcal, proteinG, carbsG, fatG }, portions, lower: name.toLowerCase() }));
      foodDBState = "ready";
    })
    .catch(() => { foodDBState = "idle"; foodDB = null; addState && (addState.dbFailed = true); })
    .finally(() => {
      if ($("add-results")) $("add-results").replaceChildren(h("div", { class: "stack" }, addResults()));   // keeps focus in the search box
      else if ($("sheet").open) drawSheet();
    });
}
const resetFoodForms = () => { amountSheet.state = quickAddSheet.state = foodEditor.state = null; };
function openAdd(meal, day) {
  resetFoodForms();
  addState = { meal, day, search: "", filter: "all" };
  loadFoodDB();
  openSheet("Add food", addSheet);
}
const fromMyFood = f => ({ name: f.name, unit: f.unit, per100: f.per100, source: `food:${f.id}`,
                           portions: f.servingAmount ? [[`1 ${f.servingName || "serving"}`, f.servingAmount]] : [] });
const fromDB = d => ({ name: d.name, unit: d.unit, per100: d.per100, portions: d.portions, source: `afcd:${d.key}` });
/** What an entry was logged from: your saved food or the database item if it's still there, else the entry's own copy. */
function candidateFromEntry(e) {
  const [kind, id] = (e.source ?? ":").split(/:(.*)/s);
  const mine = kind === "food" && food.foods.find(f => f.id === id);
  if (mine) return fromMyFood(mine);
  const d = kind === "afcd" && foodDB?.find(x => x.key === id);
  if (d) return fromDB(d);
  return { name: e.name, unit: e.unit, per100: e.per100, source: e.source, portions: e.portion ? [[e.portion, e.portionAmount]] : [] };
}
/** Names a food across entries, My Foods and the database: its source, or its name when an entry has none. */
const keyOf = x => x.source ?? x.name;
/** Entries logged as an amount of a food (not quick adds), newest first. */
const loggedFoods = () => food.entries.filter(e => e.per100).sort((a, b) => b.createdAt - a.createdAt);
/** The food behind a key, or null if it's gone (or the database hasn't loaded) and was never logged. */
function candidateFromKey(key, logged) {
  const e = logged.find(x => keyOf(x) === key);
  if (e) return candidateFromEntry(e);
  const mine = food.foods.find(f => `food:${f.id}` === key), d = foodDB?.find(x => `afcd:${x.key}` === key);
  return mine ? fromMyFood(mine) : d ? fromDB(d) : null;
}
function toggleFavourite(c) {
  const key = keyOf(c), on = !food.favourites.includes(key);
  food.favourites = on ? [...food.favourites, key] : food.favourites.filter(k => k !== key);
  changed(false);
  $("add-results").replaceChildren(h("div", { class: "stack" }, addResults()));
  [...document.querySelectorAll("#add-results .star")].find(b => b.dataset.key === key)?.focus();   // the row may have moved
  toast(on ? `Added ${c.name} to favourites.` : `Removed ${c.name} from favourites.`);
}

function addSheet() {
  const st = addState;
  return [
    segmented(MEALS, st.meal, v => { st.meal = v; replaceSheet(addSheet); }, "Meal"),
    h("input", { type: "search", placeholder: "Search foods", "aria-label": "Search foods", value: st.search, enterkeyhint: "search",
                 oninput: e => { st.search = e.target.value; $("add-results").replaceChildren(h("div", { class: "stack" }, addResults())); } }),
    segmented([["all", "All"], ["mine", "My Foods"], ["db", "Database"]], st.filter, v => { st.filter = v; replaceSheet(addSheet); }, "Search in"),
    h("div", { id: "add-results" }, h("div", { class: "stack" }, addResults())),
  ];
}
function addResults() {
  const st = addState, words = st.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const star = (c, on = food.favourites.includes(keyOf(c))) => h("button", { class: "star", type: "button", "data-key": keyOf(c),
    "aria-pressed": String(on), "aria-label": `Favourite ${c.name}`, onclick: () => toggleFavourite(c) }, on ? "★" : "☆");
  const rowFor = c => h("div", { class: "row", style: "flex-wrap:nowrap;gap:4px" }, star(c), openRow(c));
  const openRow = c => h("button", { class: "item", type: "button", onclick: () => openSheet(c.name, () => amountSheet({ cand: c, meal: st.meal, day: st.day })) },
    h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, c.name), h("small", null, `${energyText(c.per100.kcal)} per 100 ${c.unit === "ml" ? "mL" : "g"}`)),
    h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  const listCard = cands => card(h("div", { class: "list" }, cands.map(rowFor)));
  const action = (glyph, title, detail, onclick) => h("button", { class: "item", type: "button", onclick },
    h("span", { class: "chip-icon", style: "--c:var(--energy)", "aria-hidden": "true" }, glyph),
    h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, title), h("small", null, detail)), h("span", { class: "chev", "aria-hidden": "true" }, "›"));
  const actions = card(h("div", { class: "list" },
    action("⚡", "Quick add", "Just an energy number", () => openSheet("Quick add", () => quickAddSheet({ meal: st.meal, day: st.day }))),
    action("✎", "Create a food", "From a label, saved to My Foods", () => openSheet("New food", () => foodEditor({ thenLog: true }))),
    action("▥", "Scan a barcode", "Finds foods you've saved with their barcode", () => openSheet("Scan a barcode", scanSheet))));
  const dbNote = st.dbFailed ? caption("The food database couldn't load. Connect to the internet once and it's kept for offline use.")
    : foodDBState === "loading" ? caption("Loading the food database…") : null;
  const mineSorted = [...food.foods].sort((a, b) => a.name.localeCompare(b.name));

  if (!words.length) {
    if (st.filter === "db") return [dbNote, caption(`Search ${(foodDB?.length ?? 1588).toLocaleString()} foods from the Australian Food Composition Database. Values are per 100 g, or per 100 mL for drinks.`), caption(FOOD_SOURCE)];
    if (st.filter === "mine") return [actions, mineSorted.length ? listCard(mineSorted.map(fromMyFood)) : caption("No saved foods yet. Create one from a nutrition label.")];
    const logged = loggedFoods(), q = E.quickFoods(logged.map(keyOf), food.favourites);
    const section = (title, keys) => {
      const cands = keys.map(k => candidateFromKey(k, logged)).filter(Boolean);
      return cands.length > 0 && [h("h3", null, title), listCard(cands)];
    };
    return [section("Favourites", q.favourites), section("Recent", q.recent), actions, section("Frequent", q.frequent)];
  }
  const match = lower => words.every(w => lower.includes(w));
  const mine = st.filter === "db" ? [] : mineSorted.filter(f => match(f.name.toLowerCase())).map(fromMyFood);
  const fromDb = st.filter === "mine" || !foodDB ? [] : foodDB.filter(d => match(d.lower))
    .sort((a, b) => (b.lower.startsWith(words[0]) - a.lower.startsWith(words[0])) || a.name.length - b.name.length).slice(0, 40).map(fromDB);
  return [
    mine.length > 0 && [h("h3", null, "My Foods"), listCard(mine)],
    fromDb.length > 0 && [h("h3", null, "Database"), listCard(fromDb)],
    st.filter !== "mine" && dbNote,
    !mine.length && !fromDb.length && foodDBState !== "loading" && [caption(`No foods match "${st.search.trim()}".`), actions],
  ];
}

/** How much of a food: a portion (from the database or your serving) or plain grams / millilitres. */
function amountSheet({ cand, entry, meal, day }) {
  const c = entry ? candidateFromEntry(entry) : cand, u = c.unit === "ml" ? "mL" : "g";
  const last = entry ?? loggedFoods().find(e => keyOf(e) === keyOf(c) && e.qty > 0);   // a new entry starts from the last portion
  const options = [[u, 1], ...c.portions];
  if (last?.portion && !options.some(o => o[0] === last.portion)) options.push([last.portion, last.portionAmount]);
  const key = entry ? entry.id : `${c.source}|${c.name}|${meal}|${day}`;   // the same food opened for another meal starts again
  if (amountSheet.state?.key !== key) {
    const medium = options.find(o => /\bmedium\b/.test(o[0])), first = medium ?? options[1];
    const label = last ? last.portion : first?.[0] ?? null;   // null: plain grams or millilitres
    amountSheet.state = { key, label, qty: last ? last.qty : label ? 1 : 100, meal: entry?.meal ?? meal };
  }
  const st = amountSheet.state;
  st.portion = Math.max(0, st.label ? options.findIndex(o => o[0] === st.label) : 0);   // by name: the list grows when the database loads
  const calc = () => {
    const amount = st.qty * options[st.portion][1], part = k => (c.per100[k] == null ? null : E.scaled(c.per100[k], amount));
    return { amount, kcal: part("kcal"), proteinG: part("proteinG"), carbsG: part("carbsG"), fatG: part("fatG") };
  };
  const preview = () => {
    const v = calc();
    return st.qty > 0 ? [h("b", { class: "big" }, energyText(v.kcal)),
      h("small", null, `${Math.round(v.amount).toLocaleString()} ${u} · ` + MACROS.map(([n, k]) => `${n.toLowerCase()} ${v[k] == null ? "—" : `${Math.round(v[k])} g`}`).join(" · "))]
      : caption("Enter an amount above 0.");
  };
  const redrawPreview = () => $("amt-preview").replaceChildren(...[preview()].flat());
  return [
    caption(`${energyText(c.per100.kcal)} per 100 ${u}${c.source?.startsWith("afcd:") ? " · Australian Food Composition Database" : ""}`),
    h("div", { class: "grid2", style: "gap:10px" },
      h("label", { class: "field" }, "Amount", h("input", { type: "number", inputmode: "decimal", min: 0, step: st.portion ? "0.25" : "1", value: st.qty,
        oninput: e => { st.qty = Number(e.target.value) || 0; redrawPreview(); } })),
      h("label", { class: "field" }, "Unit", h("select", { onchange: e => {
        const was = options[st.portion][1];
        st.portion = +e.target.value; st.label = st.portion ? options[st.portion][0] : null;
        st.qty = st.portion ? 1 : Math.round(st.qty * was) || 100;   // a portion means one of it; grams keep the weight you had
        replaceSheet(() => amountSheet({ cand, entry, meal, day }));
      } }, options.map(([label, amount], i) => h("option", { value: i, selected: i === st.portion }, i ? `${label} (${Math.round(amount)} ${u})` : label))))),
    h("div", { id: "amt-preview", class: "stack", style: "gap:2px" }, preview()),
    segmented(MEALS, st.meal, v => { st.meal = v; replaceSheet(() => amountSheet({ cand, entry, meal, day })); }, "Meal"),
    h("div", { class: "row" },
      entry && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.entries = food.entries.filter(x => x !== entry); amountSheet.state = null; $("sheet").close(); changed();
        undoable(`Deleted ${entry.name}.`, () => food.entries.push(entry));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const v = calc();
        if (!(st.qty > 0) || v.amount > 10000) { toast("Enter an amount above 0 (at most 10 kg)."); return; }
        const data = { meal: st.meal, name: c.name, unit: c.unit, per100: c.per100, qty: st.qty, portion: st.portion ? options[st.portion][0] : null,
                       portionAmount: options[st.portion][1], kcal: v.kcal, proteinG: v.proteinG, carbsG: v.carbsG, fatG: v.fatG, source: c.source ?? null };
        if (entry) Object.assign(entry, data); else food.entries.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        amountSheet.state = null; $("sheet").close(); changed();
        toast(entry ? "Saved." : `Added ${c.name} to ${MEAL_NAME[st.meal].toLowerCase()}.`);
      } }, entry ? "Save" : `Add to ${MEAL_NAME[st.meal].toLowerCase()}`)),
  ];
}

/** An energy number with optional macros, for food without a label. */
function quickAddSheet({ entry, meal, day }) {
  const key = entry?.id ?? `new|${meal}|${day}`;
  if (quickAddSheet.state?.key !== key) quickAddSheet.state = { key, meal: entry?.meal ?? meal, unit: food.energyUnit,
    energy: entry ? Math.round(kj() ? entry.kcal * E.KJ_PER_KCAL : entry.kcal) : "", name: entry?.name === "Quick add" ? "" : entry?.name ?? "",
    proteinG: entry?.proteinG ?? "", carbsG: entry?.carbsG ?? "", fatG: entry?.fatG ?? "" };
  const st = quickAddSheet.state, redraw = () => replaceSheet(() => quickAddSheet({ entry, meal, day }));
  const field = (label, k, mode = "decimal") => h("label", { class: "field" }, label,
    h("input", { type: k === "name" ? "text" : "number", inputmode: k === "name" ? null : mode, min: 0, value: st[k], maxlength: 60, placeholder: k === "name" ? "e.g. Café muffin" : null,
                 oninput: e => { st[k] = e.target.value; } }));
  return [
    h("div", { class: "row", style: "flex-wrap:nowrap;align-items:end" },
      h("div", { style: "flex:1" }, field("Energy", "energy", "numeric")),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], st.unit, v => { st.unit = v; redraw(); }, "Energy unit")),
    field("Name (optional)", "name"),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => field(`${n} (g)`, k))),
    segmented(MEALS, st.meal, v => { st.meal = v; redraw(); }, "Meal"),
    h("div", { class: "row" },
      entry && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.entries = food.entries.filter(x => x !== entry); quickAddSheet.state = null; $("sheet").close(); changed();
        undoable(`Deleted ${entry.name}.`, () => food.entries.push(entry));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const energy = numberOrNull(st.energy), kcal = energy != null && st.unit === "kJ" ? energy / E.KJ_PER_KCAL : energy;
        const macros = Object.fromEntries(MACROS.map(([, k]) => [k, numberOrNull(st[k])]));
        if (!(kcal >= 0 && kcal <= 10000) || Object.values(macros).some(v => v != null && !(v >= 0 && v <= 1000))) {
          toast("Enter the energy (up to 10,000 kcal) and, if you like, protein, carbs and fat in grams."); return;
        }
        const data = { meal: st.meal, name: st.name.trim() || "Quick add", kcal, ...macros, per100: null, source: null };
        if (entry) Object.assign(entry, data); else food.entries.push({ id: uuid(), day, createdAt: nowRef(), ...data });
        quickAddSheet.state = null; $("sheet").close(); changed();
        toast(entry ? "Saved." : `Added to ${MEAL_NAME[st.meal].toLowerCase()}.`);
      } }, entry ? "Save" : `Log to ${MEAL_NAME[st.meal].toLowerCase()}`)),
  ];
}

/** A food from a nutrition label, saved to My Foods. thenLog: open the amount sheet after saving. */
function foodEditor({ food: f = null, thenLog = false, barcode = "" } = {}) {
  const key = f?.id ?? `new|${barcode}`;
  if (foodEditor.state?.key !== key) foodEditor.state = f
    ? { key, name: f.name, basis: "100", unit: f.unit, servingAmount: f.servingAmount ?? "", servingName: f.servingName ?? "", energyUnit: food.energyUnit,
        energy: +(kj() ? f.per100.kcal * E.KJ_PER_KCAL : f.per100.kcal).toFixed(1), proteinG: f.per100.proteinG ?? "", carbsG: f.per100.carbsG ?? "", fatG: f.per100.fatG ?? "", barcode: f.barcode ?? "" }
    : { key, name: "", basis: "100", unit: "g", servingAmount: "", servingName: "", energyUnit: food.energyUnit, energy: "", proteinG: "", carbsG: "", fatG: "", barcode };
  const st = foodEditor.state, redraw = () => replaceSheet(() => foodEditor({ food: f, thenLog, barcode }));
  const u = st.unit === "ml" ? "mL" : "g", per = st.basis === "100" ? `per 100 ${u}` : "per serving";
  const input = (label, k, props = {}) => h("label", { class: "field" }, label,
    h("input", { type: "number", inputmode: "decimal", min: 0, value: st[k], oninput: e => { st[k] = e.target.value; }, ...props }));
  return [
    h("label", { class: "field" }, "Name", h("input", { type: "text", maxlength: 80, placeholder: "e.g. Rolled oats", value: st.name, oninput: e => { st.name = e.target.value; } })),
    h("div", { class: "row", style: "flex-wrap:nowrap" },
      h("div", { style: "flex:1" }, segmented([["100", `Per 100 ${u}`], ["serving", "Per serving"]], st.basis, v => { st.basis = v; redraw(); }, "Label values are")),
      segmented([["g", "g"], ["ml", "mL"]], st.unit, v => { st.unit = v; redraw(); }, "Unit")),
    h("div", { class: "grid2", style: "gap:10px" },
      input(`Serving size (${u})${st.basis === "100" ? ", optional" : ""}`, "servingAmount"),
      h("label", { class: "field" }, "Serving name (optional)", h("input", { type: "text", maxlength: 30, placeholder: "slice, cup", value: st.servingName, oninput: e => { st.servingName = e.target.value; } }))),
    h("div", { class: "row", style: "flex-wrap:nowrap;align-items:end" },
      h("div", { style: "flex:1" }, input(`Energy ${per}`, "energy")),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], st.energyUnit, v => { st.energyUnit = v; redraw(); }, "Energy unit")),
    caption("Australian labels list kJ. Switch to kJ to type it straight in."),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => input(`${n} (g)`, k))),
    h("label", { class: "field" }, "Barcode (optional)", h("input", { type: "text", inputmode: "numeric", maxlength: 20, value: st.barcode, oninput: e => { st.barcode = e.target.value; } })),
    h("div", { class: "row" },
      f && h("button", { class: "btn destructive", type: "button", style: "flex:1", onclick: () => {
        food.foods = food.foods.filter(x => x !== f); foodEditor.state = null; popSheet(); changed();
        undoable(`Deleted ${f.name}. Meals you logged with it stay.`, () => food.foods.push(f));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const serving = numberOrNull(st.servingAmount), energy = numberOrNull(st.energy), code = st.barcode.replace(/\D/g, "");
        const macros = MACROS.map(([, k]) => numberOrNull(st[k]));
        const problem = !st.name.trim() ? "Give the food a name."
          : serving != null && !(serving > 0 && serving <= 5000) ? `Serving size must be between 1 and 5,000 ${u}.`
          : st.basis === "serving" && serving == null ? "Enter the serving size the label values are for."
          : !(energy >= 0 && energy <= (st.energyUnit === "kJ" ? 4000 : 1000) * (st.basis === "serving" ? serving / 100 : 1)) ? "Enter the energy from the label (at most 1,000 kcal per 100 g)."
          : macros.some(v => v != null && !(v >= 0 && v <= 100 * (st.basis === "serving" ? serving / 100 : 1))) ? "Protein, carbs and fat can't be more than the food itself weighs."
          : code && food.foods.some(x => x !== f && x.barcode === code) ? "Another of your foods has this barcode." : null;
        if (problem) { toast(problem, 4000); return; }
        const toPer100 = v => (v == null ? null : st.basis === "serving" ? v * 100 / serving : v);
        const kcal = toPer100(st.energyUnit === "kJ" ? energy / E.KJ_PER_KCAL : energy);
        const data = { name: st.name.trim(), unit: st.unit, servingAmount: serving, servingName: st.servingName.trim() || null, barcode: code || null,
                       per100: { kcal, proteinG: toPer100(macros[0]), carbsG: toPer100(macros[1]), fatG: toPer100(macros[2]) } };
        foodEditor.state = null;
        if (f) { Object.assign(f, data); popSheet(); changed(false); toast("Saved."); return; }
        const made = { id: uuid(), createdAt: nowRef(), ...data };
        food.foods.push(made); changed();
        if (thenLog && addState) replaceSheet(() => amountSheet({ cand: fromMyFood(made), meal: addState.meal, day: addState.day }), made.name);
        else { popSheet(); toast(`Saved ${made.name} to My Foods.`); }
      } }, f ? "Save" : thenLog ? "Save and log" : "Save food")),
  ];
}

/** Matches barcodes against your own foods only: nothing is looked up online. */
function scanSheet() {
  const find = raw => {
    const code = String(raw).replace(/\D/g, ""), f = code && food.foods.find(x => x.barcode === code);
    if (f) { replaceSheet(() => amountSheet({ cand: fromMyFood(f), meal: addState?.meal ?? "snacks", day: addState?.day ?? today() }), f.name); return; }
    toast(code ? "Not in your foods yet. Add it once from the label and later scans find it." : "Type the numbers under the barcode.", 4000);
    if (code) replaceSheet(() => foodEditor({ thenLog: true, barcode: code }), "New food");
  };
  const canScan = "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
  const video = canScan && h("video", { muted: true, playsinline: true, "aria-label": "Camera view for scanning" });
  if (video) startScanner(video, find);
  return [
    video ? h("div", { class: "scan" }, video) : caption("This browser can't read barcodes with the camera (Safari can't yet). Type the numbers under the barcode instead."),
    h("label", { class: "field" }, "Barcode number", h("input", { id: "bc", type: "text", inputmode: "numeric", maxlength: 20, enterkeyhint: "search",
      onkeydown: e => { if (e.key === "Enter") find(e.target.value); } })),
    h("button", { class: "btn primary wide", type: "button", onclick: () => find($("bc").value) }, "Find"),
    caption("Scanning matches barcodes you've saved on your own foods. Strain doesn't look products up online."),
  ];
}
async function startScanner(video, found) {
  let stream;
  try {
    const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream; await video.play();
    while (video.isConnected) {
      const codes = await detector.detect(video).catch(() => []);
      if (codes.length) { found(codes[0].rawValue); break; }
      await new Promise(r => setTimeout(r, 250));
    }
  } catch {
    if (video.isConnected) video.replaceWith(caption("The camera isn't available. Allow camera access for this site, or type the number."));
  } finally { stream?.getTracks().forEach(t => t.stop()); }
}

// ---------------------------------------------------------------- History and Progress

function foodHistory() {
  const month = foodMonth ?? today().slice(0, 7), [y, m] = month.split("-").map(Number);
  const keys = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const byDay = {};
  for (const e of food.entries) if (e.day.startsWith(month)) byDay[e.day] = (byDay[e.day] ?? 0) + e.kcal;
  const logged = Object.keys(byDay), lead = (E.keyToDate(keys[0]).getDay() - firstWeekday % 7 + 7) % 7;
  const shift = n => { const d = new Date(y, m - 1 + n, 1); foodMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; refresh(); };
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + (firstWeekday - 1 + i) % 7).toLocaleDateString(undefined, { weekday: "narrow" }));   // 1 Jan 2024 was a Monday
  return [
    card(
      h("div", { class: "row", style: "justify-content:space-between;flex-wrap:nowrap" },
        h("button", { class: "btn round", type: "button", "aria-label": "Previous month", onclick: () => shift(-1) }, "‹"),
        h("b", null, E.keyToDate(keys[0]).toLocaleDateString(undefined, { month: "long", year: "numeric" })),
        h("button", { class: "btn round", type: "button", "aria-label": "Next month", disabled: month >= today().slice(0, 7), onclick: () => shift(1) }, "›")),
      h("div", { class: "month" },
        weekdays.map(d => h("small", { class: "wd", "aria-hidden": "true" }, d)),
        Array.from({ length: lead }, () => h("span")),
        keys.map(k => h("button", { type: "button", disabled: k > today(), class: [byDay[k] != null && "logged", k === today() && "today"].filter(Boolean).join(" "),
            "aria-label": `${dayText(k)}: ${byDay[k] != null ? energyText(byDay[k]) : "nothing logged"}`,
            onclick: () => { foodDay = k === today() ? null : k; foodView = "today"; refresh(); } },
          h("b", null, String(+k.slice(8))), h("small", null, byDay[k] != null ? energyNum(byDay[k]) : "·"))))),
    h("div", { class: "grid2" },
      card(h("b", { class: "big" }, String(logged.length)), caption("Days logged")),
      card(h("b", { class: "big" }, logged.length ? energyText(sumOf(Object.values(byDay).map(kcal => ({ kcal })), "kcal") / logged.length) : "—"), caption("Daily average"))),
    caption("The average counts logged days only. Tap a day to open it and make changes."),
  ];
}

function foodProgress() {
  const ws = [...food.weighIns].sort((a, b) => (a.day < b.day ? -1 : 1)), trend = E.weightTrend(ws.map(w => w.kg));
  const latestTrend = trend[trend.length - 1] ?? food.profile.startWeightKg, perWeek = E.trendPerWeek(ws);
  const bmi = E.bmi(latestTrend, food.profile.heightCm);
  const keys = E.lastDays(today(), 90).filter(k => ws.length && k >= ws[0].day);
  const values = Object.fromEntries(ws.map((w, i) => [w.day, toUnit(trend[i])]));
  const signed = kg => `${kg > 0 ? "+" : kg < 0 ? "−" : ""}${kgText(Math.abs(kg))}`;

  const week0 = E.weekStart(new Date(), firstWeekday), weekDays = E.lastDays(today(), E.daysBetween(week0, today()) + 1);
  const weekEntries = food.entries.filter(e => e.day >= week0 && e.day <= today());
  const loggedDays = new Set(weekEntries.map(e => e.day)), n = loggedDays.size;
  const avg = k => (n ? sumOf(weekEntries, k) / n : null);
  const weekExercise = weekDays.reduce((a, d) => a + exerciseKcalOn(d), 0);
  const sessions = weekDays.reduce((a, d) => a + food.exercise.filter(x => x.day === d).length + healthWorkoutsOn(d).length, 0);
  const streak = E.loggingStreak(new Set(food.entries.map(e => e.day)), today());
  return [
    card(header("Weight trend", { color: "rest", glyph: "⚖", trailing: ws.length > 1 ? "last 90 days" : null }),
      ws.length > 1 && keys.length
        ? chart({ keys, values, color: "rest", axes: true, height: 170, label: "Weight trend for the last 90 days", format: v => `${num(v, 1)} ${unit()} trend`, hint: "Tap a weigh-in for its trend weight." })
        : caption("Log a weigh-in most mornings. Daily numbers jump around with water; the smoothed trend shows where you're really heading."),
      h("div", { class: "tiles" },
        tile("Trend weight", kgText(latestTrend), ws.length ? `latest weigh-in ${kgText(ws[ws.length - 1].kg)}` : "your starting weight"),
        tile("Change per week", perWeek == null ? "—" : signed(perWeek), perWeek == null ? "needs weigh-ins a week apart" : "over the last 4 weeks"),
        tile("BMI", num(bmi, 1), `height ${heightText(food.profile.heightCm)}`)),
      caption("The trend moves 10% of the way toward each weigh-in. BMI is a rough guide for adults: it can't tell muscle from fat."),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight", () => weightSheet(today())) }, "Log today's weight")),
    card(header("This week", { color: "energy", glyph: "▦", trailing: `${shortDate(E.keyToDate(week0).getTime())} – today` }),
      h("div", { class: "tiles" },
        tile("Average per logged day", n ? energyText(avg("kcal")) : "—", n ? `${Math.round(avg("kcal") / targetOf("kcal") * 100)}% of your ${food.targets.kcal == null ? "placeholder " : ""}target` : "nothing logged yet"),
        MACROS.map(([name, k]) => tile(name, n ? `${Math.round(avg(k))} g` : "—", `target ${Math.round(targetOf(k))} g`)),
        tile("Days logged", `${n} of ${weekDays.length}`),
        tile("Exercise", energyText(weekExercise), plural(sessions, "session")))),
    card(header("Logging streak", { color: "good", glyph: "✓" }),
      h("b", { class: "big" }, plural(streak, "day")),
      caption(streak ? "Days in a row with food logged. Every logged day counts, whatever the total." : "Log something today to start a streak.")),
  ];
}

// ---------------------------------------------------------------- settings

export function foodSettings() {
  const p = food.profile, t = food.targets;
  const sw = h("input", { type: "checkbox", class: "switch", id: "ex-budget", checked: food.exerciseInBudget,
                          onchange: e => { food.exerciseInBudget = e.target.checked; changed(false); } });
  return [
    card(header("You", { color: "rest", glyph: "⚖" }),
      h("div", { class: "tiles" }, tile("Starting weight", kgText(p.startWeightKg)), tile("Height", heightText(p.heightCm))),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Weight and height", profileSheet) }, "Change weight and height")),
    card(header("Daily targets", { color: "energy", glyph: "◎" }),
      caption(t.kcal == null ? `Not set yet: using ${energyText(PLACEHOLDER.kcal)} and ${MACROS.map(([n, k]) => `${PLACEHOLDER[k]} g ${n.toLowerCase()}`).join(", ")} for now.`
        : `${energyText(t.kcal)}` + MACROS.map(([n, k]) => (t[k] != null ? `, ${t[k]} g ${n.toLowerCase()}` : "")).join("")),
      h("button", { class: "btn", type: "button", onclick: () => openSheet("Daily targets", targetsSheet) }, "Type in your own numbers")),
    card(header("Preferences", { color: "muted", glyph: "⚙" }),
      h("span", null, "Energy unit"),
      segmented([["kcal", "kcal"], ["kJ", "kJ"]], food.energyUnit, v => { food.energyUnit = v; changed(false); }, "Energy unit"),
      h("label", { class: "row", for: "ex-budget", style: "justify-content:space-between;flex-wrap:nowrap" },
        h("span", null, h("b", null, "Add exercise to budget"), h("br"), h("small", { class: "caption" }, food.exerciseInBudget ? "On: exercise adds to what you can eat" : "Off: exercise is shown separately")), sw)),
    card(header("My Foods", { color: "energy", glyph: "✎", trailing: plural(food.foods.length, "food") }),
      food.foods.length ? h("div", { class: "list" }, [...food.foods].sort((a, b) => a.name.localeCompare(b.name)).map(f =>
        h("button", { class: "item", type: "button", onclick: () => { resetFoodForms(); openSheet(f.name, () => foodEditor({ food: f })); } },
          h("span", { class: "grow" }, h("b", { style: "font-size:.9rem" }, f.name), h("small", null, `${energyText(f.per100.kcal)} per 100 ${f.unit === "ml" ? "mL" : "g"}${f.barcode ? " · barcode" : ""}`)),
          h("span", { class: "chev", "aria-hidden": "true" }, "›"))))
        : caption("Foods you create from labels appear here."),
      h("button", { class: "btn", type: "button", onclick: () => { resetFoodForms(); addState = null; openSheet("New food", () => foodEditor()); } }, "+ New food")),
    caption("Food entries, My Foods, exercise, weigh-ins and these settings are part of Strain's backup (Settings → Export full backup)."),
    caption(FOOD_SOURCE),
  ];
}
function profileSheet() {
  return [profileFields(food.profile),
    caption("This is your starting weight. Log weigh-ins on the Food tab to follow your trend."),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const p = readProfile();
      if (!p) return;
      food.profile = { ...food.profile, ...p }; popSheet(); changed(false); toast("Saved.");
    } }, "Save")];
}
function targetsSheet() {
  const t = food.targets;
  const input = (label, id, v) => h("label", { class: "field" }, label, h("input", { id, type: "number", inputmode: "numeric", min: 0, value: v ?? "", placeholder: "not set" }));
  return [
    caption("Type the numbers you want to aim for each day. Leave one empty to leave it unset."),
    input(`Energy (${energyUnitName()})`, "tg-kcal", t.kcal == null ? null : Math.round(kj() ? t.kcal * E.KJ_PER_KCAL : t.kcal)),
    h("div", { class: "tiles", style: "grid-template-columns:repeat(3,1fr)" }, MACROS.map(([n, k]) => input(`${n} (g)`, `tg-${k}`, t[k]))),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const energy = numberOrNull($("tg-kcal").value), kcal = energy != null && kj() ? energy / E.KJ_PER_KCAL : energy;
      const macros = Object.fromEntries(MACROS.map(([, k]) => [k, numberOrNull($(`tg-${k}`).value)]));
      if ((kcal != null && !(kcal >= 800 && kcal <= 8000)) || Object.values(macros).some(v => v != null && !(v >= 0 && v <= 1000))) {
        toast("Energy must be between 800 and 8,000 kcal (3,350 to 33,500 kJ), and each of protein, carbs and fat at most 1,000 g.", 5000); return;
      }
      food.targets = Object.fromEntries(Object.entries({ kcal, ...macros }).filter(([, v]) => v != null));
      popSheet(); changed(false); toast("Targets saved.");
    } }, "Save"),
  ];
}

/** Brings the food log from a backup: entries matched by id, weigh-ins by day; settings from the file win. */
