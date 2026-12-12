# Strain

[![CI](https://github.com/m3gabraintin-c/strain-ios/actions/workflows/ci.yml/badge.svg)](https://github.com/m3gabraintin-c/strain-ios/actions/workflows/ci.yml)

A personal iPhone app that reads your Apple Health data, logs strength sets, and suggests whether to **do more**, **keep it steady** or **do less** today.

- Works with or without an Apple Watch. A 30-second daily check-in (sleep quality, energy, soreness) plus last night's sleep gives advice from day one. With a watch, heart rate variability and resting heart rate join after 14 days.
- Reads sleep, heart rate, resting heart rate, heart rate variability, active energy and workouts. **Read-only**: it never writes to Health.
- Logs strength exercises (sets, reps, kg or lb, sessions with duration and effort). Deleting a set can be undone.
- Shows the reasoning in plain words ("42% more than usual"), with a "Show as table" option under charts and a "How this works" screen with every formula.
- **Food tab**: a calorie tracker. Asks your weight and height once (kg with cm, or lb with feet and inches, following the weights setting; change them in Food settings), then a Today view with energy left, protein, carbs and fat, four meals, exercise and a weigh-in; History (a month calendar) and Progress (smoothed weight trend, change per week, BMI, this week's averages, logging streak). Search 1,588 foods from the bundled Australian Food Composition Database by portion or gram, quick add a number, save your own foods from labels (kcal or kJ), and scan barcodes: the camera matches only barcodes saved on your own foods, nothing is looked up online. Targets start as a labelled placeholder (2,000 kcal) until you type your own.
- Accessible: follows the iPhone's text size, VoiceOver labels, never uses colour alone, respects Reduce Motion.

The recommendation is a set of adjustable training heuristics, **not medical advice**.

What changed in each release is in [CHANGELOG.md](CHANGELOG.md).

## Try it in a browser

**https://m3gabraintin-c.github.io/strain-ios/** opens the full app in a browser, with nothing to install: Today, Log, Workouts, Trends and Settings, including sleep stages, the sleep quality score and the Food tab, using the same recommendation maths (`docs/engine.js`, checked against the Swift code by `web-tests`). Browsers can't read Apple Health, so the web version imports the file the Health app exports (**Health > your picture > Export All Health Data**) or a small CSV of daily numbers, and has the same daily check-in. An iPhone Shortcut recipe for making that CSV is included in the app as numbered steps, marked untested, and **Check my CSV** on the import screen checks a pasted or picked CSV before importing it, listing any problems in plain words (wrong columns, date format, numbers out of range or in the wrong unit, missing days). It can be added to the home screen (Safari: **Share > Add to Home Screen**; Chrome: **Install app**), works offline, and its data stays on that device. Every copy updates itself within minutes of a new release, on any device. Overnight breathing, blood oxygen and wrist temperature, and heart rate zones need an export from this version or later; import again if you imported before. Browser data can disappear (cleared website data, private tabs, Safari after weeks away), so Settings explains the risk and offers backups. To move to the iPhone app, export on the web page, then use **Settings > Restore from backup** in the app. Exercises with the same name and type are merged, not duplicated.

The web version is static files in [`docs/`](docs), served by GitHub Pages. It has no server, no accounts and no tracking, and its security policy blocks every request to other sites. Run its tests with `TZ=UTC node --test 'web-tests/*.test.js'`.

## Your data stays on your phone

Strain has no network code, no analytics, no accounts and no server. Health data is read on the phone and never stored by Strain. Your exercise log is stored only in the app on your phone. Nothing leaves the phone unless you export a backup or CSV yourself through the Files app.

Building it from this repo doesn't share anything with the author either: you sign it with your own free Apple account, and it runs only on your own phone.

## Requirements

- A Mac with Apple silicon or Intel, running a macOS version that supports the current Xcode.
- **Xcode** (free, from the Mac App Store) with the **iOS platform and iOS Simulator** installed (Xcode > Settings > Components).
- An **iPhone** running iOS 18 or later, and a USB cable (or the same Wi-Fi network after the first install).
- A **free Apple Account**. No paid Apple Developer Program membership is needed.
- An Apple Watch is optional, but without one most metrics will say "No data found".

## 1. Clone

In Terminal:

```bash
git clone https://github.com/m3gabraintin-c/strain-ios.git
cd strain-ios
```

(Or in GitHub Desktop: **File > Clone Repository…**, then pick the repo.)

## 2. Create your local config

Your Team ID and bundle ID go in a file that git ignores, so they never get committed:

```bash
cp Config/Local.example.xcconfig Config/Local.xcconfig
```

You'll fill it in at step 4. For the simulator you can leave it as is.

## 3. Try it in the simulator (optional)

1. Open `Strain.xcodeproj` in Xcode (double-click it).
2. At the top of the window, click the device menu next to "Strain" and choose an iPhone simulator.
3. Press **⌘R** (Product > Run).
4. The simulator's Health app has no data. In Strain, go to **Settings > Developer (simulator only) > Use sample data** to try the screens with invented numbers. A yellow **SAMPLE DATA** banner shows whenever this is on. This switch doesn't exist in builds for a real phone.

To run the tests: **⌘U** in Xcode, or:

```bash
xcodebuild -scheme Strain -destination 'platform=iOS Simulator,name=iPhone 17' test
```

(Use any simulator name from `xcrun simctl list devices available`.)

## 4. Set up signing with your free Apple Account

1. Xcode > **Settings… > Accounts**. Click **+**, choose **Apple Account**, and sign in. A "(Personal Team)" appears under your name.
2. Find your **Personal Team** ID. In Terminal:
   ```bash
   defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier | grep -E 'teamID|teamType'
   ```
   Use the 10-character `teamID` next to `teamType = "Personal Team"`.
   - If nothing prints, the account isn't fully signed in: in Xcode > Settings > Accounts, fix any warning on your account (sign in again, or remove it with **−** and add it back) until "(Personal Team)" shows with no error.
   - Don't use the Team ID shown on developer.apple.com. For free accounts it is a different team, and signing fails with "No Account for Team".
3. Open `Config/Local.xcconfig` (not `Base.xcconfig`, which is committed) in any text editor and set:
   ```
   DEVELOPMENT_TEAM = <your 10-character Team ID>
   STRAIN_BUNDLE_ID = com.<something-unique-to-you>.strain
   ```
   The bundle ID must be unique across all Apple accounts, so include something personal, e.g. `com.janedoe.strain`.

   **Choose the bundle ID once and never change it.** iOS treats a new bundle ID as a different app, and your logged workouts stay behind in the old one.
4. Don't pick a team in Xcode's **Signing & Capabilities** tab. That writes your Team ID into the project file, which is committed. `Local.xcconfig` already supplies it.

## 5. Install on your iPhone

1. Connect the iPhone to the Mac with a cable. Unlock it and tap **Trust** if asked.
2. **Turn on Developer Mode** (once): on the iPhone open **Settings > Privacy & Security > Developer Mode**, switch it on, tap **Restart**, and after restarting tap **Turn On** and enter your passcode. (If you don't see Developer Mode, do step 3 first; it appears after Xcode has seen the phone.)
3. In Xcode, choose your iPhone in the device menu at the top, then press **⌘R**.
4. The first time, iOS blocks the app with "Untrusted Developer". On the iPhone open **Settings > General > VPN & Device Management**, tap your Apple Account under "Developer App", tap **Trust "…"**, then **Trust**.
5. Press **⌘R** again. When Strain opens, allow access to the Health categories it asks for.

If a metric says "No data found", HealthKit doesn't tell apps whether access was denied. Check in the **Health** app: tap your profile picture > **Apps** > **Strain** and turn the categories on.

## 6. The 7-day limit (free accounts)

Apps signed with a free account **stop opening after 7 days**. Your data isn't lost, it's still inside the app. To keep using it:

1. Connect the iPhone and open the project in Xcode.
2. Press **⌘R** again. This reinstalls over the old copy and keeps your data, **as long as the bundle ID is the same**.

### Reinstall automatically over Wi-Fi

After the first install from Xcode, your Mac can reinstall Strain without a cable while the iPhone is unlocked and on the same Wi-Fi. A Mac notification says when it's done.

- **Now:** `scripts/install-on-phone.sh`
- **After every commit that changes the app:** `git config core.hooksPath .githooks` (once per clone). The install runs in the background.
- **Every Sunday at 12:00, so the 7-day limit never hits:** `scripts/install-on-phone.sh --weekly-on`. Turn it off with `--weekly-off`. If the Mac is asleep, it runs when the Mac wakes.

The log is in `.tmp/install-on-phone.log`. If several iPhones are paired, set `STRAIN_DEVICE` to the one you want.

Rules that protect your log:

- **Never change `STRAIN_BUNDLE_ID`** after the first install.
- **Never delete the app without a backup first.** Deleting an app erases its data. Back up in **Settings > Backup > Export full backup (JSON)** and save the file to Files (On My iPhone or iCloud Drive). Restore it with **Restore from backup**. Restoring is safe to repeat: it never duplicates entries.

## Project layout

| Path | What it is |
|---|---|
| `Packages/StrainCore` | Pure Swift: recommendation engine, sleep merging, progress maths, and their unit tests. No UI or HealthKit. |
| `Strain/Health` | HealthKit reading (statistics queries per day) and the simulator-only sample data. |
| `Strain/Log` | SwiftData models (including the daily `CheckIn`), logging screen, backup, restore and CSV export. |
| `Strain/Shared` | Design system, detail screens, units (`Units.swift`), undo (`Undo.swift`), first-run welcome (`WelcomeView.swift`). |
| `Strain/Localizable.xcstrings` | String catalog. Xcode fills it with the app's text when you build, ready for translations. The recommendation sentences come from StrainCore and are English only for now. |
| `Strain/Food` | The Food tab: models (`FoodModels.swift`), screens, add and scan sheets, backup (`FoodBackup.swift`) and the food database `Foods.json`. |
| `Strain/Today`, `Workouts`, `Progress`, `Trends`, `Settings` | The screens. The Workouts tab shows Apple Health workouts and logged sessions, with Progress as its second view. |
| `StrainTests` | App tests: persistence, migrating stores from every shipped schema version (`MigrationTests.swift`), backup round-trip with check-ins, no duplicates on restore, units. |
| `Config` | `Base.xcconfig` (shared), `Local.example.xcconfig` (template), `Strain.entitlements` (HealthKit), `Info.plist` (the `strain://` link the web version uses). |
| `docs` | The web version served by GitHub Pages: `app.js` (screens), `engine.js` (StrainCore in JavaScript), `health.js` (Health export import), `sw.js` and `manifest.webmanifest` (home-screen install and offline). |
| `scripts`, `.githooks` | `install-on-phone.sh` reinstalls the app over Wi-Fi; `build-foods.py` rebuilds `docs/foods.json` and `Strain/Food/Foods.json` from the FSANZ spreadsheets saved in `.tmp/fsanz` (`python3 -I scripts/build-foods.py`, standard library only); the `post-commit` hook runs it after app changes. |
| `web-tests` | Node tests for the web version. `golden/` is a Swift tool that runs StrainCore on generated synthetic cases so the JavaScript port can be compared with it. |

Built only with SwiftUI, SwiftData, Swift Charts and HealthKit. No third-party packages.

## Changing the data model

Every store shape that has shipped is a `VersionedSchema` in `Strain/Log/SchemaVersions.swift`, and `StrainMigrationPlan` there says how to go from each one to the next. `SchemaV1` is the v1.0 tag; `SchemaV4` is v1.1 and lists the live `@Model` classes. The app opens its store through that plan, so a phone with an older store is migrated rather than failing to open (the app stops instead of replacing a store it can't open, so the log is never wiped).

To add, remove or change any stored property or `@Model` (adding a model counts too):

1. **Freeze the current version first.** `SchemaV4.models` must stop pointing at live classes. For each of its models, point at an older frozen copy if one has the same stored properties (for example `SchemaV1.Exercise`), or else copy its stored properties and a plain `init` into `SchemaV4` as a nested `@Model final class` with the same name, as `SchemaV2` and `SchemaV3` do. Never edit a frozen copy after that.
2. Change the live model in `Strain/Log` or `Strain/Food`.
3. Add `enum SchemaV5: VersionedSchema` with `Schema.Version(5, 0, 0)` and the live classes in `models`. Point `Store.schema` at `SchemaV5`.
4. Append `SchemaV5.self` to `StrainMigrationPlan.schemas` and a stage from V4 to V5. Use `.lightweight` for added models, added optional properties, or properties with a default; use `.custom(fromVersion:toVersion:willMigrate:didMigrate:)` to fill new required values, split or rename data (a rename can also be lightweight with `@Attribute(originalName:)`).
5. In `StrainTests/MigrationTests.swift`, add a test that builds a store with `SchemaV4` (as `inBetweenStoreOpensWithEveryRow` does), opens it with `Store.container`, and checks every row and field survived, and update `appUsesTheNewestPlannedSchema` to `SchemaV5`.
6. If the change touches backed-up data, update `Backup` and the web version so backups still match field for field.

Run the tests before installing on a phone with real data. Keep a backup from Settings before trying a new build on it.

## Never commit

Health data, workout logs, JSON or CSV backups, screenshots with real data, signing certificates, provisioning profiles, passwords, tokens, or your `Config/Local.xcconfig`. The `.gitignore` covers the usual file names, but check `git status` before committing.

## Licence

MIT. See [LICENSE](LICENSE). Food data: Australian Food Composition Database – Release 3 and AUSNUT 2023 food measures, © Food Standards Australia New Zealand, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); energy converted from kJ to kcal. FSANZ does not endorse Strain. The recommendation is a set of training heuristics, not medical advice.
