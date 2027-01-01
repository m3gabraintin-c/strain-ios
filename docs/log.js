import * as E from "./engine.js";
import { $, caption, card, changed, countsTowardLoad, db, describeRecord, exById, h, header, lastSetOf, longDate, msToRef, nowRef, num,
  openSheet, plural, popSheet, prefillSetOf, prefs, records, refToMs, replaceSheet, save, sessionLoad, SET_TYPE_NAME, shortDate, stepper, tapCard, toast,
  todaySession, toUnit, typeBadge, undoable, unit, unitStep, uuid, weightShown, weightText, weightTyped } from "./ui.js";
import { refresh } from "./app.js";

// ============================================================ Log

let selected = null, logReps = null, logWeight = null, logType = "normal", logNote = "";
let restUntil = 0, bestNotice = null, bestTimer = null;
export const routineById = id => db.routines.find(r => r.id === id);
const restText = sec => sec % 60 ? (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${sec % 60} s`) : `${sec / 60} min`;

/** Takes one thing off the page without a redraw, which would wipe whatever is half-typed in an open sheet. */
const removeNow = selector => document.querySelector(selector)?.remove();
/** Counts down on screen only: no notifications, so it works while the page is open. */
function restTick() {
  const left = Math.ceil((restUntil - Date.now()) / 1000), el = $("rest-left");
  if (left > 0) { if (el) el.textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; return; }
  clearInterval(restTick.timer); restTick.timer = null;
  if (restUntil) { restUntil = 0; navigator.vibrate?.([200, 100, 200]); toast("Rest over"); removeNow(".rest-bar"); }
}
function startRest(ms) {
  restUntil = ms;
  clearInterval(restTick.timer); restTick.timer = setInterval(restTick, 250);
}
function restBar() {
  if (restUntil <= Date.now()) return null;
  return h("div", { class: "row rest-bar", role: "timer", "aria-label": "Rest timer" },
    h("b", { id: "rest-left", class: "grow", style: "font-variant-numeric:tabular-nums" }, ""),
    h("button", { class: "btn", type: "button", onclick: () => { startRest(restUntil + 15e3); restTick(); } }, "+15 s"),
    h("button", { class: "btn", type: "button", onclick: () => { restUntil = 0; clearInterval(restTick.timer); removeNow(".rest-bar"); } }, "Skip"));
}

/** Today's order and skips for the active routine (RoutinePlan), or null on another day or with no routine. */
const currentPlan = () => {
  const p = prefs.routinePlan;
  return p && p.routineID === prefs.activeRoutine && p.day === E.dayKey() && routineById(p.routineID) ? p : null;
};
/** Exercises with a set in this session that wasn't a warm-up. */
const doneIn = session => new Set((session?.sets ?? []).filter(x => E.setCounts(x.type)).map(x => x.exerciseID));
/** One tap: today's plan from the routine's order, first exercise selected and pre-filled from its last set. */
function startRoutine(r) {
  const done = doneIn(todaySession());
  const p = E.startPlan(r.id, E.dayKey(), r.exerciseIDs, new Set(db.exercises.filter(e => !e.isArchived).map(e => e.id)));
  prefs.activeRoutine = r.id; prefs.routinePlan = p;
  selected = E.planNext(p, null, done) ?? E.planRemaining(p)[0] ?? null; logReps = logWeight = null;
  save(); refresh();
}
function endRoutine() { prefs.activeRoutine = null; prefs.routinePlan = null; logReps = logWeight = null; save(); refresh(); }
function updatePlan(p) { if (p) { prefs.routinePlan = p; save(); } refresh(); }

export function renderLog() {
  // A routine picked on an earlier day (or before plans existed) ends, so today starts with the Start buttons.
  if (prefs.activeRoutine && !currentPlan()) { prefs.activeRoutine = null; prefs.routinePlan = null; save(); }
  const routine = routineById(prefs.activeRoutine), plan = currentPlan();
  const all = db.exercises.filter(e => !e.isArchived);
  const active = routine ? (plan ? E.planRemaining(plan) : routine.exerciseIDs).map(exById).filter(e => e && !e.isArchived) : all;
  if (!exById(selected) || exById(selected).isArchived) { selected = active[0]?.id ?? null; logReps = logWeight = null; }
  const ex = exById(selected), last = ex && lastSetOf(ex.id), from = ex && prefillSetOf(ex.id);
  if (logReps == null) { logReps = from?.reps ?? 10; logWeight = from?.weightKg ?? 0; logType = "normal"; logNote = ""; }   // logWeight is kg
  const session = todaySession();
  const add = (reps, weightKg, note, type) => {
    let s = todaySession();
    if (!s) { s = { id: uuid(), date: nowRef(), durationMinutes: null, effort: null, sets: [] }; db.sessions.push(s); }
    // A personal best beats every earlier set of this exercise, warm-ups aside; the very first set doesn't count as one.
    const repsFirst = ex.kind === "bodyweight", top = E.best(records(ex.id), repsFirst), rec = { reps, weightKg };
    const isBest = E.setCounts(type) && top && E.isBetter(rec, top, repsFirst);
    s.sets.push({ id: uuid(), exerciseID: ex.id, reps, weightKg, note, type, createdAt: nowRef() });
    if (prefs.restSeconds > 0) startRest(Date.now() + prefs.restSeconds * 1000);
    if (isBest) { bestNotice = `🏆 New personal best: ${describeRecord(ex, rec)}`; clearTimeout(bestTimer); bestTimer = setTimeout(() => { bestNotice = null; removeNow(".best-notice"); }, 5000); }
    logNote = "";
    changed(); toast(`Added: ${ex.name}, ${reps} reps.`);
    restTick();
  };
  const doneToday = doneIn(session);
  const countToday = id => (session?.sets ?? []).filter(x => x.exerciseID === id && E.setCounts(x.type)).length;
  const next = plan && exById(E.planNext(plan, selected, doneToday));
  return [
    !routine && db.routines.length > 0 && all.length > 0 && card(
      h("h3", null, "Start a routine"),
      h("div", { class: "list" }, db.routines.map(r => {
        const n = r.exerciseIDs.filter(id => all.some(e => e.id === id)).length;
        return h("button", { class: "item", type: "button", disabled: n === 0, onclick: () => startRoutine(r) },
          h("span", { class: "grow" }, h("b", null, `▶ Start ${r.name}`), h("small", null, n === 1 ? "1 exercise" : `${n} exercises`)));
      })),
      caption("Weights pre-fill from the last time you did each exercise.")),
    card(
      h("div", { class: "row", style: "justify-content:space-between" }, h("h3", null, "Exercise"),
        h("label", { class: "row", style: "gap:6px" }, h("small", null, "Routine"),
          h("select", { "aria-label": "Routine", onchange: e => {
            if (e.target.value === "edit") { e.target.value = prefs.activeRoutine ?? ""; openSheet("Routines", routinesSheet); return; }
            const r = routineById(e.target.value); if (r) startRoutine(r); else endRoutine(); } },
            h("option", { value: "", selected: !routine }, "All exercises"),
            db.routines.map(r => h("option", { value: r.id, selected: r === routine }, r.name)),
            h("option", { value: "edit" }, "Edit routines…")))),
      active.length ? h("div", { class: "chips", role: "radiogroup", "aria-label": "Exercise" }, active.map(e =>
        h("button", { type: "button", class: "chip", role: "radio", "aria-checked": String(e.id === selected),
                      onclick: () => { selected = e.id; logReps = logWeight = null; refresh(); } },
          (routine && doneToday.has(e.id) ? "✓ " : "") + e.name + (routine && countToday(e.id) ? ` · ${countToday(e.id)}` : ""))))
        : caption(routine ? "This routine has no active exercises. Edit it in Settings → Routines." : "No active exercises. Add one in Settings → Manage exercises."),
      routine && active.length > 0 && h("div", { class: "row", style: "justify-content:space-between" },
        caption(`${active.filter(e => doneToday.has(e.id)).length} of ${active.length} exercises done today`),
        next && h("button", { class: "link strong", type: "button", onclick: () => { selected = next.id; logReps = logWeight = null; refresh(); } }, `Next: ${next.name}`)),
      plan && h("button", { class: "link", type: "button", onclick: () => openSheet(routine.name, planSheet) }, "⇅ Reorder or skip for today"),
      ex && [
        h("label", { class: "field" }, "Reps", stepper("reps", logReps, 1, 0, 1000, "reps")),
        h("label", { class: "field" }, `${ex.kind === "bodyweight" ? "Added weight" : ex.perArm ? "Weight per arm" : "Weight"} (${unit()})`,
          stepper("weight", weightShown(logWeight), unitStep(), 0, Math.round(toUnit(1000)), `weight in ${unit() === "lb" ? "pounds" : "kilograms"}`)),
        h("label", { class: "field" }, "Set type", typeSelect("set-type", logType)),
        h("label", { class: "field" }, "Note", h("input", { id: "note", type: "text", maxlength: 200, placeholder: "optional", value: logNote, oninput: e => { logNote = e.target.value; } })),
        h("label", { class: "field" }, "Rest timer", h("select", { onchange: e => { prefs.restSeconds = +e.target.value; save(); } },
          [0, 30, 60, 90, 120, 180].map(v => h("option", { value: v, selected: v === prefs.restSeconds }, v ? restText(v) : "Off")))),
        from && caption(`Pre-filled from your last ${ex.name}: ${from.reps} reps, ${weightText(from)}, ${shortDate(refToMs(from.createdAt))}.`),
        h("div", { class: "row" },
          last && h("button", { class: "btn", type: "button", style: "flex:1", onclick: () => add(last.reps, last.weightKg, last.note, last.type ?? "normal") },
            "↺ Repeat " + describeRecord(ex, { reps: last.reps, weightKg: last.weightKg }) + (typeBadge(last) ? ` (${typeBadge(last).toLowerCase()})` : "")),
          h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
            const reps = Math.round(+$("reps").value), weightKg = weightTyped(+$("weight").value, logWeight);
            if (!(reps >= 0 && reps <= 1000) || !(weightKg >= 0 && weightKg <= 1000)) { toast(`Reps must be 0–1000 and weight 0–${Math.round(toUnit(1000))} ${unit()}.`); return; }
            logReps = reps; logWeight = weightKg;
            const type = $("set-type").value;
            logType = "normal";   // back to normal, so a warm-up can't quietly turn the next set into one
            add(reps, weightKg, $("note").value.trim(), type);
          } }, "+ Add set")),
        bestNotice && h("p", { class: "best-notice", role: "status" }, bestNotice),
        restBar(),
      ]),
    card(h("h3", null, "Today's session"), session ? sessionDetails(session) : caption("No sets logged today yet.")),
    tapCard(() => openSheet("Past sessions", pastSessions), "Past sessions", header("Past sessions", { glyph: "🗓", chevron: true })),
  ];
}
// Keep typed values when the page redraws.
document.addEventListener("change", e => { if (e.target.id === "reps") logReps = +e.target.value; if (e.target.id === "weight") logWeight = weightTyped(+e.target.value, logWeight); if (e.target.id === "set-type") logType = e.target.value; });
const typeSelect = (id, value) => h("select", { id }, E.SET_TYPES.map(t => h("option", { value: t, selected: t === value }, SET_TYPE_NAME[t])));

/** Duration, effort and the sets of one session (SessionDetails in LogView.swift). */
function sessionDetails(session) {
  const id = session.id;
  return [
    h("div", { class: "grid2" },
      h("label", { class: "field" }, "Duration (min)", h("input", { type: "number", inputmode: "decimal", min: 0, max: 600, value: session.durationMinutes ?? "",
        onchange: e => { const v = e.target.value === "" ? null : +e.target.value; if (v != null && !(v >= 0 && v <= 600)) { toast("Duration must be 0–600 minutes."); return; } session.durationMinutes = v; changed(); } })),
      h("label", { class: "field" }, "Effort (1–10)", h("select", { onchange: e => { session.effort = e.target.value === "" ? null : +e.target.value; changed(); } },
        h("option", { value: "" }, "Not set"), Array.from({ length: 10 }, (_, i) => h("option", { value: String(i + 1), selected: session.effort === i + 1 }, String(i + 1)))))),
    !countsTowardLoad(session) ? caption("Only warm-ups so far, and they don't count toward strength load.")
      : sessionLoad(session) == null ? caption("Enter duration and effort so this session counts toward strength load.")
                                 : caption(`Strength load ${num(sessionLoad(session), 0)} (minutes × effort).`),
    h("div", { class: "list" }, [...session.sets].sort((a, b) => a.createdAt - b.createdAt).map(set =>
      h("button", { class: "item", type: "button", onclick: () => openSheet(exById(set.exerciseID)?.name ?? "Set", () => setEditor(id, set.id)),
                    "aria-label": `${exById(set.exerciseID)?.name ?? "Unknown"}, ${set.reps} reps, ${typeBadge(set) ? `${typeBadge(set)}, ` : ""}${weightText(set)}${set.note ? `, ${set.note}` : ""}. Edit` },
        h("span", { class: "grow" }, h("span", null, `${exById(set.exerciseID)?.name ?? "Unknown"} · ${set.reps} reps`),
          h("small", null, [typeBadge(set), weightText(set), set.note].filter(Boolean).join(" · "))), h("span", { class: "chev", "aria-hidden": "true" }, "›")))),
  ];
}
function deleteSet(session, set) {
  const at = session.sets.indexOf(set);
  session.sets = session.sets.filter(x => x !== set);
  changed();
  undoable(`Deleted ${exById(set.exerciseID)?.name ?? "set"}, ${set.reps} reps.`, () => {
    if (db.sessions.includes(session) && !session.sets.some(x => x.id === set.id)) session.sets.splice(at, 0, set);
  });
}

function setEditor(sessionId, setId) {
  const session = db.sessions.find(s => s.id === sessionId), set = session?.sets.find(x => x.id === setId);
  if (!set) return caption("This set was deleted.");
  const bw = exById(set.exerciseID)?.kind === "bodyweight";
  return [
    card(h("label", { class: "field" }, "Reps", stepper("edit-reps", set.reps, 1, 0, 1000, "reps")),
      h("label", { class: "field" }, `${bw ? "Added weight" : "Weight"} (${unit()})`, stepper("edit-weight", weightShown(set.weightKg), unitStep(), 0, Math.round(toUnit(1000)), "weight")),
      h("label", { class: "field" }, "Set type", typeSelect("edit-type", set.type ?? "normal")),
      h("label", { class: "field" }, "Note", h("input", { id: "edit-note", type: "text", maxlength: 200, value: set.note }))),
    h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const reps = Math.round(+$("edit-reps").value), w = weightTyped(+$("edit-weight").value, set.weightKg);
      if (!(reps >= 0 && reps <= 1000) || !(w >= 0 && w <= 1000)) { toast("Reps and weight must be between 0 and 1000."); return; }
      Object.assign(set, { reps, weightKg: w, type: $("edit-type").value, note: $("edit-note").value.trim() });
      changed(); popSheet();
    } }, "Save"),
    h("button", { class: "btn destructive wide", type: "button", onclick: () => { popSheet(); deleteSet(session, set); } }, "Delete set"),
  ];
}

function pastSessions() {
  const list = [...db.sessions].sort((a, b) => b.date - a.date);
  if (!list.length) return caption("No sessions yet.");
  return card(h("div", { class: "list" }, list.map(s => h("button", { class: "item", type: "button", onclick: () => openSheet("Session", () => sessionEditor(s.id)) },
    h("span", { class: "grow" }, h("span", null, longDate(refToMs(s.date))),
      h("small", null, `${plural(s.sets.length, "set")} · ${s.durationMinutes != null ? `${Math.round(s.durationMinutes)} min` : "no duration"} · effort ${s.effort ?? "not set"}`)),
    h("span", { class: "chev", "aria-hidden": "true" }, "›")))));
}

/** Reorder or skip exercises for today only; the saved routine stays as it is (RoutinePlanSheet in RoutineSession.swift). */
function planSheet() {
  const p = currentPlan();
  if (!p) return caption("This routine has ended.");
  const list = E.planRemaining(p), redraw = next => { updatePlan(next); replaceSheet(planSheet); };
  const sets = id => (todaySession()?.sets ?? []).filter(x => x.exerciseID === id).length;
  return [
    h("h3", null, "Today's order"),
    h("div", { class: "list" }, list.map((id, i) => { const name = exById(id)?.name ?? "Exercise"; return h("div", { class: "item", style: "cursor:default" },
      h("span", { class: "grow" }, h("span", null, name), sets(id) > 0 && h("small", null, sets(id) === 1 ? "1 set today" : `${sets(id)} sets today`)),
      h("button", { class: "btn round", type: "button", "aria-label": `Move ${name} up`, disabled: i === 0, onclick: () => redraw(E.planMove(p, id, -1)) }, "↑"),
      h("button", { class: "btn round", type: "button", "aria-label": `Move ${name} down`, disabled: i === list.length - 1, onclick: () => redraw(E.planMove(p, id, 1)) }, "↓"),
      h("button", { class: "btn", type: "button", "aria-label": `Skip ${name} today`, onclick: () => { if (selected === id) { selected = null; logReps = logWeight = null; } redraw(E.planSkip(p, id)); } }, "Skip")); })),
    caption("Changes apply to today only. Edit the routine in Settings → Routines to change it for good."),
    p.skipped.length > 0 && [h("h3", null, "Skipped today"), h("div", { class: "list" }, p.skipped.map(id =>
      h("button", { class: "item", type: "button", onclick: () => redraw(E.planRestore(p, id)) }, h("span", { class: "grow" }, `↺ Add back ${exById(id)?.name ?? "exercise"}`))))],
    h("button", { class: "btn destructive wide", type: "button", onclick: () => { popSheet(); endRoutine(); } }, "End routine"),
    caption("Sets you've logged stay in today's session."),
  ];
}

/** Saved lists of exercises (RoutinesView.swift). */
export function routinesSheet() {
  return [
    caption('A routine is a list of exercises you do together, like "Push day". Pick it on the Log screen to see just those exercises, in order.'),
    h("div", { class: "list" }, db.routines.map(r => h("button", { class: "item", type: "button", onclick: () => openSheet(r.name, () => routineEditor(r.id)) },
      h("span", { class: "grow" }, h("b", null, r.name), h("small", null, r.exerciseIDs.map(id => exById(id)?.name ?? "Deleted exercise").join(", "))),
      h("span", { class: "chev", "aria-hidden": "true" }, "›")))),
    h("button", { class: "btn primary", type: "button", onclick: () => openSheet("New routine", () => routineEditor(null)) }, "+ New routine"),
  ];
}
let routineDraft = null;
function routineEditor(id) {
  const r = routineById(id);
  if (!routineDraft || routineDraft.for !== id) routineDraft = { for: id, name: r?.name ?? "", ids: [...(r?.exerciseIDs ?? [])] };
  const d = routineDraft, redraw = () => replaceSheet(() => routineEditor(id));
  const move = (i, by) => { const [x] = d.ids.splice(i, 1); d.ids.splice(i + by, 0, x); redraw(); };
  return [
    h("label", { class: "field" }, "Name", h("input", { type: "text", maxlength: 60, value: d.name, placeholder: "e.g. Push day", oninput: e => { d.name = e.target.value; } })),
    h("h3", null, "In this routine"),
    d.ids.length ? h("div", { class: "list" }, d.ids.map((x, i) => h("div", { class: "item", style: "cursor:default" },
      h("span", { class: "grow" }, exById(x)?.name ?? "Deleted exercise"),
      h("button", { class: "btn round", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
      h("button", { class: "btn round", type: "button", "aria-label": "Move down", disabled: i === d.ids.length - 1, onclick: () => move(i, 1) }, "↓"),
      h("button", { class: "btn round", type: "button", "aria-label": "Remove", onclick: () => { d.ids.splice(i, 1); redraw(); } }, "×"))))
      : caption("Tap exercises below to add them."),
    h("h3", null, "Add exercises"),
    h("div", { class: "list" }, db.exercises.filter(e => !e.isArchived && !d.ids.includes(e.id)).map(e =>
      h("button", { class: "item", type: "button", "aria-label": `Add ${e.name}`, onclick: () => { d.ids.push(e.id); redraw(); } }, h("span", { class: "grow" }, "⊕ " + e.name)))),
    h("div", { class: "row" },
      r && h("button", { class: "btn", type: "button", style: "flex:1", onclick: () => {
        const i = db.routines.indexOf(r); db.routines.splice(i, 1);
        if (prefs.activeRoutine === r.id) { prefs.activeRoutine = null; prefs.routinePlan = null; }
        routineDraft = null; popSheet(); changed();
        undoable(`Deleted ${r.name}.`, () => db.routines.splice(i, 0, r));
      } }, "Delete"),
      h("button", { class: "btn primary", type: "button", style: "flex:1", onclick: () => {
        const name = d.name.trim();
        if (!name || !d.ids.length) { toast("Give the routine a name and at least one exercise."); return; }
        if (r) Object.assign(r, { name, exerciseIDs: [...d.ids] });
        else db.routines.push({ id: uuid(), name, exerciseIDs: [...d.ids], createdAt: nowRef() });
        routineDraft = null; popSheet(); changed();
      } }, "Save")),
  ];
}

export function sessionEditor(id) {
  const session = db.sessions.find(s => s.id === id);
  if (!session) return caption("This session was deleted.");
  const d = new Date(refToMs(session.date)), pad = n => String(n).padStart(2, "0");
  const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return [
    card(h("label", { class: "field" }, "Date", h("input", { type: "datetime-local", value: local, onchange: e => {
      const ms = new Date(e.target.value).getTime();
      if (!isFinite(ms)) return;
      // The sets move with the session: Progress goes by each set's own time.
      const by = msToRef(ms) - session.date;
      session.date += by;
      for (const x of session.sets) x.createdAt += by;
      changed();
    } })), sessionDetails(session)),
    h("button", { class: "btn destructive wide", type: "button", onclick: () => {
      if (!confirm(`Delete this session and its ${plural(session.sets.length, "set")}? This can't be undone.`)) return;
      db.sessions = db.sessions.filter(s => s.id !== id);
      changed(); popSheet();
    } }, "Delete session"),
  ];
}
