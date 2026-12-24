// Run with: TZ=UTC node --test web-tests/*.test.js
// The web app must not talk to any other host. Every docs/*.js file and docs/index.html is read as text
// and checked for network APIs, outside addresses and the Content-Security-Policy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const docs = new URL("../docs/", import.meta.url);
const files = [...readdirSync(docs).filter(f => f.endsWith(".js")).sort(), "index.html"];
const source = Object.fromEntries(files.map(f => [f, readFileSync(new URL(f, docs), "utf8")]));

/** Blanks out // and /* *\/ comments and HTML comments, keeping newlines so line numbers stay right. */
function withoutComments(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, " "))
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, before) => before + " ".repeat(m.length - before.length));
}
const linesOf = text => text.split("\n");
const where = (file, text, index) => `${file}:${text.slice(0, index).split("\n").length}`;
const findAll = (text, re) => [...text.matchAll(re)].map(m => ({ text: m[0], index: m.index, groups: m }));

// Addresses that are allowed to appear in code once comments are gone:
//  - the SVG XML namespace: an identifier passed to createElementNS, never fetched
//  - links to the project's own GitHub page, shown to the user as anchor hrefs / text (not requests)
const ALLOWED_URLS = [
  { url: "http://www.w3.org/2000/svg", why: "SVG XML namespace name" },
  { url: "https://github.com/m3gabraintin-c/strain-ios#readme", why: "the project's GitHub link" },
  { url: "https://github.com/m3gabraintin-c/strain-ios", why: "the project's GitHub link" },
];

test("no XMLHttpRequest, WebSocket, EventSource or sendBeacon anywhere", () => {
  const bad = [];
  for (const f of files) {
    const code = withoutComments(source[f]);
    for (const m of findAll(code, /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/g)) bad.push(`${where(f, code, m.index)}: ${m.text}`);
  }
  assert.deepEqual(bad, [], `network APIs found:\n${bad.join("\n")}`);
});

test("no dynamic import() of a URL", () => {
  const bad = [];
  for (const f of files) {
    const code = withoutComments(source[f]);
    for (const m of findAll(code, /\bimport\s*\(\s*([^)]*)\)/g)) {
      const arg = m.groups[1].trim();
      if (/^(?:["'`]\s*(?:https?:)?\/\/|["'`][a-z][a-z0-9+.-]*:)/i.test(arg)) bad.push(`${where(f, code, m.index)}: import(${arg})`);
    }
    // Static imports and script tags of other hosts are caught by the address test below.
  }
  assert.deepEqual(bad, [], `imports of URLs found:\n${bad.join("\n")}`);
});

test("no http:// or https:// address other than the SVG namespace and the GitHub link", () => {
  const bad = [];
  for (const f of files) {
    const code = withoutComments(source[f]);
    for (const m of findAll(code, /https?:\/\/[^\s"'`)<>\\)]+/g)) {
      if (ALLOWED_URLS.some(a => m.text === a.url || m.text === a.url + "/")) continue;
      bad.push(`${where(f, code, m.index)}: ${m.text}`);
    }
  }
  assert.deepEqual(bad, [], `addresses found:\n${bad.join("\n")}`);
});

test("every fetch() call uses a relative path or the app's own same-origin URL", () => {
  // Each place the app fetches, and why it stays on this site:
  //  food.js: the packaged food database, a relative path
  //  app.js:  checks the release files it watches, names from RELEASE_FILES (relative paths)
  //  sw.js:   re-fetches requests it has already checked are same-origin (see the origin guard below)
  const ALLOWED = {
    "food.js": { arg: '"foods.json"', why: "packaged foods.json, relative path" },
    "app.js": { arg: "f", why: "each name in RELEASE_FILES, relative paths" },
    "sw.js": { arg: "e.request.url", why: "same-origin request, filtered by the origin guard" },
  };
  const bad = [];
  for (const f of files) {
    const code = withoutComments(source[f]);
    for (const m of findAll(code, /\bfetch\s*\(/g)) {
      const rest = code.slice(m.index + m.text.length).match(/^\s*([^,)]*)/);
      const arg = rest ? rest[1].trim() : "";
      const allowed = ALLOWED[f];
      if (!allowed) bad.push(`${where(f, code, m.index)}: fetch(${arg}) in a file with no approved fetch`);
      else if (arg !== allowed.arg) bad.push(`${where(f, code, m.index)}: fetch(${arg}) — expected fetch(${allowed.arg}) (${allowed.why})`);
    }
  }
  assert.deepEqual(bad, [], `unexpected fetch calls:\n${bad.join("\n")}`);
  // The one non-literal fetch is only safe while sw.js keeps its origin guard.
  const sw = withoutComments(source["sw.js"]);
  assert.match(sw, /new URL\(e\.request\.url\)\.origin !== location\.origin\) return;/, "sw.js must keep the same-origin guard before fetching");
  // And RELEASE_FILES only holds plain relative file names.
  const list = withoutComments(source["app.js"]).match(/const RELEASE_FILES = (\[[^\]]*\])/);
  assert.ok(list, "RELEASE_FILES not found in app.js");
  for (const name of JSON.parse(list[1])) assert.match(name, /^[a-z0-9.-]+$/i, `RELEASE_FILES entry ${name} should be a plain file name`);
});

test("index.html has a Content-Security-Policy that blocks other hosts", () => {
  const html = source["index.html"];
  const meta = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(meta, "index.html needs a Content-Security-Policy meta tag");
  const policy = meta[1];
  const directives = {};
  for (const part of policy.split(";").map(s => s.trim()).filter(Boolean)) {
    const [name, ...sources] = part.split(/\s+/);
    directives[name.toLowerCase()] = sources;
  }
  assert.deepEqual(directives["default-src"], ["'none'"], "default-src must be 'none' so anything not listed is blocked");
  assert.deepEqual(directives["connect-src"], ["'self'"], "connect-src must allow only this site");
  for (const [name, sources] of Object.entries(directives)) {
    for (const s of sources) {
      assert.ok(["'none'", "'self'", "blob:"].includes(s), `${name} allows ${s}, which could reach another host`);
    }
  }
  // default-src doesn't cover these two, so leaving them out would allow any host.
  for (const name of ["form-action", "base-uri"]) assert.ok(directives[name], `${name} must be listed`);
  // script-src has to be listed explicitly (default-src 'none' also covers it, but listing it is clearer).
  assert.ok(directives["script-src"], "script-src should be listed");
});
