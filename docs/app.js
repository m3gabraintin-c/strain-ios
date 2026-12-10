"use strict";
// Strain web. Data lives in localStorage in the iPhone app's own backup format, so an export
// can be restored in the app unchanged (Strain/Log/Backup.swift).

const REF = 978307200;                       // Swift's reference date (2001-01-01) in Unix seconds
const nowRef = () => Date.now() / 1000 - REF;
const toDate = r => new Date((r + REF) * 1000);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16))).toUpperCase();
const DATA = "strain.web.data", META = "strain.web.meta";
const WEEK = 7 * 864e5, NAG_AFTER = 5;
const $ = id => document.getElementById(id);

// ---------- storage ----------

function fresh() {
  const t = nowRef();
  const ex = (name, kind, perArm = false) => ({ id: uuid(), name, kind, perArm, isArchived: false, createdAt: t });
  return { format: "strain-backup", version: 1, exportedAt: t, sleepTargetHours: 8.5,
           exercises: [ex("Push-ups", "bodyweight"), ex("Pull-ups", "bodyweight"), ex("Bicep curls", "weighted", true)],
           sessions: [] };
}
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
let db = read(DATA, null);
if (!db || db.format !== "strain-backup") db = fresh();
let meta = read(META, {});                  // { dismissedAt, unexported, lastExport }

function save() {
  try {
    localStorage.setItem(DATA, JSON.stringify(db));
    localStorage.setItem(META, JSON.stringify(meta));
  } catch {
    status("Couldn't save in this browser (storage full or blocked). Export a backup now.");
  }
}
navigator.storage?.persist?.();             // best effort: asks the browser not to evict our data

// ---------- model helpers ----------

const exById = id => db.exercises.find(e => e.id === id);
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const todaySession = () => db.sessions.find(s => sameDay(toDate(s.date), new Date()));
const allSets = () => db.sessions.flatMap(s => s.sets);
const lastSetOf = id => allSets().filter(s => s.exerciseID === id).sort((a, b) => b.createdAt - a.createdAt)[0];
const kg = n => (Math.round(n * 100) / 100).toString();
function weightText(set) {
  const ex = exById(set.exerciseID);
  if (ex?.kind === "bodyweight") return set.weightKg > 0 ? `bodyweight +${kg(set.weightKg)} kg` : "bodyweight";
  return `${kg(set.weightKg)} kg` + (ex?.perArm ? " per arm" : "");
}
const describe = set => `${exById(set.exerciseID)?.name ?? "?"}: ${set.reps} reps, ${weightText(set)}`;
const load = s => (s.durationMinutes != null && s.effort != null) ? s.durationMinutes * s.effort : null;

// ---------- import (same validation and merge rules as the app) ----------

function validate(b) {
  if (!b || b.format !== "strain-backup" || b.version !== 1) throw new Error("This isn't a Strain backup, or it's from a newer version.");
  const isNum = v => typeof v === "number" && isFinite(v);
  const isStr = v => typeof v === "string";
  if (!Array.isArray(b.exercises) || !Array.isArray(b.sessions)) throw new Error("The backup file is damaged.");
  for (const e of b.exercises)
    if (!isStr(e.id) || !isStr(e.name) || !["weighted", "bodyweight"].includes(e.kind) || !isNum(e.createdAt)) throw new Error("The backup file is damaged.");
  const ids = new Set(b.exercises.map(e => e.id.toUpperCase()));
  for (const s of b.sessions) {
    if (!isStr(s.id) || !isNum(s.date) || !Array.isArray(s.sets)) throw new Error("The backup file is damaged.");
    for (const x of s.sets)
      if (!isStr(x.id) || !ids.has(String(x.exerciseID).toUpperCase()) || !isNum(x.reps) || x.reps < 0 || !isNum(x.weightKg) || !isNum(x.createdAt))
        throw new Error("The backup file is damaged: a set refers to a missing exercise.");
  }
}

