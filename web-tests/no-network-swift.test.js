// Run with: TZ=UTC node --test web-tests/*.test.js
// The README promises the iPhone app has no network code. Every text file in the app, the widget and the
// Swift packages is read, comments included, and checked for network APIs, web addresses and outside packages.
// no-network.test.js does the same for the web version and its security policy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const FOLDERS = ["Strain", "StrainWidget", "Packages"];
const TEXT = /\.(swift|json|xcstrings|strings|plist|entitlements|xcprivacy|h|m|mm|c|cpp)$/;

/** Every text file under a folder, as paths from the repo root. Skips build output (.build, .swiftpm). */
function filesIn(folder) {
  return readdirSync(new URL(`${folder}/`, root), { withFileTypes: true }).flatMap(e => {
    const path = `${folder}/${e.name}`;
    if (e.isDirectory()) return e.name.startsWith(".") ? [] : filesIn(path);
    return TEXT.test(e.name) ? [path] : [];
  });
}

// Web addresses the app may contain. Each one must also be in README.md.
const ALLOWED_URLS = [
  "https://m3gabraintin-c.github.io/strain-ios/", // Settings > Share Strain hands this to the share sheet
];

// Apple frameworks that exist to reach a network or show web pages.
const MODULES = ["Network", "NetworkExtension", "CFNetwork", "FoundationNetworking", "WebKit", "SafariServices",
  "CloudKit", "MultipeerConnectivity"];
const RULES = [
  { what: "network framework", re: new RegExp(`\\bimport\\s+(?:(?:struct|class|enum|protocol|func|var|let|typealias)\\s+)?(?:${MODULES.join("|")})\\b`, "g") },
  { what: "network API", re: /\b(?:NS)?URL(?:Session|Request|Connection|Download)\w*|\bNW(?:Connection|Listener|Browser|PathMonitor|Endpoint|Parameters)\b|\bWK[A-Z]\w+|\bSFSafariView\w*|\bAsyncImage\b|\bCF(?:Socket|HTTP|ReadStreamCreateForHTTP|StreamCreatePairWith)\w*|\bgetaddrinfo\b/g },
  // Any http(s) address, and a bare "https" as used to build one from parts with URLComponents.
  { what: "web address", re: /https?:\\?\/\\?\/[^\s"'`)<>\\]*|"https?:?"/gi, allow: ALLOWED_URLS },
];

/** Everything in one file's text that breaks the promise, as "file:line: what (text)". */
function problems(path, text) {
  return RULES.flatMap(({ what, re, allow = [] }) => [...text.matchAll(re)]
    .filter(m => !allow.includes(m[0]))
    .map(m => `${path}:${text.slice(0, m.index).split("\n").length}: ${what} (${m[0]})`));
}

test("no network code or undocumented web address in the app, widget or packages", () => {
  for (const folder of FOLDERS) {
    const files = filesIn(folder);
    assert.ok(files.some(f => f.endsWith(".swift")), `no Swift files found in ${folder}/, so nothing was checked`);
    const bad = files.flatMap(f => problems(f, read(f)));
    assert.deepEqual(bad, [], `the README promises no network code:\n${bad.join("\n")}`);
  }
});

test("every allowed web address is documented in the README", () => {
  const readme = read("README.md");
  for (const url of ALLOWED_URLS) assert.ok(readme.includes(url), `${url} is allowed but isn't in README.md`);
});

test("no packages from outside this repo", () => {
  const manifests = FOLDERS.flatMap(filesIn).filter(f => f.endsWith("/Package.swift"));
  assert.ok(manifests.length > 0, "no Package.swift found");
  for (const f of manifests) assert.doesNotMatch(read(f), /\.package\s*\(\s*(?:name:[^,]*,\s*)?(?:url|id):/, `${f} uses an outside package`);
  assert.doesNotMatch(read("Strain.xcodeproj/project.pbxproj"), /XCRemoteSwiftPackageReference/, "the Xcode project uses an outside package");
});

test("the check catches each kind of network code", () => {
  const caught = [
    "let (data, _) = try await URLSession.shared.data(from: url)",
    "var r = URLRequest(url: url)",
    "import Network",
    "@preconcurrency import WebKit",
    "import class Network.NWPathMonitor",
    "import CloudKit",
    "let c = NWConnection(host: h, port: 443, using: .tls)",
    "WKWebView()",
    "AsyncImage(url: url)",
    'URL(string: "https://example.com/api")',
    'URL(string: "http://example.com")',
    'URL(string: "https://m3gabraintin-c.github.io/strain-ios/other")',
    'parts.scheme = "https"',
    String.raw`{"link": "https:\/\/example.com"}`,
  ];
  for (const line of caught) assert.notDeepEqual(problems("x.swift", line), [], `missed: ${line}`);
  const fine = [
    "import SwiftUI",
    "import NetworkingNotes",
    "let data = try Data(contentsOf: url)",
    "/// Works without a network connection.",
    `ShareLink(item: URL(string: "${ALLOWED_URLS[0]}")!)`,
  ];
  for (const line of fine) assert.deepEqual(problems("x.swift", line), [], `wrongly flagged: ${line}`);
});
