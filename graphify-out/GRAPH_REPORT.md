# Graph Report - strain-ios  (2026-12-25)

## Corpus Check
- 124 files · ~168,785 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 13 file(s) not represented in the graph (top: (none) 3, .xcconfig 2, .plist 2)

## Summary
- 2069 nodes · 5766 edges · 108 communities (91 shown, 17 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 608 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0baea889`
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
- caption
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
- DayMetrics
- FoodMath
- Caption
- settings.js
- RoutinePlan
- StrainCore
- Rules
- TrainingSession
- TodayView
- .body
- StrainCoreTests.swift
- .dismiss
- View
- Equatable
- FoodScreen.swift
- Metric
- TodayWidgetView
- Foundation
- TodayWidgetStore
- .summarize
- WeekSummary
- WeightUnit
- offline-files.test.js
- SleepTiming
- build-foods.py
- RuleEdgeTests.swift
- TodayProvider
- ui-more.test.js
- TrendsView
- Food
- .snapshot
- ExerciseEntity
- LogSetIntent
- WeighIn
- WeeklySummaryNotifier
- Advice
- WeeklySummaryCard
- Problem
- Strain on the web: user guide
- IntentTests
- v1.1 (2026-12-12)
- .perform
- .n
- sheets.test.js
- AddFoodSheet
- formatted
- .assess
- Rules
- Rules
- SleepConsistencyTests.swift
- .log
- Identifiable
- ui-format.test.js
- FoodTodayView
- TrainingDay
- routine.test.js
- RoutinePlanTests.swift
- Settings
- Call
- t
- Strain (repo `m3gabraintin-c/strain-ios`)
- Strain
- Workouts
- Today
- ref_node_fs
- PackageDescription
- install-on-phone.sh
- docs/package.json
- sw.js
- web-tests/package.json
- EffortBand
- RecoveryKind
- RootView
- TrainingCalendarTests.swift
- Offer
- TodayWidgetTests.swift
- TodayWidget
- ExerciseEntity.swift
- HealthModel.swift
- Polarity
- .claude/CLAUDE.md

## God Nodes (most connected - your core abstractions)
1. `$` - 122 edges
2. `h()` - 94 edges
3. `caption()` - 65 edges
4. `Exercise` - 54 edges
5. `card()` - 50 edges
6. `renderLog()` - 44 edges
7. `Caption` - 43 edges
8. `StrainCore` - 43 edges
9. `Card` - 42 edges
10. `LogView` - 38 edges

## Surprising Connections (you probably didn't know these)
- `Where things live` --references--> `TodayWidgetSnapshot`  [INFERRED]
  CLAUDE.md → Packages/StrainCore/Sources/StrainCore/TodayWidget.swift
- `Where things live` --references--> `Food`  [INFERRED]
  CLAUDE.md → Strain/Food/FoodBackup.swift
- `Project layout` --references--> `CheckIn`  [INFERRED]
  README.md → Strain/Log/CheckIn.swift
- `[x] ST-05: Tests for the date helpers in `docs/engine.js`` --references--> `weekStart()`  [INFERRED]
  TASKS.md → docs/engine.js
- `[x] ST-07: Tests for the rest of the helpers in `docs/ui.js`` --references--> `describeRecord()`  [INFERRED]
  TASKS.md → docs/ui.js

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
- 3-file cycle: `docs/app.js -> docs/workouts.js -> docs/settings.js -> docs/app.js`

## Communities (108 total, 17 thin omitted)

### Community 0 - "WorkoutSummary"
Cohesion: 0.11
Nodes (6): HealthModel, .calendar, HKWorkoutActivityType, .displayName, WorkoutSummary, .healthSleep

### Community 1 - "WorkoutEntry"
Cohesion: 0.16
Nodes (9): TrainingCalendarCard, .body, .cal, WorkoutEntry, .date, .effort, health, .id (+1 more)

### Community 2 - "food.js"
Cohesion: 0.15
Nodes (44): addResults(), addSheet(), candidateFromEntry(), editEntry(), exerciseCard(), foodDayKey(), foodHistory(), foodProgress() (+36 more)

### Community 3 - "SleepNight"
Cohesion: 0.08
Nodes (27): SleepMath, SleepNight, .asleepHours, .hasStages, SleepQuality, Part, .word, SleepQualityRules (+19 more)

### Community 4 - "$"
Cohesion: 0.10
Nodes (71): band(), openFoodToday(), csvNum(), download(), exportCSV(), exportSleepCSV(), exportWorkoutsCSV(), renderSettings() (+63 more)

### Community 5 - "SetRecord"
Cohesion: 0.09
Nodes (18): ProgressMath, SetRecord, bodyweightRanksByRepsWeightedByKg(), personalBestsOnlyWhenBeatingEveryEarlierSet(), r(), weeklyVolumeSumsPerWeek(), oneRepMaxOnlyInReliableRange(), adviceKey() (+10 more)

### Community 6 - "engine.js"
Cohesion: 0.07
Nodes (55): ADVICE, asleepHours(), assess(), baseline(), BASELINE_DAYS, bmi(), checkProfile(), clamp() (+47 more)

### Community 7 - "health.js"
Cohesion: 0.06
Nodes (39): sleepHoursByWakeDay(), sleepNightsByWakeDay(), ASLEEP, attr(), AVERAGED, checkHealthCSV(), count(), CSV_COLS (+31 more)

### Community 8 - "caption"
Cohesion: 0.16
Nodes (47): amountSheet(), exerciseSheet(), foodEditor(), quickAddSheet(), scanSheet(), startScanner(), targetsSheet(), currentPlan() (+39 more)

### Community 9 - "sheets.test.js"
Cohesion: 0.06
Nodes (21): args, exportXML(), inChromium(), inNode(), KINDS, megabytes, now, report() (+13 more)

### Community 10 - "CheckIn"
Cohesion: 0.08
Nodes (24): 1. Clone, 2. Create your local config, 3. Try it in the simulator (optional), 4. Set up signing with your free Apple Account, 5. Install on your iPhone, 6. The 7-day limit (free accounts), Licence, Never commit (+16 more)

### Community 11 - "workouts.js"
Cohesion: 0.17
Nodes (38): best(), dayKey(), keyToDate(), weekStart(), pastSessions(), sessionEditor(), card(), describeRecord() (+30 more)

### Community 12 - ".body"
Cohesion: 0.10
Nodes (13): .body, Baseline, DeltaChip, .body, LoadGauge, .body, SelectionMarks, .body (+5 more)

### Community 13 - "HealthSnapshot"
Cohesion: 0.15
Nodes (17): HealthSnapshot, dayText(), DetailSheet, LoadDetailView, .body, .calendar, loadPoints(), LoadRatioChart (+9 more)

### Community 14 - "Macro"
Cohesion: 0.16
Nodes (5): .body, BarcodeCamera, Coordinator, ScanView, .body

### Community 15 - "String"
Cohesion: 0.19
Nodes (10): BurnEntry, FoodChoice, .id, Portion, .unitLabel, FoodDatabase, .per100, Per100 (+2 more)

### Community 16 - ".body"
Cohesion: 0.11
Nodes (16): Assessment, Ring, .body, RecoveryDetailView, .body, ComponentRings, .body, MetricCard (+8 more)

### Community 17 - "ref_node_assert"
Cohesion: 0.07
Nodes (16): effortBand(), pad(), trainingMonth(), docs, modules(), read(), releaseFiles, swFiles (+8 more)

### Community 18 - "shiftKey"
Cohesion: 0.26
Nodes (11): daysBetween(), fromNoon(), lastDays(), loadResult(), parts(), shiftKey(), [x] ST-05: Tests for the date helpers in `docs/engine.js`, back() (+3 more)

### Community 19 - "ci.yml"
Cohesion: 0.08
Nodes (31): runs-on, steps, timeout-minutes, TZ, jobs, app, straincore, web (+23 more)

### Community 20 - "Meal"
Cohesion: 0.10
Nodes (18): AmountForm, .amount, .body, .options, .perPortion, .body, EntryCopy, QuickAddForm (+10 more)

### Community 21 - "View"
Cohesion: 0.20
Nodes (7): ExerciseProgressView, .body, ProgressList, .body, WeekBars, ChartTable, .body

### Community 22 - "RestTimer"
Cohesion: 0.17
Nodes (11): RestTimer, .isRunning, at(), clearIfEndedOnlyClearsFinishedRest(), clockAndDurationText(), extendAddsToEndOrCountsFromNowOnceExpired(), restartReplacesTheOldEnd(), startsStoppedAndCountsDown() (+3 more)

### Community 23 - "Exercise"
Cohesion: 0.10
Nodes (22): Exercise, .kind, .lastSet, ExerciseKind, bodyweight, .id, .label, weighted (+14 more)

### Community 24 - "LogView"
Cohesion: 0.10
Nodes (13): LogView, .body, .calendar, .doneToday, .nextExercise, .routine, .routineChoice, .selected (+5 more)

### Community 25 - "DayMetrics"
Cohesion: 0.16
Nodes (16): clamp(), ComponentScore, DayMetrics, .recoveryComponentCount, fmt(), LoadResult, .ratio, mean() (+8 more)

### Community 26 - "FoodMath"
Cohesion: 0.15
Nodes (11): FoodMath, DaySummary, .proteinShare, ProfileProblem, height, weight, budgetAndPortions(), daySummaryForToday() (+3 more)

### Community 27 - "Caption"
Cohesion: 0.12
Nodes (36): EditEntrySheet, .body, FoodProgressView, .body, .calendar, .streak, .thisWeek, FoodEntry (+28 more)

### Community 28 - "settings.js"
Cohesion: 0.09
Nodes (37): busy(), checkForUpdate(), currentRelease(), lastDay, refresh(), RELEASE_FILES, shownTab, TABS (+29 more)

### Community 29 - "RoutinePlan"
Cohesion: 0.14
Nodes (6): RoutinePlan, .encoded, .remaining, .plan, RoutinePlanSheet, .body

### Community 30 - "StrainCore"
Cohesion: 0.15
Nodes (8): Charts, StrainCore, SwiftData, SwiftUI, UniformTypeIdentifiers, UserNotifications, VisionKit, WidgetKit

### Community 31 - "Rules"
Cohesion: 0.12
Nodes (15): 1. Answer first, 2. Kill ceremony, 3. Short word, 4. Articles optional, meaning never, 5. One idea per sentence, 6. Payload verbatim, 7. Tool runs: bounded status, 8. User's language (+7 more)

### Community 32 - "TrainingSession"
Cohesion: 0.19
Nodes (13): HistoryView, .body, SessionDetails, .body, SessionEditor, .body, SetEditor, SetRow (+5 more)

### Community 33 - "TodayView"
Cohesion: 0.12
Nodes (15): CheckInCard, HowItWorksView, .body, LoadCard, .source, StrengthInput, TodayFoodCard, .calendar (+7 more)

### Community 34 - ".body"
Cohesion: 0.20
Nodes (10): NightVitals, hoursText(), SleepNightCard, .body, SleepPatternCard, .body, .calendar, StageBar (+2 more)

### Community 35 - "StrainCoreTests.swift"
Cohesion: 0.18
Nodes (15): baseline(), day(), fewerThanTwoComponentsTodayGivesNoScore(), highRecoveryDoesMore(), loadAbove1_3DropsOneLevel(), loadAbove1_5AlwaysDoesLess(), lowRecoveryDoesLess(), missingHRVReweightsOthers() (+7 more)

### Community 36 - ".dismiss"
Cohesion: 0.11
Nodes (21): FoodEditorForm, .body, .u, FoodPrefs, .isKJ, .unitName, Macro, carbsG (+13 more)

### Community 37 - "View"
Cohesion: 0.10
Nodes (20): FoodHistoryView, .calendar, FoodScreen, .body, FoodSetupCard, FoodSettingsView, CardPage, .body (+12 more)

### Community 38 - "Equatable"
Cohesion: 0.06
Nodes (20): FoodBackup, Burn, Entry, Food, Profile, Targets, Weigh, Backup (+12 more)

### Community 39 - "FoodScreen.swift"
Cohesion: 0.21
Nodes (10): .quantity, heightText(), LabeledField, .body, ProfileFields, .body, .unit, ProfileForm (+2 more)

### Community 40 - "Metric"
Cohesion: 0.10
Nodes (18): Metric, .about, .bars, .color, .digits, energy, heartRate, hrv (+10 more)

### Community 41 - "TodayWidgetView"
Cohesion: 0.20
Nodes (9): TodayWidgetView, .body, .inline, .reason, .rectangular, .small, .symbol, .tint (+1 more)

### Community 42 - "Foundation"
Cohesion: 0.19
Nodes (6): Foundation, Strain, RoutineSessionTests, WeekSummaryAppTests, .cal, Testing

### Community 43 - "TodayWidgetStore"
Cohesion: 0.36
Nodes (4): TodayWidgetStore, .defaults, widgetStoreRoundTripsAndReportsChanges(), widgetStoreWithoutAppGroupDoesNothing()

### Community 44 - ".summarize"
Cohesion: 0.20
Nodes (15): averageSleepSkipsNightsWithoutSleep(), callsMatchTheEngineDayByDay(), countsSessionsAndSetsInsideTheWeekOnly(), date(), day(), daysAfterNowGetNoCall(), daysWithoutEnoughDataGetNoCall(), lineHandlesSingularsMissingSleepAndRest() (+7 more)

### Community 45 - "WeekSummary"
Cohesion: 0.16
Nodes (7): count(), LoggedSession, String, .capitalizedFirst, WeeklySummaryMath, WeekSummary, .line

### Community 46 - "WeightUnit"
Cohesion: 0.18
Nodes (11): .body, .weightText, .message, WeightUnit, .current, .id, kg, .label (+3 more)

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
Cohesion: 0.19
Nodes (4): TodayEntry, TodayProvider, .calendar, .body

### Community 52 - "ui-more.test.js"
Cohesion: 0.12
Nodes (8): db, emptyDb, emptyFood, emptyHealth, food, health, store, TODAY

### Community 53 - "TrendsView"
Cohesion: 0.16
Nodes (5): CardButtonStyle, TrendsView, .calendar, .rangeDays, .snapshot

### Community 54 - "Food"
Cohesion: 0.13
Nodes (15): Add food, Daily targets, Edit, Exercise, Food, Food settings, History, Log exercise (+7 more)

### Community 56 - "ExerciseEntity"
Cohesion: 0.23
Nodes (3): ExerciseEntity, .displayRepresentation, ExerciseQuery

### Community 57 - "LogSetIntent"
Cohesion: 0.19
Nodes (6): LogSetIntent, .parameterSummary, StartSessionIntent, StrainShortcuts, .appShortcuts, TodayCallIntent

### Community 58 - "WeighIn"
Cohesion: 0.27
Nodes (5): WeighIn, WeightCard, .body, WeighInForm, .existing

### Community 60 - "Advice"
Cohesion: 0.15
Nodes (12): Advice, doLess, doMore, .easier, keepSteady, rest, Status, buildingBaseline (+4 more)

### Community 61 - "WeeklySummaryCard"
Cohesion: 0.22
Nodes (3): WeeklySummaryCard, .cal, .streak

### Community 62 - "Problem"
Cohesion: 0.22
Nodes (6): SetRules, Problem, archived, .localizedStringResource, reps, weight

### Community 63 - "Strain on the web: user guide"
Cohesion: 0.17
Nodes (12): Backups and restoring, First visit, Log, New routine, Past sessions, Routines, Session, Sleep detail (+4 more)

### Community 65 - "v1.1 (2026-12-12)"
Cohesion: 0.18
Nodes (8): Added, Added, Changed, Changed, Changelog, Fixed, Unreleased, v1.1 (2026-12-12)

### Community 68 - "sheets.test.js"
Cohesion: 0.18
Nodes (9): ALL, { chromium }, docs, everySheet(), isOpen(), openSheetBy(), sheetIs(), SHEETS (+1 more)

### Community 69 - "AddFoodSheet"
Cohesion: 0.27
Nodes (8): AddFoodSheet, .results, Route, amount, create, quickAdd, scan, AddRequest

### Community 70 - "formatted"
Cohesion: 0.09
Nodes (16): SettingsView, .body, Calendar, formatted(), NoDataHelp, .body, Prefs, String (+8 more)

### Community 72 - "Rules"
Cohesion: 0.15
Nodes (12): 1. Classical register, 2. Particles carry structure, 3. Each fact once, 4. Payload in original script, 5. Tool runs, 6. Never perform, Floor, megacave (+4 more)

### Community 73 - "Rules"
Cohesion: 0.15
Nodes (12): 1. Fragments, 2. One word when one word is enough, 3. Each fact once, 4. Cut conjunctions only when order survives, 5. Tool runs, 6. Never perform, Floor, Persistence (+4 more)

### Community 74 - "SleepConsistencyTests.swift"
Cohesion: 0.40
Nodes (6): bedtimesEitherSideOfMidnight(), calendar(), daylightSavingDaysUseTheClock(), missingNightsAreLeftOutNotZero(), night(), sameClockTimesEveryNightAreSteady()

### Community 76 - "Identifiable"
Cohesion: 0.15
Nodes (11): TodayDetail, .id, load, metric, recovery, TrendsDetail, .id, load (+3 more)

### Community 77 - "ui-format.test.js"
Cohesion: 0.15
Nodes (5): dayOpts, emptyFood, emptyHealth, exercises, store

### Community 78 - "FoodTodayView"
Cohesion: 0.39
Nodes (4): FoodTodayView, .calendar, .dayBar, .today

### Community 79 - "TrainingDay"
Cohesion: 0.27
Nodes (5): TrainingCalendar, Entry, TrainingDay, .band, .id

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
Cohesion: 0.21
Nodes (8): TodayWidgetSnapshot, Call, buildingBaseline, doLess, doMore, keepSteady, notEnoughData, rest

### Community 84 - "t"
Cohesion: 0.38
Nodes (3): overlappingSourcesAreMergedAndAssignedToWakeDay(), separateNightsAndNapsStaySeparate(), t()

### Community 85 - "Strain (repo `m3gabraintin-c/strain-ios`)"
Cohesion: 0.29
Nodes (6): Round 2 tasks, Strain (repo `m3gabraintin-c/strain-ios`), [x] ST-08: Check the offline file lists agree, [x] ST-09: Browser test that every sheet opens cleanly, [x] ST-10: Browser test that a backup restores exactly, [x] ST-11: A user guide for the web version

### Community 86 - "Strain"
Cohesion: 0.25
Nodes (7): Build and test (same commands as `.github/workflows/ci.yml`), graphify, How work runs in this repo, Rules that are easy to break, Shorter output: rtk and caveman, Strain, Where things live

### Community 87 - "Workouts"
Cohesion: 0.33
Nodes (6): Calendar, History, Progress, Strength session, Workout, Workouts

### Community 88 - "Today"
Cohesion: 0.33
Nodes (6): Check-in, How the recommendation is worked out, How this works, Recovery, Today, Training load

### Community 89 - "ref_node_fs"
Cohesion: 0.11
Nodes (13): data, isNumber(), isPortion(), isText(), diffs, [fresh, committed], walk(), ALLOWED_URLS (+5 more)

### Community 96 - "EffortBand"
Cohesion: 0.17
Nodes (10): EffortBand, easy, hard, .label, max, moderate, .shade, .shortLabel (+2 more)

### Community 97 - "RecoveryKind"
Cohesion: 0.22
Nodes (9): RecoveryKind, feel, hrv, restingHR, sleep, .weight, .color, .shortName (+1 more)

### Community 98 - "RootView"
Cohesion: 0.29
Nodes (4): AppNavigator, RootView, StrainApp, .body

### Community 99 - "TrainingCalendarTests.swift"
Cohesion: 0.54
Nodes (5): calendar(), day(), daylightSavingDaysAreStillOneSquareEach(), daysCountWorkoutsAndKeepTheHardestEffort(), monthGridFillsWholeWeeksFromTheFirstWeekday()

### Community 100 - "Offer"
Cohesion: 0.38
Nodes (3): .body, UndoCenter, Offer

### Community 101 - "TodayWidgetTests.swift"
Cohesion: 0.47
Nodes (3): assessment(), widgetSnapshotExplainsMissingCall(), widgetSnapshotKeepsCallAndBiggestReason()

### Community 102 - "TodayWidget"
Cohesion: 0.40
Nodes (3): StrainWidgets, .body, TodayWidget

### Community 105 - "Polarity"
Cohesion: 0.50
Nodes (4): Polarity, higherBetter, lowerBetter, neutral

## Knowledge Gaps
- **196 isolated node(s):** `HealthKit`, `.calendar`, `.displayName`, `easy`, `hard` (+191 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 660 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `StrainCore` connect `StrainCore` to `SleepNight`, `SetRecord`, `HealthSnapshot`, `String`, `RestTimer`, `FoodMath`, `Caption`, `TrainingSession`, `StrainCoreTests.swift`, `Foundation`, `.summarize`, `RuleEdgeTests.swift`, `.snapshot`, `LogSetIntent`, `formatted`, `.assess`, `SleepConsistencyTests.swift`, `RoutinePlanTests.swift`, `t`, `RootView`, `TrainingCalendarTests.swift`, `TodayWidgetTests.swift`, `HealthModel.swift`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `Exercise` (e.g. with `.restore()` and `.body`) actually correct?**
  _`Exercise` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `HealthKit`, `.calendar`, `.displayName` to the rest of the system?**
  _196 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `WorkoutSummary` be split into smaller, more focused modules?**
  _Cohesion score 0.11494252873563218 - nodes in this community are weakly interconnected._
- **Why does `View` connect `View` to `WorkoutEntry`, `CheckIn`, `.body`, `HealthSnapshot`, `Macro`, `.body`, `Meal`, `View`, `Exercise`, `LogView`, `Caption`, `RoutinePlan`, `TrainingSession`, `TodayView`, `.body`, `.dismiss`, `FoodScreen.swift`, `TodayWidgetView`, `TrendsView`, `WeighIn`, `WeeklySummaryCard`, `AddFoodSheet`, `formatted`, `FoodTodayView`, `RootView`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `food.js` be split into smaller, more focused modules?**
  _Cohesion score 0.14545454545454545 - nodes in this community are weakly interconnected._
- **Why does `CheckIn` connect `CheckIn` to `Caption`, `StrainCore`, `TrainingSession`, `TodayView`, `Equatable`, `.summarize`, `formatted`, `RootView`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._