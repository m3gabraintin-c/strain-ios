# Graph Report - strain-ios  (2026-12-23)

## Corpus Check
- 116 files · ~163,854 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 2, .xcconfig 2, .plist 2)

## Summary
- 1988 nodes · 5667 edges · 96 communities (82 shown, 14 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 608 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `aace3201`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- WorkoutSummary
- WorkoutEntry
- food.js
- SleepNight
- $
- SetRecord
- engine.js
- health.js
- log.js
- sheets.test.js
- CheckIn
- workouts.js
- .body
- HealthSnapshot
- Macro
- String
- .body
- ref_node_assert
- shiftKey
- ci.yml
- Meal
- View
- RestTimer
- Exercise
- LogView
- Sendable
- FoodMath
- Caption
- settings.js
- RoutinePlan
- StrainCore
- h
- TrainingSession
- TodayView
- .body
- StrainCoreTests.swift
- .dismiss
- Card
- .container
- FoodScreen.swift
- Metric
- TodayWidgetView
- Foundation
- TodayWidgetSnapshot
- .summarize
- WeekSummary
- WeightUnit
- offline-files.test.js
- SleepTiming
- build-foods.py
- RuleEdgeTests.swift
- TodayProvider
- ui-more.test.js
- Equatable
- Food
- DayMetrics
- ExerciseEntity
- LogSetIntent
- FoodBackup
- WeeklySummaryNotifier
- Advice
- WeeklySummaryCard
- Problem
- Strain on the web: user guide
- IntentTests
- v1.1 (2026-12-12)
- .perform
- .n
- SettingsView
- AddFoodSheet
- formatted
- .assess
- ui-data.test.js
- ExportFile
- SleepConsistencyTests.swift
- .log
- WeekView
- foodProgress
- FoodTodayView
- Routine
- routine.test.js
- RoutinePlanTests.swift
- Settings
- Call
- t
- Strain (repo `m3gabraintin-c/strain-ios`)
- Strain
- Workouts
- Today
- foods-data.test.js
- PackageDescription
- install-on-phone.sh
- docs/package.json
- sw.js
- web-tests/package.json

## God Nodes (most connected - your core abstractions)
1. `$` - 122 edges
2. `h()` - 94 edges
3. `caption()` - 65 edges
4. `Exercise` - 54 edges
5. `card()` - 50 edges
6. `renderLog()` - 44 edges
7. `StrainCore` - 43 edges
8. `Caption` - 43 edges
9. `Card` - 42 edges
10. `LogView` - 38 edges

## Surprising Connections (you probably didn't know these)
- `Where things live` --references--> `TodayWidgetSnapshot`  [INFERRED]
  CLAUDE.md → Packages/StrainCore/Sources/StrainCore/TodayWidget.swift
- `Where things live` --references--> `Food`  [INFERRED]
  CLAUDE.md → Strain/Food/FoodBackup.swift
- `Project layout` --references--> `CheckIn`  [INFERRED]
  README.md → Strain/Log/CheckIn.swift
- `[x] ST-05: Tests for the date helpers in `docs/engine.js`` --references--> `keyToDate()`  [INFERRED]
  TASKS.md → docs/engine.js
- `[x] ST-05: Tests for the date helpers in `docs/engine.js`` --references--> `lastDays()`  [INFERRED]
  TASKS.md → docs/engine.js

## Import Cycles
- 2-file cycle: `docs/app.js -> docs/food.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/log.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/settings.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/today.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/trends.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/ui.js -> docs/app.js`
- 2-file cycle: `docs/app.js -> docs/workouts.js -> docs/app.js`
- 2-file cycle: `docs/settings.js -> docs/today.js -> docs/settings.js`
- 3-file cycle: `docs/app.js -> docs/settings.js -> docs/food.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/today.js -> docs/food.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/food.js -> docs/ui.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/log.js -> docs/ui.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/settings.js -> docs/log.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/settings.js -> docs/today.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/settings.js -> docs/ui.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/today.js -> docs/settings.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/today.js -> docs/ui.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/trends.js -> docs/today.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/trends.js -> docs/ui.js -> docs/app.js`
- 3-file cycle: `docs/app.js -> docs/workouts.js -> docs/log.js -> docs/app.js`

## Communities (96 total, 14 thin omitted)

### Community 0 - "WorkoutSummary"
Cohesion: 0.05
Nodes (18): HealthKit, Observation, HealthModel, .calendar, HKWorkoutActivityType, .displayName, WorkoutSummary, SampleData (+10 more)

### Community 1 - "WorkoutEntry"
Cohesion: 0.06
Nodes (34): EffortBand, easy, hard, .label, max, moderate, .shade, .shortLabel (+26 more)

### Community 2 - "food.js"
Cohesion: 0.13
Nodes (55): addResults(), addSheet(), amountSheet(), candidateFromEntry(), editEntry(), exerciseSheet(), foodDayKey(), foodEditor() (+47 more)

### Community 3 - "SleepNight"
Cohesion: 0.08
Nodes (29): SleepMath, SleepNight, .asleepHours, .hasStages, SleepQuality, Part, .word, SleepQualityRules (+21 more)

### Community 4 - "$"
Cohesion: 0.13
Nodes (46): keyToDate(), lastDays(), HISTORY_DAYS, clock(), hoursText(), loadChart(), loadDetail(), metricCard() (+38 more)

### Community 5 - "SetRecord"
Cohesion: 0.09
Nodes (18): ProgressMath, SetRecord, bodyweightRanksByRepsWeightedByKg(), personalBestsOnlyWhenBeatingEveryEarlierSet(), r(), weeklyVolumeSumsPerWeek(), oneRepMaxOnlyInReliableRange(), adviceKey() (+10 more)

### Community 6 - "engine.js"
Cohesion: 0.08
Nodes (42): ADVICE, BASELINE_DAYS, bmi(), checkProfile(), clamp(), dayNum(), daySummary(), describe() (+34 more)

### Community 7 - "health.js"
Cohesion: 0.07
Nodes (35): sleepNightsByWakeDay(), ASLEEP, attr(), AVERAGED, checkHealthCSV(), count(), CSV_COLS, CSV_HEADER (+27 more)

### Community 8 - "log.js"
Cohesion: 0.12
Nodes (41): busy(), checkForUpdate(), currentRelease(), lastDay, refresh(), RELEASE_FILES, shownTab, TABS (+33 more)

### Community 9 - "sheets.test.js"
Cohesion: 0.06
Nodes (21): { chromium }, docs, STARTER, TABS, TYPES, ALL, { chromium }, docs (+13 more)

### Community 10 - "CheckIn"
Cohesion: 0.08
Nodes (25): 1. Clone, 2. Create your local config, 3. Try it in the simulator (optional), 4. Set up signing with your free Apple Account, 5. Install on your iPhone, 6. The 7-day limit (free accounts), Licence, Never commit (+17 more)

### Community 11 - "workouts.js"
Cohesion: 0.16
Nodes (36): best(), dayKey(), weekStart(), describeRecord(), durationText(), formatted(), healthWorkoutsOn(), longDate() (+28 more)

### Community 12 - ".body"
Cohesion: 0.10
Nodes (16): .body, Baseline, ChartCallout, .body, LoadGauge, .body, SelectionMarks, .body (+8 more)

### Community 13 - "HealthSnapshot"
Cohesion: 0.11
Nodes (21): HealthSnapshot, dayText(), DetailSheet, LoadDetailView, .body, .calendar, loadPoints(), LoadRatioChart (+13 more)

### Community 14 - "Macro"
Cohesion: 0.11
Nodes (17): .body, BarcodeCamera, Coordinator, FoodEditorForm, .body, .u, QuickAddForm, ScanView (+9 more)

### Community 15 - "String"
Cohesion: 0.17
Nodes (15): BurnEntry, FoodChoice, .id, Portion, .unitLabel, FoodDatabase, FoodEntry, .per100 (+7 more)

### Community 16 - ".body"
Cohesion: 0.08
Nodes (20): CheckInCard, Ring, .body, RecoveryDetailView, .body, HowItWorksView, .body, ComponentRings (+12 more)

### Community 17 - "ref_node_assert"
Cohesion: 0.07
Nodes (14): docs, modules(), read(), releaseFiles, swFiles, ALLOWED_URLS, docs, files (+6 more)

### Community 18 - "shiftKey"
Cohesion: 0.12
Nodes (27): asleepHours(), assess(), baseline(), componentCount(), daysBetween(), direction(), easier(), fromNoon() (+19 more)

### Community 19 - "ci.yml"
Cohesion: 0.08
Nodes (31): runs-on, steps, timeout-minutes, TZ, jobs, app, straincore, web (+23 more)

### Community 20 - "Meal"
Cohesion: 0.07
Nodes (21): AmountForm, .amount, .body, .options, .perPortion, EntryCopy, .body, .meal (+13 more)

### Community 21 - "View"
Cohesion: 0.13
Nodes (18): ExerciseProgressView, .body, ProgressList, .body, WeekBars, CardHeader, CardPage, .body (+10 more)

### Community 22 - "RestTimer"
Cohesion: 0.16
Nodes (11): RestTimer, .isRunning, at(), clearIfEndedOnlyClearsFinishedRest(), clockAndDurationText(), extendAddsToEndOrCountsFromNowOnceExpired(), restartReplacesTheOldEnd(), startsStoppedAndCountsDown() (+3 more)

### Community 23 - "Exercise"
Cohesion: 0.11
Nodes (21): .nextExercise, .selected, .shown, Exercise, .kind, .lastSet, ExerciseKind, bodyweight (+13 more)

### Community 24 - "LogView"
Cohesion: 0.12
Nodes (7): LogView, .body, .calendar, .doneToday, .routineChoice, .todaySession, WeightField

### Community 25 - "Sendable"
Cohesion: 0.13
Nodes (20): Assessment, clamp(), ComponentScore, fmt(), LoadResult, .ratio, mean(), RecoveryKind (+12 more)

### Community 26 - "FoodMath"
Cohesion: 0.15
Nodes (11): FoodMath, DaySummary, .proteinShare, ProfileProblem, height, weight, budgetAndPortions(), daySummaryForToday() (+3 more)

### Community 27 - "Caption"
Cohesion: 0.11
Nodes (19): .body, Caption, .body, CardButtonStyle, .body, DeltaChip, .body, IconChip (+11 more)

### Community 28 - "settings.js"
Cohesion: 0.15
Nodes (25): MEAL_NAME, CATALOG, cleanDays(), csvNum(), dataWarning(), download(), exportBackup(), exportCSV() (+17 more)

### Community 29 - "RoutinePlan"
Cohesion: 0.14
Nodes (6): RoutinePlan, .encoded, .remaining, .plan, RoutinePlanSheet, .body

### Community 30 - "StrainCore"
Cohesion: 0.18
Nodes (8): Charts, AppNavigator, StrainCore, SwiftData, SwiftUI, UniformTypeIdentifiers, UserNotifications, VisionKit

### Community 31 - "h"
Cohesion: 0.29
Nodes (25): band(), exerciseCard(), foodSetup(), weightCard(), csvReport(), importSheet(), shortcutSteps(), checkInCard() (+17 more)

### Community 32 - "TrainingSession"
Cohesion: 0.18
Nodes (13): HistoryView, .body, SessionDetails, .body, SessionEditor, .body, SetEditor, .body (+5 more)

### Community 33 - "TodayView"
Cohesion: 0.12
Nodes (15): StrengthInput, TodayDetail, .id, load, metric, recovery, TodayFoodCard, .calendar (+7 more)

### Community 34 - ".body"
Cohesion: 0.19
Nodes (10): NightVitals, StatTile, hoursText(), SleepNightCard, .body, SleepPatternCard, .body, .calendar (+2 more)

### Community 35 - "StrainCoreTests.swift"
Cohesion: 0.16
Nodes (17): baseline(), day(), feelScoreRange(), fewerThanTwoComponentsTodayGivesNoScore(), highRecoveryDoesMore(), loadAbove1_3DropsOneLevel(), loadAbove1_5AlwaysDoesLess(), lowRecoveryDoesLess() (+9 more)

### Community 36 - ".dismiss"
Cohesion: 0.16
Nodes (13): EditEntrySheet, .body, FoodPrefs, .isKJ, .unitName, .body, BurnForm, .body (+5 more)

### Community 37 - "Card"
Cohesion: 0.13
Nodes (17): FoodHistoryView, .body, .calendar, FoodProgressView, .body, .calendar, .streak, .thisWeek (+9 more)

### Community 39 - "FoodScreen.swift"
Cohesion: 0.19
Nodes (13): .quantity, ExerciseCard, FoodSetupCard, .body, heightText(), LabeledField, .body, ProfileFields (+5 more)

### Community 40 - "Metric"
Cohesion: 0.10
Nodes (18): Metric, .about, .bars, .color, .digits, energy, heartRate, hrv (+10 more)

### Community 41 - "TodayWidgetView"
Cohesion: 0.12
Nodes (14): StrainWidgets, .body, TodayWidget, .body, TodayWidgetView, .body, .inline, .reason (+6 more)

### Community 42 - "Foundation"
Cohesion: 0.13
Nodes (8): AppIntents, Foundation, Strain, String, RoutineSessionTests, WeekSummaryAppTests, .cal, Testing

### Community 43 - "TodayWidgetSnapshot"
Cohesion: 0.19
Nodes (8): TodayWidgetSnapshot, TodayWidgetStore, .defaults, assessment(), widgetSnapshotExplainsMissingCall(), widgetSnapshotKeepsCallAndBiggestReason(), widgetStoreRoundTripsAndReportsChanges(), widgetStoreWithoutAppGroupDoesNothing()

### Community 44 - ".summarize"
Cohesion: 0.26
Nodes (15): averageSleepSkipsNightsWithoutSleep(), callsMatchTheEngineDayByDay(), countsSessionsAndSetsInsideTheWeekOnly(), date(), day(), daysAfterNowGetNoCall(), daysWithoutEnoughDataGetNoCall(), lineHandlesSingularsMissingSleepAndRest() (+7 more)

### Community 45 - "WeekSummary"
Cohesion: 0.20
Nodes (7): count(), LoggedSession, String, .capitalizedFirst, WeeklySummaryMath, WeekSummary, .line

### Community 46 - "WeightUnit"
Cohesion: 0.17
Nodes (12): .body, .body, .weightText, .message, WeightUnit, .current, .id, kg (+4 more)

### Community 47 - "offline-files.test.js"
Cohesion: 0.17
Nodes (15): app, assetsNamed(), CACHE, docs, exists(), FILES, htmlLinks(), importsOf() (+7 more)

### Community 48 - "SleepTiming"
Cohesion: 0.17
Nodes (6): SleepMath, SleepTiming, .sentence, .variation, .word, boundariesOfTheWords()

### Community 49 - "build-foods.py"
Cohesion: 0.19
Nodes (6): column(), num(), nutrients(), table(), col(), rows()

### Community 50 - "RuleEdgeTests.swift"
Cohesion: 0.20
Nodes (10): .advice, ago(), baselineDayNeedsTwoMeasuresAndCheckInDoesNotCount(), dayOne(), daysWithoutActiveEnergyAreSkippedNotCountedAsZero(), loadRatioOfExactly1_5DropsOneLevelAbove1_5IsAlwaysDoLess(), loadUsesTheDaysBeforeTodayNeverToday(), logs() (+2 more)

### Community 51 - "TodayProvider"
Cohesion: 0.21
Nodes (3): TodayEntry, TodayProvider, .calendar

### Community 52 - "ui-more.test.js"
Cohesion: 0.12
Nodes (8): db, emptyDb, emptyFood, emptyHealth, food, health, store, TODAY

### Community 53 - "Equatable"
Cohesion: 0.35
Nodes (6): Backup, CheckInDTO, ExerciseDTO, RoutineDTO, SessionDTO, SetDTO

### Community 54 - "Food"
Cohesion: 0.13
Nodes (15): Add food, Daily targets, Edit, Exercise, Food, Food settings, History, Log exercise (+7 more)

### Community 55 - "DayMetrics"
Cohesion: 0.30
Nodes (4): DayMetrics, .recoveryComponentCount, RecommendationEngine, recoveryOfExactly67IsDoMore()

### Community 56 - "ExerciseEntity"
Cohesion: 0.23
Nodes (3): ExerciseEntity, .displayRepresentation, ExerciseQuery

### Community 57 - "LogSetIntent"
Cohesion: 0.20
Nodes (6): LogSetIntent, .parameterSummary, StartSessionIntent, StrainShortcuts, .appShortcuts, TodayCallIntent

### Community 58 - "FoodBackup"
Cohesion: 0.25
Nodes (7): FoodBackup, Burn, Entry, Food, Profile, Targets, Weigh

### Community 60 - "Advice"
Cohesion: 0.15
Nodes (12): Advice, doLess, doMore, .easier, keepSteady, rest, Status, buildingBaseline (+4 more)

### Community 61 - "WeeklySummaryCard"
Cohesion: 0.19
Nodes (6): .body, durationText(), WeeklySummaryCard, .body, .cal, .streak

### Community 62 - "Problem"
Cohesion: 0.20
Nodes (6): SetRules, Problem, archived, .localizedStringResource, reps, weight

### Community 63 - "Strain on the web: user guide"
Cohesion: 0.17
Nodes (12): Backups and restoring, First visit, Log, New routine, Past sessions, Routines, Session, Sleep detail (+4 more)

### Community 65 - "v1.1 (2026-12-12)"
Cohesion: 0.18
Nodes (8): Added, Added, Changed, Changed, Changelog, Fixed, Unreleased, v1.1 (2026-12-12)

### Community 67 - ".n"
Cohesion: 0.25
Nodes (5): RestoreError, .errorDescription, invalid, unsupported, HealthCSV

### Community 69 - "AddFoodSheet"
Cohesion: 0.27
Nodes (8): AddFoodSheet, .results, Route, amount, create, quickAdd, scan, AddRequest

### Community 70 - "formatted"
Cohesion: 0.22
Nodes (5): Calendar, formatted(), Prefs, String, .capitalizedFirst

### Community 72 - "ui-data.test.js"
Cohesion: 0.18
Nodes (4): db, food, health, store

### Community 74 - "SleepConsistencyTests.swift"
Cohesion: 0.40
Nodes (6): bedtimesEitherSideOfMidnight(), calendar(), daylightSavingDaysUseTheClock(), missingNightsAreLeftOutNotZero(), night(), sameClockTimesEveryNightAreSteady()

### Community 76 - "WeekView"
Cohesion: 0.24
Nodes (3): WeekView, .body, .calendar

### Community 77 - "foodProgress"
Cohesion: 0.53
Nodes (9): foodProgress(), profileFields(), readProfile(), weightSheet(), fromUnit(), heightText(), kgText(), toUnit() (+1 more)

### Community 78 - "FoodTodayView"
Cohesion: 0.33
Nodes (4): FoodTodayView, .calendar, .dayBar, .today

### Community 79 - "Routine"
Cohesion: 0.31
Nodes (6): .routine, Routine, RoutineEditor, .body, RoutinesView, .body

### Community 80 - "routine.test.js"
Cohesion: 0.36
Nodes (7): planMove(), planNext(), planRemaining(), planRestore(), planSkip(), startPlan(), plan()

### Community 81 - "RoutinePlanTests.swift"
Cohesion: 0.46
Nodes (7): dragReorderMatchesListOnMove(), moveUpAndDownSkipsOverSkippedExercises(), nextIsFirstUndoneAfterCurrentWrappingRound(), plan(), skipAndRestore(), startKeepsRoutineOrderWithoutMissingOrRepeatedExercises(), survivesAPreferencesRoundTrip()

### Community 82 - "Settings"
Cohesion: 0.29
Nodes (7): Add exercises, Add Strain to your phone, Edit exercise, Exercises, Import from Apple Health, New exercise, Settings

### Community 83 - "Call"
Cohesion: 0.29
Nodes (7): Call, buildingBaseline, doLess, doMore, keepSteady, notEnoughData, rest

### Community 84 - "t"
Cohesion: 0.38
Nodes (3): overlappingSourcesAreMergedAndAssignedToWakeDay(), separateNightsAndNapsStaySeparate(), t()

### Community 85 - "Strain (repo `m3gabraintin-c/strain-ios`)"
Cohesion: 0.29
Nodes (6): Round 2 tasks, Strain (repo `m3gabraintin-c/strain-ios`), [x] ST-08: Check the offline file lists agree, [x] ST-09: Browser test that every sheet opens cleanly, [x] ST-10: Browser test that a backup restores exactly, [x] ST-11: A user guide for the web version

### Community 86 - "Strain"
Cohesion: 0.33
Nodes (5): Build and test (same commands as `.github/workflows/ci.yml`), How work runs in this repo, Rules that are easy to break, Strain, Where things live

### Community 87 - "Workouts"
Cohesion: 0.33
Nodes (6): Calendar, History, Progress, Strength session, Workout, Workouts

### Community 88 - "Today"
Cohesion: 0.33
Nodes (6): Check-in, How the recommendation is worked out, How this works, Recovery, Today, Training load

### Community 89 - "foods-data.test.js"
Cohesion: 0.47
Nodes (4): data, isNumber(), isPortion(), isText()

## Knowledge Gaps
- **196 isolated node(s):** `weight`, `height`, `.proteinShare`, `.isRunning`, `.remaining` (+191 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 600 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `View` connect `View` to `WorkoutSummary`, `WorkoutEntry`, `SleepNight`, `CheckIn`, `.body`, `HealthSnapshot`, `Macro`, `String`, `.body`, `Meal`, `Exercise`, `LogView`, `Caption`, `RoutinePlan`, `TrainingSession`, `TodayView`, `.body`, `.dismiss`, `Card`, `FoodScreen.swift`, `TodayWidgetView`, `WeeklySummaryCard`, `SettingsView`, `AddFoodSheet`, `formatted`, `WeekView`, `FoodTodayView`, `Routine`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `Exercise` (e.g. with `.restore()` and `.body`) actually correct?**
  _`Exercise` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `weight`, `height`, `.proteinShare` to the rest of the system?**
  _196 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `WorkoutSummary` be split into smaller, more focused modules?**
  _Cohesion score 0.0546448087431694 - nodes in this community are weakly interconnected._
- **Why does `StrainCore` connect `StrainCore` to `WorkoutSummary`, `WorkoutEntry`, `SleepNight`, `SetRecord`, `HealthSnapshot`, `String`, `RestTimer`, `FoodMath`, `Caption`, `TrainingSession`, `.body`, `StrainCoreTests.swift`, `FoodScreen.swift`, `TodayWidgetView`, `Foundation`, `TodayWidgetSnapshot`, `.summarize`, `RuleEdgeTests.swift`, `formatted`, `.assess`, `SleepConsistencyTests.swift`, `RoutinePlanTests.swift`, `t`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Should `WorkoutEntry` be split into smaller, more focused modules?**
  _Cohesion score 0.05727644652250146 - nodes in this community are weakly interconnected._
- **Why does `CheckIn` connect `CheckIn` to `WorkoutSummary`, `.body`, `Caption`, `StrainCore`, `TrainingSession`, `TodayView`, `.container`, `.summarize`, `Equatable`, `WeekView`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._