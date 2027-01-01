// Strain web: the iPhone app's six screens in a browser. The maths is engine.js (a tested port of
// StrainCore); the log is stored in the app's own backup format so a web export restores in the app.
import { $, drawSheet, h, openSheet, prefs, toast, today, VERSION } from "./ui.js";
import { renderToday, welcomeSheet } from "./today.js";
import { renderLog } from "./log.js";
import { renderWorkouts, showProgress } from "./workouts.js";
import { renderTrends } from "./trends.js";
import { renderFood } from "./food.js";
import { importingHealth, installed, isIOS, renderSettings } from "./settings.js";

// ============================================================ routing

const TABS = { today: ["Today", renderToday], log: ["Log", renderLog], food: ["Food", renderFood], workouts: ["Workouts", renderWorkouts], trends: ["Trends", renderTrends], settings: ["Settings", renderSettings] };
export let shownTab = null;
export function refresh() {
  if (location.hash === "#progress") { showProgress(); history.replaceState(null, "", "#workouts"); }   // old links and bookmarks
  const tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  const [title, render] = TABS[tab];
  $("title").textContent = title;
  document.title = tab === "today" ? "Strain" : `${title} · Strain`;
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  const keep = shownTab === tab ? scrollY : 0;
  $("view").replaceChildren(h("div", { class: "stack" }, render()));
  if (shownTab !== tab) { scrollTo(0, 0); if (shownTab) $("view").focus({ preventScroll: true }); } else scrollTo(0, keep);
  shownTab = tab;
  if ($("sheet").open) drawSheet();
}
addEventListener("hashchange", refresh);
$("open-app").hidden = !isIOS || installed();   // strain:// opens the native app if it's installed
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { lastDay = today(); refresh(); } }, 60e3);   // "today" and the sick toggle roll over at midnight
refresh();
if (!prefs.welcomed) openSheet("Welcome to Strain", welcomeSheet);

// ============================================================ updates for everyone
// Every copy of Strain, in a browser tab or on a home screen, checks for a new release when it comes to the
// front and every 30 minutes. If one is out, a small bar offers to reload; the page never reloads by itself.
// A release shows up in two ways: a newer service worker says its version, or a file on the site has changed.
// Your data is in this browser's storage, so a reload loses nothing that was saved.
const RELEASE_FILES = ["index.html", "app.js", "ui.js", "today.js", "log.js", "workouts.js", "trends.js", "food.js", "food-copy.js", "settings.js", "engine.js", "messages.js", "health.js", "style.css"];
let releaseStamp = null;
async function currentRelease() {
  const heads = await Promise.all(RELEASE_FILES.map(f => fetch(f, { method: "HEAD", cache: "no-store" })));
  if (heads.some(r => !r.ok)) return null;
  return heads.map(r => r.headers.get("etag") || r.headers.get("last-modified") || "").join("|");
}
let updateShown = false;
function showUpdate() {
  if (updateShown) return;
  updateShown = true;
  $("update").hidden = false;
  $("update").append(h("span", null, "Strain was updated."), h("button", { class: "btn", type: "button", onclick: () => {
    if (importingHealth()) toast("Your Health import is still running. Reload when it's done.", 4000);
    else location.reload();
  } }, "Reload"));
}

const workers = navigator.serviceWorker;   // missing unless the page is on https or localhost
workers?.addEventListener("message", e => { if (e.data?.version > VERSION) showUpdate(); });
workers?.startMessages();

async function checkWorker() {
  const registration = await workers?.getRegistration();
  registration?.active?.postMessage("version?");   // in case it changed while this page was asleep
  await registration?.update();
}
async function checkFiles() {
  const stamp = await currentRelease();
  if (!stamp) return;
  if (releaseStamp === null) releaseStamp = stamp;
  else if (stamp !== releaseStamp) showUpdate();
}
function checkForUpdate() {
  if (updateShown || !navigator.onLine) return;
  for (const check of [checkWorker, checkFiles]) check().catch(() => { /* offline or blocked: try again later */ });
}
// After the page has loaded: installing the worker downloads the whole app for offline use, foods.json included,
// and shouldn't compete with showing Today.
addEventListener("load", () => {
  workers?.register("sw.js").catch(() => {});
  checkForUpdate();
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
addEventListener("online", checkForUpdate);
setInterval(checkForUpdate, 30 * 60e3);
