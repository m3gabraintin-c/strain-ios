# Tasks reserved for freecode

**Claude: don't work on anything in this file.** These tasks are set aside for another AI (freecode). Don't pick them up in nightly runs, tracker prompts or any other work, and don't edit this file unless Tian asks. When freecode's work comes back, Claude adds it here as pull requests on Tian's word.

The full list for all three projects is `TASKS.md` in `m3gabraintin-c/main`. freecode hands work back on its own branch in that repo, one folder per task ID (for example `work/HX-01/...`), mirroring this repo's paths.

**Ground rules for every task**

- Write everything yourself. Don't copy text from textbooks, past exams or websites, and never claim a question is an official VCAA or exam-board question.
- Australian English (except GCSE Biology, which uses UK English). Plain words.
- Work from the latest default branch of the target repo. Clone it read-only: `git clone https://github.com/m3gabraintin-c/<repo>`. If a repo is private and you can't clone it, say so and stop that task.
- Keep each change to the files the task names. Don't reformat other files.
- Run the commands listed for the task and include their last lines of output in your hand-back note.
- If something in a task doesn't match what you find in the repo, stop and describe what you found rather than guessing.

---

## Strain (repo `m3gabraintin-c/strain-ios`)

A SwiftUI iPhone app with a web version in `docs/` (`docs/engine.js` mirrors the Swift `StrainCore`). These tasks are tests for the web version only. They need Node, not a Mac, and **must not change anything in `docs/`**. If a test finds a real bug, leave the test out, and describe the bug in your hand-back note.

**Commands:**

```
TZ=UTC node --test web-tests/*.test.js
```

**Conventions** (read `CLAUDE.md` in the repo; it wins over this file): ES modules (`web-tests/package.json` sets `"type": "module"`), `node:test` and `node:assert/strict`, no third-party packages, made-up fixture data only. A missing value means "no data" and must never be treated as zero. Look at `web-tests/health.test.js` and `web-tests/engine.test.js` for the style.

### ST-01: Tests for the formatting and unit helpers in `docs/ui.js`

- **File:** `web-tests/ui-format.test.js` (new).
- **What:** cover `num`, `formatted`, `toUnit`, `fromUnit`, `unitStep`, `kgText`, `changeText`, `plural`, `durationText`, `weightText`, `dayText`, `longDate`, `shortDate`, `timeText`, `heightText`, `portionText`, `energyNum`, `energyText`, `numberOrNull`, `refToMs` and `msToRef`. Include edge cases: zero, negatives where allowed, missing values, kg ↔ lb round trips, singular and plural.
- If importing `docs/ui.js` needs browser globals, set up the smallest stand-ins at the top of the test file. Don't edit `docs/`.
- **Done when:** the command passes, with at least one test per function.

### ST-02: Tests for the data helpers in `docs/ui.js`

- **File:** `web-tests/ui-data.test.js` (new).
- **What:** with a small made-up data set (a few sessions, sets, food entries and health days), cover `setsOf`, `lastSetOf`, `records`, `sessionLoad`, `entriesOn`, `sumOf`, `targetOf`, `healthWorkoutsOn` and `exerciseKcalOn`. Check days that have no data return "no data", not 0.
- **Done when:** the command passes.

### ST-03: Check the food database file

- **File:** `web-tests/foods-data.test.js` (new).
- **What:** load `docs/foods.json` and check that `source` is present and that every row in `foods` has the same shape as the first rows (id, name, unit, then numbers, then a list), ids are unique, names aren't empty and no number is negative or missing.
- **Done when:** the command passes. If any row fails, list those rows in your note instead of editing the data.

### ST-04: A test that the web app makes no outside network calls

- **File:** `web-tests/no-network.test.js` (new).
- **What:** read every `docs/*.js` file and `docs/index.html` as text and fail if they contain `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `import(` of a URL, or an `http://` or `https://` address outside comments and the licence line in `foods.json`. `fetch(` is allowed only with a relative path (the app fetches `foods.json` and its own files). Also check that `docs/index.html` has a Content-Security-Policy that blocks other hosts.
- **Done when:** the command passes on the current code, and temporarily adding `fetch("https://example.com")` to a copy of a file makes the test fail (describe how you checked this).
