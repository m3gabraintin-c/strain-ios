# Tasks reserved for freecode (round 2)

**Claude: don't work on anything in this file.** These tasks are set aside for another AI (freecode). Don't pick them up in nightly runs, tracker prompts or any other work, and don't edit this file unless Tian asks. When freecode's work comes back, Claude reviews it and adds it to the projects as pull requests on Tian's word.

Round 1 (HX-01 to HX-12, PL-01 to PL-03, ST-01 to ST-04) is finished: its work was reviewed on 18 Dec 2026 and added to the projects. Don't redo any of it. Round 2 task IDs carry on from where round 1 stopped.

The full list for all three projects is `TASKS.md` in `m3gabraintin-c/main`.

**Handing work back.** Put each task's files in `m3gabraintin-c/main` under `work/<task ID>/`, mirroring the target repo's paths (for example `work/HX-13/content/glossary/methods.json`). A branch of `main` or a zip uploaded to `main` both work. Add `work/<task ID>/NOTE.md` with: what you did, the commands you ran with their last lines of output, and anything you skipped or weren't sure of, with the reason.

**Ground rules for every task**

- Write everything yourself. Don't copy text from textbooks, past exams or websites, and never claim a question is an official VCAA or exam-board question.
- Australian English (except GCSE Biology, which uses UK English). Plain words.
- Work from the latest default branch of the target repo. Clone it read-only: `git clone https://github.com/m3gabraintin-c/<repo>`. If a repo is private and you can't clone it, say so and stop that task.
- Keep each change to the files the task names. Don't reformat other files.
- Run the commands listed for the task and put their last lines of output in your NOTE.md.
- If something in a task doesn't match what you find in the repo, stop that task and describe what you found rather than guessing.
- Partial work is fine. Hand back what you finished and list what's left; don't pad to hit a number.

---

## Strain (repo `m3gabraintin-c/strain-ios`)

A SwiftUI iPhone app with a web version in `docs/` (`docs/engine.js` mirrors the Swift `StrainCore`). These tasks are tests and a user guide for the web version. They need Node, not a Mac, and **must not change anything in `docs/`**. If a test finds a real bug, leave that assertion out and describe the bug in NOTE.md.

**Commands:**

```
TZ=UTC node --test web-tests/*.test.js
TZ=UTC node --test web-tests/browser/*.test.js     # ST-09 and ST-10 only; needs Playwright with Chromium
```

**Conventions:** ES modules (`web-tests/package.json` sets `"type": "module"`), `node:test` and `node:assert/strict`, no third-party packages except Playwright for the browser tests, made-up fixture data only. A missing value means "no data" and must never be treated as zero. Copy the style of `web-tests/engine.test.js`, `web-tests/ui-data.test.js` (which shows the smallest browser stand-ins needed to import `docs/ui.js` in Node) and `web-tests/browser/smoke.test.js`.

**Don't touch** (the project's own prompt list covers these): the golden parity tests in `web-tests/golden`, Apple Health export import tests, accessibility or axe checks, and anything in the Swift app.

### ST-05: Tests for the date helpers in `docs/engine.js`

- **File:** `web-tests/engine-dates.test.js` (new).
- **What:** cover `dayKey`, `keyToDate`, `shiftKey`, `daysBetween`, `lastDays`, `weekStart` and `fromNoon`. Include month and year ends, leap years (29 February 2028), shifting by zero and by negative days, round trips between `dayKey` and `keyToDate`, and `weekStart` for every day of one week.
- **Done when:** the first command passes, with at least three cases per function.

### ST-06: Tests for the maths helpers in `docs/engine.js`

- **File:** `web-tests/engine-helpers.test.js` (new).
- **What:** cover `clamp`, `mean`, `standardDeviation`, `fmt`, `loadRatio`, `loadResult`, `isBetter`, `direction`, `loadState`, `band`, `asleepHours` and `hasStages`. Include empty lists, a single value, missing values (which must stay "no data", not 0), and each boundary where `band`, `direction` and `loadState` change their answer. Work out the expected boundaries by reading the code and say in a comment where each comes from.
- **Done when:** the first command passes, with at least three cases per function.