/** Merges b into db by id; an unknown exercise joins one with the same name and type. Returns entries added. */
function merge(b) {
  validate(b);
  const up = s => s.toUpperCase();
  const key = e => e.kind + "|" + e.name.trim().toLowerCase();
  let added = 0;
  const remap = {};
  for (const e of b.exercises) {
    let target = exById(up(e.id));
    if (!target) {
      const same = db.exercises.find(x => key(x) === key(e));
      if (same) { remap[up(e.id)] = same.id; continue; }
      target = { id: up(e.id) }; db.exercises.push(target); added++;
    }
    Object.assign(target, { name: e.name, kind: e.kind, perArm: !!e.perArm, isArchived: !!e.isArchived, createdAt: e.createdAt });
    remap[up(e.id)] = target.id;
  }
  for (const s of b.sessions) {
    let session = db.sessions.find(x => x.id === up(s.id));
    if (!session) { session = { id: up(s.id), sets: [] }; db.sessions.push(session); added++; }
    Object.assign(session, { date: s.date, durationMinutes: s.durationMinutes ?? null, effort: s.effort ?? null });
    for (const d of s.sets) {
      // A set moves with its session, as in the app.
      for (const other of db.sessions) other.sets = other.sets.filter(x => x.id !== up(d.id) || other === session);
      let set = session.sets.find(x => x.id === up(d.id));
      if (!set) { set = { id: up(d.id) }; session.sets.push(set); added++; }
      Object.assign(set, { exerciseID: remap[up(d.exerciseID)], reps: d.reps, weightKg: d.weightKg, note: d.note ?? "", createdAt: d.createdAt });
    }
  }
  if (typeof b.sleepTargetHours === "number") db.sleepTargetHours = b.sleepTargetHours;
  return added;
}

// ---------- export ----------

function exportBackup() {
  db.exportedAt = nowRef();
  const out = { ...db, sessions: [...db.sessions].sort((a, b) => a.date - b.date) };
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(blob), download: `strain-backup-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  meta.unexported = 0; meta.lastExport = Date.now(); meta.dismissedAt = Date.now();
  save(); render();
  status("Backup exported. Keep the file somewhere safe, or restore it in the iPhone app.");
}

// ---------- warning banner ----------

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);  // iPadOS reports as a Mac
$("cta").textContent = isIOS ? "Get the free iPhone app" : "iPhone app (install from a Mac)";
$("open-app").hidden = !isIOS;               // strain:// only works where the app could be installed

function shouldWarn() {
  if (!meta.dismissedAt) return true;                       // first visit
  if ((meta.unexported || 0) >= NAG_AFTER) return true;     // real data at risk
  return Date.now() - meta.dismissedAt > WEEK;              // gentle weekly reminder
}
function renderWarning() {
  $("warn").hidden = !shouldWarn();
  const n = meta.unexported || 0;
  $("warn-count").textContent = n ? `${n} new ${n === 1 ? "entry isn't" : "entries aren't"} in a backup yet.` : "";
}
$("warn-later").onclick = () => { meta.dismissedAt = Date.now(); meta.unexported = Math.min(meta.unexported || 0, NAG_AFTER - 1); save(); renderWarning(); };
$("warn-export").onclick = exportBackup;
$("export").onclick = exportBackup;

// ---------- logging ----------

let selected = null;

function prefill() {
  const ex = exById(selected), last = lastSetOf(selected);
  $("weight-label").textContent = ex?.kind === "bodyweight" ? "Added weight (kg)" : ex?.perArm ? "Weight per arm (kg)" : "Weight (kg)";
  $("reps").value = last ? last.reps : 10;
  $("weight").value = last ? last.weightKg : 0;
  $("prefill").textContent = last ? `Pre-filled from your last ${ex.name}: ${last.reps} reps, ${weightText(last)}.` : "";
}

$("set-form").onsubmit = ev => {
  ev.preventDefault();
  if (!selected) return;
  let session = todaySession();
  if (!session) { session = { id: uuid(), date: nowRef(), durationMinutes: null, effort: null, sets: [] }; db.sessions.push(session); }
  session.sets.push({ id: uuid(), exerciseID: selected, reps: Math.round(+$("reps").value), weightKg: +$("weight").value,
                      note: $("note").value.trim(), createdAt: nowRef() });
  $("note").value = "";
  meta.unexported = (meta.unexported || 0) + 1;
  save(); render();
  status("Set added.");
};

function setSessionField(field, value) {
  const session = todaySession();
  if (!session) return;
  session[field] = value === "" ? null : +value;
  meta.unexported = (meta.unexported || 0) + 1;
  save(); renderToday(); renderWarning();
}
$("duration").onchange = e => setSessionField("durationMinutes", e.target.value);
$("effort").onchange = e => setSessionField("effort", e.target.value);
for (let i = 1; i <= 10; i++) $("effort").add(new Option(String(i), String(i)));

function deleteSet(session, id) {
  const set = session.sets.find(x => x.id === id);
  if (!set || !confirm(`Delete this set?\n${describe(set)}\nThis can't be undone.`)) return;
  session.sets = session.sets.filter(x => x.id !== id);
  if (!session.sets.length && session.durationMinutes == null && session.effort == null)
    db.sessions = db.sessions.filter(s => s !== session);
  save(); render();
}

