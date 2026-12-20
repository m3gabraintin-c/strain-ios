// CI check that web-tests/golden.json is what the current StrainCore produces.
// Usage: node web-tests/golden/compare.mjs <freshly generated golden.json> web-tests/golden.json
// Numbers may differ in their last digits (JSON formatting differs between Swift versions); anything else must match.
import { readFileSync } from "node:fs";

const [fresh, committed] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, "utf8")));
const diffs = [];
function walk(a, b, path) {
  if (diffs.length >= 20) return;
  if (typeof a === "number" && typeof b === "number") {
    if (Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a))) diffs.push(`${path}: ${b} in the file, ${a} from Swift`);
  } else if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) walk(a[k], b[k], `${path}.${k}`);
  } else if (a !== b) {
    diffs.push(`${path}: ${JSON.stringify(b)?.slice(0, 80)} in the file, ${JSON.stringify(a)?.slice(0, 80)} from Swift`);
  }
}
walk(fresh, committed, "golden");
if (diffs.length) {
  console.error("web-tests/golden.json is out of date. Regenerate it with:\n  swift run --package-path web-tests/golden Golden > web-tests/golden.json\n");
  console.error(diffs.join("\n"));
  // Print each section that differs in full, so a machine without Swift can copy it from the CI log. GitHub cuts log
  // lines at 64 KB, so long sections come in 32 KB lines: join the lines between the markers with nothing in between.
  for (const k of Object.keys(fresh).filter(k => JSON.stringify(fresh[k]) !== JSON.stringify(committed[k]))) {
    const text = JSON.stringify(fresh[k]), lines = [];
    for (let i = 0; i < text.length; i += 32768) lines.push(text.slice(i, i + 32768));
    console.log(`\n----- golden section ${k} -----\n${lines.join("\n")}\n----- end ${k} -----`);
  }
  process.exitCode = 1;   // not process.exit(), which can cut off the long output above when it goes to a pipe
} else {
  console.log("web-tests/golden.json matches StrainCore.");
}
