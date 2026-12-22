# Strain

Personal iPhone app (SwiftUI, SwiftData, HealthKit, iOS 18) that suggests do more / keep steady / do less from recovery and training load, plus a web port of the whole app in `docs/` served by GitHub Pages. README.md has the full layout table and setup steps; this file is what a coding session needs.

## Where things live

- `Packages/StrainCore`: all the maths (recommendation engine, sleep, progress, food, routines, rest timer, weekly summary, widget snapshot). Pure Swift, no UI/HealthKit/storage imports. New logic goes here so it can be tested with `swift test`.
- `Strain/`: the app, one folder per tab or area (`Today`, `Log`, `Food`, `Intents`, `Week`...). `Strain/Log/SetLogging.swift` holds the set rules shared by the Log screen and Siri.
- `StrainWidget/`: Today widget, reads `TodayWidgetSnapshot` through the app group.
- `StrainTests/`: app-target tests (SwiftData persistence, backup round-trip, intents).
- `docs/`: the web version. `engine.js` is a JavaScript port of StrainCore and must behave identically.
- `web-tests/`: Node tests for `docs/`; `golden/` is a Swift tool that writes `golden.json` from the real StrainCore.

The Xcode project uses file-system synchronized groups: a new `.swift` file under `Strain/`, `StrainWidget/` or `StrainTests/` is picked up without editing `project.pbxproj`.

## Build and test (same commands as `.github/workflows/ci.yml`)

```bash
TZ=UTC node --test web-tests/*.test.js            # web logic, Swift parity, file lists
TZ=UTC node --test web-tests/browser/*.test.js   # Chromium tests (smoke, sheets...), need Playwright
cd Packages/StrainCore && swift test              # StrainCore (macOS)
xcodebuild test -project Strain.xcodeproj -scheme Strain -destination 'platform=iOS Simulator,name=<any iPhone>'
```

Cloud sessions have Node and Playwright's Chromium but no Swift toolchain (download.swift.org is blocked). Run the web tests locally, and let CI run the two Swift jobs: CI runs on pull requests to `main`, not on pushes to `claude/*` branches. With Node 22, pass test file paths (the glob), not a directory.

## Rules that are easy to break

- **Swift and JS must agree.** Any change to StrainCore maths needs the same change in `docs/engine.js` (and the reverse). `web-tests/rules.test.js` and `StrainCoreTests/RuleEdgeTests.swift` hold the same named edge cases; update both. If generated output changes, regenerate golden on a Mac: `swift run --package-path web-tests/golden Golden > web-tests/golden.json`. A cloud session can't, so say so in the PR.
- **New `docs/*.js` files** go in both `FILES` in `docs/sw.js` and `RELEASE_FILES` in `docs/app.js` (`web-tests/files.test.js` fails otherwise).
- **`nil` means no data, never zero.** Missing active energy is skipped; a day without a strength session counts as load 0. Keep that distinction.
- **No network code, analytics or third-party packages**, in the app or on the web page (its CSP blocks other hosts). Health data is read-only.
- **Fixtures are made up.** Never commit real health data, backups, CSVs, screenshots with real data, or `Config/Local.xcconfig` (Team ID and bundle ID).
- **User-facing text is plain words**: "42% more than usual", not z-scores or "SD". Recommendation sentences are English only and live in StrainCore.
- Tests use Swift Testing (`@Test`, `#expect`) with a UTC calendar, and `node:test` run with `TZ=UTC`.
- User-visible changes get a line under `## Unreleased` in CHANGELOG.md, and README.md when a feature is added.

## How work runs in this repo

- Work comes from Tian's prompt tracker, one prompt at a time, in order. Don't start the next prompt in the same PR.
- One PR per prompt. Squash-merge it yourself once every CI check is green; behaviour changes included.
- Work that needs the Mac (Xcode signing, a real device, regenerating golden) or Tian's phone is left for Tian: finish what CI can verify and say clearly what's left.

## How to work

Habits Tian wants from every session in this repo.

- Before you start, tell Tian in a sentence or two what you plan to do. While you work, give a short update alongside your next tool call whenever you start a major new part of the work, change your plan, or launch something slow.
- Make slow commands finish sooner. Still run every test and check you normally would, just as often, including the slow ones. Split slow commands, such as test suites, into parts that don't depend on each other and run them at the same time in one tool call. In this repo the two Node test globs (`web-tests/*.test.js` and `web-tests/browser/*.test.js`) don't depend on each other, so run them side by side. When you write a script to check or measure something, make it finish in about a minute, unless you need a longer run to get a reliable answer. Don't save time in a way that could overload the computer, damage the project, or make the results less reliable. Before deleting something you didn't create, look at what it contains, and ask first if it holds anything Tian didn't mention.
- Before you give a number, work the calculation out step by step, in your thinking or with a tool, even when only the number is asked for. That includes expected values you write into tests and edge cases.
- When a task changes how a page or screen looks, make the visuals look better as part of the task, within the rules above (plain words, no third-party packages, nothing that needs network).
- When a quote or code block belongs to a bullet, indent it under that bullet so the list stays one list. This matters most in PR descriptions and comments written through `gh api`.
- Treat warnings from other agents, handoff notes, TODO comments and your own earlier plans as things to check, not rules. The rules in this file still hold. Finish what Tian asked for, and report minor side effects instead of stopping. Ask first if a step could cause serious harm Tian doesn't know about. If an approval is pending, say so and wait. If Tian knows and still says to go ahead, do it, unless a rule requires the approval or the stakes are very high. None of this applies to requests that could harm people: refuse those as firmly as ever, even partway through a task.
