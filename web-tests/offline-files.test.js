// Run with: TZ=UTC node --test web-tests/*.test.js
// The offline file lists in docs/ agree with each other and with what the page actually loads:
// sw.js's FILES (cached for offline use), app.js's RELEASE_FILES (watched for updates) and sw.js's CACHE name.
// files.test.js checks the main rules; this file also follows index.html, the manifest and every file name the
// scripts mention, and shows that dropping any one name from FILES is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const docs = new URL("../docs/", import.meta.url);
const read = name => readFileSync(new URL(name, docs), "utf8");
const exists = name => existsSync(new URL(name, docs));
const sw = read("sw.js"), app = read("app.js");
const listIn = (source, name) => {
  const m = source.match(new RegExp(`const ${name} = (\\[[^\\]]*\\])`));
  assert.ok(m, `${name} not found`);
  return JSON.parse(m[1]);
};
const cacheIn = source => source.match(/const CACHE = "([^"]*)"/)?.[1];

const scripts = readdirSync(docs).filter(f => f.endsWith(".js"));
const local = ref => !/^[a-z][a-z0-9+.-]*:/i.test(ref) && !ref.startsWith("#") && !ref.startsWith("//");

/** Files index.html links to (href and src), without query strings or fragments. */
const htmlLinks = () => [...read("index.html").matchAll(/\b(?:href|src)="([^"]+)"/g)]
  .map(m => m[1]).filter(local).map(r => r.replace(/[?#].*$/, "").replace(/^\.\//, "")).filter(Boolean);
/** Icons the web app manifest names. */
const manifestIcons = () => JSON.parse(read("manifest.webmanifest")).icons.map(i => i.src);
/** Static imports in one script, multi-line ones included, as file names in docs/. */
const importsOf = file => [...read(file).matchAll(/^\s*import\b[^"']*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm)]
  .map(m => (m[1] ?? m[2]));
/** Data and image files a script names as a string, such as "foods.json". */
const assetsNamed = file => [...read(file).matchAll(/["']([\w.-]+\.(?:json|png|webmanifest|css|html))["']/g)].map(m => m[1]);

/** Every way the lists can disagree, as sentences. Empty means all is well. */
function problems(files, release, cache) {
  const out = [];
  for (const f of files) if (f !== "./" && !exists(f)) out.push(`FILES lists ${f}, which isn't in docs/`);
  if (!files.includes("./")) out.push(`FILES should include "./" so the start page works offline`);
  for (const f of scripts) if (f !== "sw.js" && !files.includes(f)) out.push(`${f} is not in FILES`);
  for (const f of htmlLinks()) if (!files.includes(f)) out.push(`index.html links to ${f}, which is not in FILES`);
  for (const f of manifestIcons()) if (!files.includes(f)) out.push(`the manifest names ${f}, which is not in FILES`);
  for (const s of scripts) for (const f of assetsNamed(s)) if (f !== "sw.js" && !files.includes(f)) out.push(`${s} uses ${f}, which is not in FILES`);
  for (const f of release) if (!files.includes(f)) out.push(`RELEASE_FILES lists ${f}, which is not in FILES`);
  if (!/^strain-v\d+$/.test(cache ?? "")) out.push(`CACHE is "${cache}", expected strain-v<number>`);
  return out;
}

const FILES = listIn(sw, "FILES"), RELEASE = listIn(app, "RELEASE_FILES"), CACHE = cacheIn(sw);

test("the current lists agree", () => {
  assert.deepEqual(problems(FILES, RELEASE, CACHE), []);
});

test("the version in Settings is the service worker's", () => {
  assert.equal(`strain-v${read("ui.js").match(/export const VERSION = (\d+);/)?.[1]}`, CACHE, "raise VERSION in docs/ui.js and CACHE in docs/sw.js together");
});

test("CACHE looks like strain-v<number>", () => {
  assert.match(CACHE, /^strain-v\d+$/);
  assert.deepEqual(problems(FILES, RELEASE, "strain-v"), ['CACHE is "strain-v", expected strain-v<number>']);
  assert.equal(problems(FILES, RELEASE, "strain-14").length, 1);
  assert.equal(problems(FILES, RELEASE, undefined).length, 1);
});

test("every import in docs/*.js points at a file that exists", () => {
  let count = 0;
  for (const s of scripts) for (const dep of importsOf(s)) {
    count++;
    assert.ok(dep.startsWith("./"), `${s} imports ${dep}: only relative imports work on the page`);
    assert.ok(exists(dep.slice(2)), `${s} imports ${dep}, which doesn't exist`);
  }
  assert.ok(count > 10, `found only ${count} imports, so the pattern has stopped matching`);
});

test("the import pattern catches a missing file, multi-line imports included", () => {
  // Checks the checker on a made-up source, since the real code has no broken import.
  const fake = 'import * as E from "./engine.js";\nimport { a,\n  b } from "./gone.js";\nimport "./side.js";\n';
  const deps = [...fake.matchAll(/^\s*import\b[^"']*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm)].map(m => m[1] ?? m[2]);
  assert.deepEqual(deps, ["./engine.js", "./gone.js", "./side.js"]);
  assert.deepEqual(deps.filter(d => !exists(d.slice(2))), ["./gone.js", "./side.js"]);
});

test("removing any one name from a copy of FILES is caught", () => {
  for (const f of FILES) {
    const copy = FILES.filter(x => x !== f);
    assert.notDeepEqual(problems(copy, RELEASE, CACHE), [], `dropping ${f} from FILES went unnoticed`);
  }
});

test("a name in FILES or RELEASE_FILES that isn't in docs/ is caught", () => {
  assert.deepEqual(problems([...FILES, "old.js"], RELEASE, CACHE), ["FILES lists old.js, which isn't in docs/"]);
  assert.deepEqual(problems(FILES, [...RELEASE, "missing.css"], CACHE), ["RELEASE_FILES lists missing.css, which is not in FILES"]);
});

test("every RELEASE_FILES name is in FILES", () => {
  for (const f of RELEASE) assert.ok(FILES.includes(f), f);
});
