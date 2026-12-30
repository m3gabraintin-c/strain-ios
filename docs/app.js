// Strain web: the iPhone app's six screens in a browser. The maths is engine.js (a tested port of
// StrainCore); the log is stored in the app's own backup format so a web export restores in the app.
import { $, drawSheet, h, openSheet, prefs, today } from "./ui.js";
import { renderToday, welcomeSheet } from "./today.js";
import { renderLog } from "./log.js";
import { renderWorkouts, showProgress } from "./workouts.js";
import { renderTrends } from "./trends.js";
import { renderFood } from "./food.js";
import { importingHealth, installed, isIOS, renderSettings } from "./settings.js";

// ============================================================ routing

const TABS = { today: ["Today", renderToday], log: ["Log", renderLog], food: ["Food", renderFood], workouts: ["Workouts", renderWorkouts], trends: ["Trends", renderTrends], settings: ["Settings", renderSettings] };
export let shownTab = null, updateReady = false;   // updateReady: see "updates for everyone"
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
  $("view").replaceChildren(h("div", { class: "stack" }, updateReady && updateBanner(), render()));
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

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

// ============================================================ updates for everyone
// Every copy of Strain, in a browser tab or on a home screen, checks for a new release when it comes to the
// front and every 30 minutes. If one is out it reloads at once, unless you're in the middle of a form or a Health import.
// Your data is in this browser's storage, so a reload loses nothing.
const RELEASE_FILES = ["index.html", "app.js", "ui.js", "today.js", "log.js", "workouts.js", "trends.js", "food.js", "food-copy.js", "settings.js", "engine.js", "messages.js", "health.js", "style.css"];
let releaseStamp = null;
async function currentRelease() {
  const heads = await Promise.all(RELEASE_FILES.map(f => fetch(f, { method: "HEAD", cache: "no-store" })));
  if (heads.some(r => !r.ok)) return null;
  return heads.map(r => r.headers.get("etag") || r.headers.get("last-modified") || "").join("|");
}
const busy = () => importingHealth() || $("sheet").open || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName);
function updateBanner() {
  return h("section", { class: "banner", role: "status" }, h("h2", null, "A new version of Strain is ready"),
    h("p", null, "Your data stays as it is."),
    h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Update now"));
}
async function checkForUpdate() {
  if (updateReady || !navigator.onLine) return;
  try {
    const stamp = await currentRelease();
    if (!stamp) return;
    if (releaseStamp === null) { releaseStamp = stamp; return; }
    if (stamp === releaseStamp) return;
    if (!busy()) { location.reload(); return; }
    updateReady = true; refresh();
  } catch { /* offline or blocked: try again later */ }
}
checkForUpdate();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
setInterval(checkForUpdate, 30 * 60e3);
