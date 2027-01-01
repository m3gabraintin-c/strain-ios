# Changelog

What changed in each release of Strain, for both the iPhone app and the web version.

## Unreleased

### Added

- **Training calendar** (iPhone and web): Workouts > Calendar shows a month at a time, marking days with logged sessions and Apple Health workouts. Each day is shaded by its hardest session's effort and labelled Easy, Mod, Hard or Max (Done when no effort was entered), so colour isn't the only signal. Tap a day to see its sessions.
- **Recent and favourite foods** (iPhone and web): the Add food sheet starts with the foods you've starred, then your 10 most recent others. Tap the star beside any food to add or remove it. A food you've logged before opens with your last amount filled in. Favourites are part of the backup.
- **Copy a meal from another day** (iPhone and web): each meal on the Food tab can copy yesterday's, or the same meal from any date you pick, with its amounts. Undo takes the copies out again.
- **Food log export** (iPhone and web): Settings > Backup > Export food log (CSV) saves a spreadsheet file with a row for each food: date, meal, food, grams, kcal, protein, carbs and fat. Drinks measured in mL have their own column, and numbers you didn't enter are left empty. The rows add up to the totals on the Food tab.
- **Set types** (iPhone and web): mark a set as Normal, Warm-up, Drop set or To failure when you log it, or later by tapping the set. Warm-ups stay in your log but don't count towards progress, personal bests, the estimated one-rep max or strength load, and the next set pre-fills from your last set that wasn't a warm-up. Sets you've already logged are Normal. The type is in backups and in a new last column (`set_type`) of the sets CSV.
- **Sunday summary** (iPhone, off by default): turn it on in Settings > Weekly summary for a notification at 6 PM every Sunday with the week in one line: sessions, sets, average sleep and how many days were do more, keep steady or do less. Tapping it opens a This week screen with the same numbers, also reachable from Settings.
- **Siri and Shortcuts**: "Log a set" (exercise, reps, weight, optional note), "Start a session" and "Get today's call". They work as soon as the app is installed, for example "Hey Siri, log a set in Strain". Logging from Siri uses the same checks as the Add set button (0 to 1,000 reps, 0 to 1,000 kg, no archived exercises) and also announces personal bests. Weight is in your chosen unit; leave it out to reuse your last weight for that exercise.

- **Sleep consistency** (iPhone and web): the Sleep pattern card now says in one sentence how much your bedtime and wake time varied over the last 14 nights, and How this works explains the formula.
- **Update notice** (web): when a new version is out, a small "Strain was updated" bar with a Reload button appears, instead of the page reloading by itself. The version number is at the bottom of Settings.

### Changed

- Web: Strain opens faster on a slow connection. Its files download together, and saving the app for offline use waits until the page has loaded.
- Web: importing a big Apple Health export no longer freezes the page. The progress bar moves as the file is read, **Cancel import** stops it without changing anything, and an app update can't interrupt it. A made-up 1 GB export takes about 20 seconds with a desktop processor slowed to a quarter speed.
- Web: importing an Apple Health export now copes with odd files. A file cut off partway keeps everything before the cut, records repeated in the export or recorded by two watches (energy, sleep, workouts) are counted once, records with a missing or unreadable date or number are skipped instead of stopping the import, times with unusual offsets or no offset read correctly, and exports whose file has another name in some languages (e.g. exportar.xml) are found. Settings > Apple Health lists in plain words what was skipped, and says when the export has no sleep at all.
- iPhone: a full backup's file name now includes the time as well as the date, so a second backup on the same day doesn't replace the first.
- iPhone: **Restore from backup** uses a different file picker. The old one could show the backup file but ignore taps on it (seen in the simulator).
- iPhone: tapping a set to edit it works when the session has more than one set. The edit screen used to close straight away or not open.
- The Log screen now says why a set wasn't added (for example a weight over 1,000 kg) instead of saving it.
- Bedtime and wake time on the iPhone are read by the clock, so a night that ends on a daylight saving change no longer shifts by an hour.

### Fixed

