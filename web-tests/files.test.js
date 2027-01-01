// Run with: node --test web-tests/
// The web version's file lists have to keep up with docs/: sw.js caches FILES for offline use, and app.js
// watches RELEASE_FILES for new releases. A file missing from either breaks offline use or silent updates.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const docs = new URL("../docs/", import.meta.url);
const read = name => readFileSync(new URL(name, docs), "utf8");
const listIn = (source, name) => {
  const m = source.match(new RegExp(`const ${name} = (\\[[^\\]]*\\])`));
  assert.ok(m, `${name} not found`);
  return JSON.parse(m[1]);
};
const swFiles = listIn(read("sw.js"), "FILES");
const releaseFiles = listIn(read("app.js"), "RELEASE_FILES");

/** Every module app.js loads, following imports. */
function modules(start = "app.js", seen = new Set()) {
  if (seen.has(start)) return seen;
  seen.add(start);
  for (const [, dep] of read(start).matchAll(/^\s*import\b[^"']*["']\.\/([^"']+)["']/gm)) modules(dep, seen);
  return seen;
}

test("every file sw.js caches exists", () => {
  for (const f of swFiles) if (f !== "./") assert.ok(existsSync(new URL(f, docs)), `sw.js lists ${f}, which isn't in docs/`);
});

test("sw.js caches every file the page uses", () => {
  const skip = new Set(["sw.js", "package.json"]);   // the worker itself, and Node's module marker
  const needed = readdirSync(docs).filter(f => /\.(html|js|css|json|webmanifest|png)$/.test(f) && !skip.has(f));
  const missing = needed.filter(f => !swFiles.includes(f));
  assert.deepEqual(missing, [], `add to FILES in docs/sw.js: ${missing.join(", ")}`);
});

test("every module is in sw.js and in app.js's RELEASE_FILES", () => {
  for (const m of modules()) {
    assert.ok(swFiles.includes(m), `${m} is imported but sw.js doesn't cache it`);
    assert.ok(releaseFiles.includes(m), `${m} is imported but RELEASE_FILES in app.js doesn't watch it, so changes to it won't reach open copies`);
  }
  for (const f of ["index.html", "style.css"]) assert.ok(releaseFiles.includes(f), `RELEASE_FILES should watch ${f}`);
});

test("index.html preloads exactly the modules app.js loads", () => {
  const preloaded = [...read("index.html").matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  assert.deepEqual(preloaded.sort(), [...modules()].sort(), "a module missing here loads late; one that isn't used is a wasted download");
});