### ST-07: Tests for the rest of the helpers in `docs/ui.js`

- **File:** `web-tests/ui-more.test.js` (new).
- **What:** the helpers exported from `docs/ui.js` that `web-tests/ui-format.test.js` and `web-tests/ui-data.test.js` don't cover yet: `cap`, `describeRecord`, `firstWeekday`, `kj`, `energyUnitName`, `exById`, `sessionDay`, `todaySession`, `sleepTarget`, `isSick`, `healthDays`, `strengthInput`, `allDays`, `checkInFor`, `hasAny` and `workouts`. Use a small made-up data set loaded with `setData`, and include an empty data set.
- **Done when:** the first command passes, with at least one test per function.

### ST-08: Check the offline file lists agree

- **File:** `web-tests/offline-files.test.js` (new).
- **What:** read `docs/sw.js` and `docs/app.js` as text. Check that every name in the service worker's `FILES` list exists in `docs/`, that every `docs/*.js` file and every file `docs/index.html` links to is in `FILES`, that every name in `app.js`'s `RELEASE_FILES` is in `FILES`, and that `CACHE` looks like `strain-v<number>`. Also follow each `import` in `docs/*.js` and fail on an import of a file that doesn't exist.
- **Done when:** the first command passes on the current code, and removing a name from a copy of the `FILES` list makes it fail (describe how you checked).

### ST-09: Browser test that every sheet opens cleanly

- **File:** `web-tests/browser/sheets.test.js` (new).
- **What:** using the same server and `open` helper pattern as `smoke.test.js`, open each sheet the app can show (find them with `grep -o 'openSheet("[^"]*"' docs/*.js`: Welcome to Strain, Check-in, Add food, Quick add, New food, Edit, Weight, Weight and height, Daily targets, Food settings, Log exercise, Exercise, Scan a barcode, Routines, New routine, Session, Past sessions, Exercises, Add exercises, New exercise, Edit exercise, Import from Apple Health, Add Strain to your phone, How this works, Recovery, Training load, Strength session and Workout), once with no data and once with a month of made-up data. A sheet that needs a camera or a file (Scan a barcode, import) only has to open and close. Fail on any script error, console error or failed request, and check that each sheet closes with its close button and with Escape.
- **Note:** if you can't run Playwright with Chromium, write the test anyway, say so in NOTE.md, and Claude will run it in CI. Don't edit `.github/workflows/`; Claude adds the new file to CI on review.
- **Done when:** the second command passes (or you've said why it couldn't run).

### ST-10: Browser test that a backup restores exactly

- **File:** `web-tests/browser/backup.test.js` (new).
- **What:** load a month of made-up data, save a backup through the Settings screen's own button (catch the download), open a fresh browser context with no data, restore that file through the import screen, and check the stored data matches the original exactly. Then restore the same file a second time and check nothing is duplicated.
- **Done when:** the second command passes (or you've said why it couldn't run).

### ST-11: A user guide for the web version

- **File:** `HELP.md` at the top of the repo (not in `docs/`).
- **What:** a plain guide to every tab and sheet of the web version, written from what the code in `docs/*.js` actually does: what each number on Today means and how it's worked out (in words, from `docs/engine.js`), how to log sets and use routines, food logging and targets, importing from Apple Health and the CSV Shortcut, backups and restoring, installing it on a phone and using it offline. Australian English. Use the app's own labels exactly as they appear on screen.
- **Rules:** describe only what the code does today. Don't promise features, don't give medical or training advice beyond what the app itself says, and don't include screenshots.
- **Done when:** every tab and every sheet in ST-09's list has a section, and NOTE.md lists each claim you weren't sure of.