- **Naps** (iPhone and web): an afternoon nap no longer counts as your bedtime or wake time. It used to shift "Usually awake", sleep consistency and the night's heart rate window. The nap's hours still count. On the web, import your Health export again to correct nights you've already imported.
- **Moving a past session** (iPhone and web): its sets move with it, so Progress shows them in the right week. They used to stay on the old date.
- Usual bedtime and wake time (iPhone and web) are no longer an hour off on the day the clocks change.
- iPhone: an exercise you've never logged starts at 10 reps and no weight, instead of keeping the numbers from the exercise you had open before it.
- iPhone: scrolling the Log screen puts the number pad away, which has no key of its own to close it.
- iPhone: the Food tab moves on to the new day when the app stays open overnight, and opening it from Today always shows today.
- iPhone: editing a quick-added food of 1,000 kcal or more could save 1.2 instead of 1,200 in regions that write 1.200.
- iPhone: a food amount over 10 kg now says why it can't be saved, and saving an edited My Food returns to the list. Session duration stays within 0 to 600 minutes, and an edited set within 1,000 kg.
- iPhone: a heart rate exactly on the edge of a zone counts in the higher zone, as on the web.
- Web: the rest timer running out, or the personal-best notice going away, no longer wipes a note or set you're in the middle of typing.
- Web: in pounds, logging or editing a set without touching its weight keeps the exact weight. It could drift slightly and announce a personal best that wasn't one.
- Web: a food opened under one meal and then reopened under another is added to the second one.
- Web: durations just under the hour read "2 hr 0 min" instead of "1 hr 60 min", and a second Health import can't start while one is running.

## v1.1 (2026-12-12)

Everything since v1.0.

### Added

- **Web version** at https://m3gabraintin-c.github.io/strain-ios/, with everything the iPhone app has: Today, Log, Workouts, Trends and Settings with their detail pages. It works offline, can be added to the home screen, and keeps its data on the device.
- The web version updates itself. Every open copy checks for a new release when it comes to the front and every 30 minutes, then reloads, or shows an "Update now" banner if you're in the middle of a form.
- Apple Health on the web: import the Health app's export (zip or xml), or a small CSV of daily numbers. There is an iPhone Shortcut recipe for making that CSV, still marked untested.
- **Check my CSV** on the web import screen checks a pasted or picked CSV before importing it and lists any problems in plain words (wrong columns, date format, numbers out of range or in the wrong unit, missing days).
- A daily check-in (sleep quality, energy, soreness) that counts toward recovery, so Strain gives advice from day one, with or without an Apple Watch.
- A first-run welcome that asks whether you have a watch, kg or lb, your sleep target and your exercises.
- Sleep stages and a sleep quality score (duration, deep, REM, unbroken sleep), with a breakdown of last night and how the score works.
- Overnight breathing, blood oxygen and wrist temperature against your usual; sleep debt; bedtime and wake-time consistency; a 14-night sleep stage chart.
- **Workouts tab**: Apple Health workouts and logged strength sessions by month, each with a detail view (heart rate, heart rate zones, distance, pace, sets), a weekly summary with a training-day calendar and streak, and an estimated one-rep max on exercise progress.
- An exercise catalog of about 50 exercises by muscle group, searchable when adding exercises.
- Saved routines, a rest timer and a notice when you set a personal best on Log.
- **Food tab**: a calorie tracker with an energy-left ring, macros, meals, exercise, weigh-ins, a history calendar and weight progress. It uses an offline database of 1,588 Australian foods, your own foods from labels, and a barcode scanner that matches only foods you've saved.
- Tappable charts: tap a point for its value and date, and open cards for detail sheets with history and stats.
- "Show as table" under charts.
- CSV exports of sleep nights and Apple Health workouts in Settings.
- A Share Strain link in Settings.
- A script that rebuilds and reinstalls the app on your iPhone over Wi-Fi after each change, and weekly so free signing never runs out.
- Automatic tests on every push for the web code and the shared Swift maths.
- The MIT licence.
- This changelog.

### Changed

- New look: recovery and component rings, a load gauge, sparkline cards, and a new app icon with dark and tinted versions.
- Plain wording throughout, such as "42% more than usual" and "Heart rate variability" instead of abbreviations.
- Weights show in kg or lb everywhere. They're still stored in kg, so switching loses nothing.
- Recovery's sleep part uses the sleep quality score on nights that have sleep stages.
- Deleting a set offers Undo instead of asking first.
- When there isn't enough data for advice, Strain says what to do next.
- The Workouts tab replaces Progress, which is now the tab's second view.
- Backups now include check-ins, sleep stages, routines and food, and restore in both the iPhone app and the web version. Older backups still restore.
- The web version follows the browser's and iPhone's text size, has larger tap targets, respects Reduce Motion and has higher contrast.
- New read permissions: walking, running, cycling and swimming distance; breathing rate; blood oxygen; wrist temperature.

### Fixed

- Restoring a backup from the web or another install no longer duplicates the preset exercises: an exercise with the same name and type is merged.
- Buttons meant to be hidden on the web page no longer show up.
- The browser's cache can no longer hide a new release of the web version.
- The CSV import now accepts decimal commas in semicolon-separated files and reports the real line number of a problem.