$("ex-kind").onchange = e => { $("ex-perarm").disabled = e.target.value === "bodyweight"; if ($("ex-perarm").disabled) $("ex-perarm").checked = false; };
$("ex-form").onsubmit = ev => {
  ev.preventDefault();
  const name = $("ex-name").value.trim();
  if (!name) return;
  const e = { id: uuid(), name, kind: $("ex-kind").value, perArm: $("ex-perarm").checked, isArchived: false, createdAt: nowRef() };
  db.exercises.push(e);
  selected = e.id;
  $("ex-form").reset();
  meta.unexported = (meta.unexported || 0) + 1;
  save(); render();
  status(`${name} added.`);
};

$("import").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const before = JSON.stringify(db);
    try { var added = merge(JSON.parse(await file.text())); }
    catch (err) { db = JSON.parse(before); throw err; }    // never keep a half-merged log
    save(); render();
    status(`Import complete. ${added} new entries added; matching entries updated.`);
  } catch (err) {
    status(`Import failed: ${err instanceof SyntaxError ? "this file isn't valid JSON." : err.message}`);
  }
};

// ---------- rendering (text only, never innerHTML, so imported names can't inject markup) ----------

function el(tag, text, attrs = {}) {
  const n = Object.assign(document.createElement(tag), attrs);
  if (text != null) n.textContent = text;
  return n;
}
function status(msg) { $("status").textContent = msg; }

function renderChips() {
  const active = db.exercises.filter(e => !e.isArchived);
  if (!exById(selected) || exById(selected).isArchived) selected = active[0]?.id ?? null;
  $("chips").replaceChildren(...active.map(e => {
    const b = el("button", e.name, { type: "button", className: "chip" });
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(e.id === selected));
    b.onclick = () => { selected = e.id; renderChips(); prefill(); };
    return b;
  }));
}

function setRow(session, set) {
  const li = el("li");
  const text = `${exById(set.exerciseID)?.name ?? "?"} · ${set.reps} reps · ${weightText(set)}` + (set.note ? ` · ${set.note}` : "");
  const del = el("button", "Delete", { type: "button", className: "del" });
  del.setAttribute("aria-label", `Delete set: ${text}`);
  del.onclick = () => deleteSet(session, set.id);
  li.append(el("span", text), del);
  return li;
}

function renderToday() {
  const s = todaySession();
  $("today-sets").replaceChildren(...(s ? [...s.sets].sort((a, b) => a.createdAt - b.createdAt).map(x => setRow(s, x)) : [el("li", "No sets logged today yet.")]));
  $("duration").disabled = $("effort").disabled = !s;
  $("duration").value = s?.durationMinutes ?? "";
  $("effort").value = s?.effort ?? "";
  const l = s && load(s);
  $("load").textContent = !s ? "Duration and effort open once you log a set." :
    l != null ? `Strength load: ${kg(l)} (${kg(s.durationMinutes)} min × effort ${s.effort}).` :
    "Enter duration and effort so this session counts toward strength load in the app.";
}

function renderPast() {
  const past = db.sessions.filter(s => s !== todaySession()).sort((a, b) => b.date - a.date).slice(0, 30);
  $("past").replaceChildren(...(past.length ? past.map(s => {
    const d = el("details");
    const when = toDate(s.date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    d.append(el("summary", `${when} · ${s.sets.length} sets` + (load(s) != null ? ` · load ${kg(load(s))}` : "")));
    const ul = el("ul", null, { className: "sets" });
    ul.append(...[...s.sets].sort((a, b) => a.createdAt - b.createdAt).map(x => setRow(s, x)));
    d.append(ul);
    return d;
  }) : [el("p", "No earlier sessions yet.", { className: "hint" })]));
}

function render() {
  renderChips(); prefill(); renderToday(); renderPast(); renderWarning();
  $("last-export").textContent = meta.lastExport
    ? `Last export: ${new Date(meta.lastExport).toLocaleString()}.` : "Not exported yet.";
}

// Another tab may change the data; reload it so tabs don't overwrite each other.
addEventListener("storage", e => { if (e.key === DATA || e.key === META) { db = read(DATA, db); meta = read(META, meta); render(); } });

render();
