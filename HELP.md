# Strain on the web: user guide

This guide covers the web version of Strain (the page in `docs/`, served by GitHub Pages). It describes what the page does today, worked out from its code. The iPhone app is covered in [README.md](README.md).

Strain suggests whether to **Do more**, **Keep it steady**, **Do less** or **Rest today**, from your sleep, how you feel, your heart measures and your recent training. Everything you enter stays in this browser on this device. There are no accounts, servers or tracking.

The page has six tabs along the bottom: **Today**, **Log**, **Food**, **Workouts**, **Trends** and **Settings**. Tapping a card, row or button often opens a *sheet*: a panel that slides over the page. Every sheet has a **Done** button at the top right that closes it, and the Escape key closes it too. Sheets opened from inside another sheet also show **Back**.

The app's own words apply throughout: these are adjustable training heuristics, not medical advice. If you feel unwell, rest and talk to a health professional.

---

## First visit

### Welcome to Strain

The first time you open the page, the **Welcome to Strain** sheet opens by itself. It asks:

- **Do you wear an Apple Watch?** Yes or No. This only changes the hint underneath: without a watch, a daily check-in plus last night's sleep is enough for advice.
- **Weights in**: Kilograms (kg) or Pounds (lb).
- **Sleep target**: from 5 to 12 hours in quarter-hour steps (8.5 h to start with).
- **Exercises you do**: switch off any of the starter exercises (Push-ups, Pull-ups, Bicep curls) you don't do. You can add your own later in Settings → Manage exercises.

Tap **Start** to begin. If you already have data in this browser (sessions, an Apple Health import or typed health numbers), the welcome is skipped.

---

## Today

Today brings everything together. From top to bottom:

**Backup reminder.** A banner, "Your data could be lost", appears when you have never dismissed it, when five or more changes aren't in a backup yet, or a week after you last tapped **Later**. **Save a backup** downloads a backup file; **Keep it safer** goes to Settings.

**Add your health numbers.** With no health data at all, a card offers **Import from Apple Health** and **Do a check-in**.

**The recommendation.** The big ring shows one of:

- **Do more**, **Keep it steady**, **Do less** or **Rest today**, with your recovery score (0 to 100) underneath. The ring's colour follows the score: green for 67 and up, yellow for 34 to 66, red below 34.
- **Building your baseline**, with how many of the 14 days you have so far, when there isn't enough for a score yet.
- **Not enough data today**, when your baseline is ready but today has fewer than two of the parts below.

Under the ring, up to two lines say what moved the advice most (for example "Your activity over the last 7 days was 42% more than usual."), and notes say what's missing (for example "No training history yet, so this is based on recovery only."). Tap the card for the **Recovery** sheet.

**Food today.** Protein eaten against your protein target and energy left for today. Tap it to open the Food tab. If you haven't set a protein target, a **Set a protein target** row opens Food settings (or the Food tab's setup if you haven't set up food tracking).

**How do you feel?** Today's check-in answers, or a prompt to check in. Tap it for the **Check-in** sheet.

**I'm sick, sore or injured.** Switch this on and the advice is **Rest today**, whatever the numbers say. It turns itself off the next day.

**Recovery parts.** A small ring for each part of today's score. Tap for the **Recovery** sheet.

**Training load.** How your last 7 days of training compare with your usual, in words: Lighter than usual, Balanced, Above usual or Well above usual. Tap for the **Training load** sheet.

**Sleep, Resting HR, HRV and Energy.** Four small cards, each with the last 14 days, today's value and whether it's **Above usual**, **Below usual** or **Usual**. Tap one for its detail sheet (described under [Trends](#trends)).

**How this works.** Opens the **How this works** sheet.

### How the recommendation is worked out

All of this comes from `docs/engine.js`.

**Your usual (the baseline).** Heart rate variability and resting heart rate are compared with the previous 28 days, not counting today. They only count once at least 14 of those 28 days have at least two of: heart rate variability, resting heart rate and sleep. Until then the card says **Building your baseline** if today has fewer than two parts to score.

**The four parts of recovery**, each scored 0 to 100:

- **Heart rate variability**: 50 when today matches your 28-day average, plus 25 for each standard deviation above it and minus 25 for each one below. If your past values don't vary at all, it scores 50.
- **Resting heart rate**: the same scale turned around, so lower than usual scores higher.
- **Sleep**: last night's asleep hours divided by your sleep target, times 100. On nights where your Apple Health import has sleep stages (and you haven't typed over the hours), the sleep quality score is used instead (see [Sleep](#sleep-detail)). Sleep counts for the day you wake up and doesn't need a baseline.
- **How you feel**: your check-in. Sleep quality, energy and soreness are each rated 1 to 5 and turned into 0 to 100, with soreness counting against you. It doesn't need a baseline either.

Scores are kept between 0 and 100. The parts are combined as a weighted average: heart rate variability counts 4, resting heart rate 3, sleep 3 and how you feel 3, divided by the total weight of the parts you have today. A missing part is left out, so the others count more. With fewer than two parts there is no score.

**From score to advice.** 67 or more: **Do more**. 34 up to 67: **Keep it steady**. Below 34: **Do less**.

**Training load** can then make the advice easier. It uses complete days ending yesterday:

- **Activity ratio**: average active energy over the last 7 days ÷ average over the last 28 days. Days with no active energy (watch not worn) are skipped rather than counted as zero.
- **Strength ratio**: average daily strength load over the last 7 days ÷ average over the last 28. A session's strength load is its minutes × effort (1 to 10). Rest days count as 0. It only appears once your first session with sets is at least 14 days ago, and not when the 28-day average is 0.
- The **load ratio** is the higher of the two.

If the load ratio is above 1.3 (more than 30% above usual), the advice becomes one level easier: Do more becomes Keep it steady, and Keep it steady becomes Do less. Above 1.5 (more than 50% above usual), it's always **Do less**. With no load ratio at all, the advice uses recovery alone and says so.

The words on the Training load card come from the same ratio: above 1.5 is **Well above usual**, above 1.3 **Above usual**, below 0.8 **Lighter than usual**, and anything else **Balanced**.

**Above usual, Below usual, Usual.** On the small metric cards, "usual" means within half a standard deviation of your 28-day average (or within 5% of it when the days don't vary).

### Recovery

The **Recovery** sheet repeats the recommendation and shows one card per part (Heart rate variability, Resting heart rate, Sleep, How you feel) with its score and today's value next to your usual. A part with no data today says so. The last card, "How the score turns into advice", lists the 67–100, 34–66 and 0–33 bands and the training load rule.

### Training load

The **Training load** sheet shows the load gauge, then **Today's ratios**: Activity and Strength training, each as "x% more than usual", "x% less than usual" or "about the same as usual" (within 5%), or **Not available**. Below that are a **7 days / 28 days / 90 days** switch, a chart of the load ratio for each day in that range, and "What the zones mean": green up to 30% above usual, yellow 30 to 50% above, red more than 50% above.

### Check-in

The **Check-in** sheet records how you feel for a day (today unless you change the **Day** field). It asks:

- **How did you sleep?** Terrible, Poor, OK, Good, Great
- **How is your energy?** Very low, Low, Normal, High, Very high
- **How sore are you?** None, Mild, Moderate, Sore, Very sore

Then **Sleep last night (hours asleep)**. If you imported Apple Health data, the imported number shows greyed out in the box; leave it blank to use it. Under **Numbers from the Health app (optional)** you can type resting heart rate, heart rate variability, active energy and average heart rate. A number you type replaces the imported one for that day. You can fill in earlier days too, which helps the 14-day baseline.

Tap **Save**. An existing check-in also has **Delete this check-in** (with an undo).

### How this works

The **How this works** sheet is the app's own summary of the rules above: Baseline, Recovery (0–100), Load, Result, Sleep consistency, where the numbers come from, and privacy.

---

## Log

Log is where you record strength sets.

**Start a routine.** If you have routines, a card lists them as **▶ Start** buttons. Starting one shows just that routine's exercises in order, with the first one selected. Weights pre-fill from the last time you did each exercise.

**Exercise.** Pick an exercise from the chips. The **Routine** menu switches between **All exercises**, one of your routines, or **Edit routines…** (opens the **Routines** sheet).

With a routine running, the card shows how many of its exercises you've done today, a **Next:** button for the next one not yet done, and **⇅ Reorder or skip for today**. That opens a sheet named after the routine where you can move exercises up or down, **Skip** one for today, add a skipped one back, or **End routine**. These changes are for today only; the saved routine stays as it is.

**Logging a set.** Set **Reps** and **Weight** (called **Added weight** for bodyweight exercises, **Weight per arm** for per-arm ones) with the − and + buttons or by typing, pick a **Set type**, add an optional **Note**, and tap **+ Add set**. **↺ Repeat** logs the same reps, weight and type as your last set of that exercise in one tap. Reps go from 0 to 1,000 and weight from 0 to 1,000 kg.

**Set types.** A set is **Normal**, **Warm-up**, **Drop set** or **To failure**. The menu goes back to Normal after each set. Warm-ups stay in your log but don't count towards progress, personal bests, the estimated one-rep max or a routine's "done today", and a session with nothing but warm-ups adds no strength load. The boxes pre-fill from your last set that wasn't a warm-up. The other types count like normal sets.

If the set beats every earlier set of that exercise, a "🏆 New personal best" line appears for a few seconds. Weighted exercises rank by weight, then reps; bodyweight exercises by reps, then added weight. Your very first set of an exercise doesn't count as a personal best.

**Rest timer.** Choose Off, 30 s, 1 min, 1 min 30 s, 2 min or 3 min. After each set a countdown appears with **+15 s** and **Skip**. It only runs while the page is open, and the phone vibrates (where the browser allows it) when the rest is over.

**Today's session.** The sets you've logged today, with **Duration (min)** and **Effort (1–10)**. Fill in both and the session counts toward strength load ("Strength load 270 (minutes × effort)."). Tap a set to change its reps, weight, type or note, or delete it.

**Past sessions.** Opens the **Past sessions** sheet.

### Past sessions

Every session, newest first, with its number of sets, duration and effort. Tap one for the **Session** sheet.

### Session

Change a session's **Date** (date and time), **Duration (min)** and **Effort (1–10)**, and edit or delete its sets. **Delete session** removes the session and all its sets after asking you to confirm; this can't be undone.

### Routines

A routine is a list of exercises you do together, like "Push day". The **Routines** sheet lists yours; tap one to edit it, or tap **+ New routine**. It opens from Settings → Routines or the Log screen's Routine menu.

### New routine

Give the routine a **Name**, then tap exercises under **Add exercises** to add them. Use ↑ and ↓ to order them and × to remove one. **Save** needs a name and at least one exercise. Editing an existing routine uses the same screen (titled with the routine's name) and adds **Delete**.

---

## Food

Food is a calorie and protein tracker.

**Set up food tracking.** The first time, the tab asks for your weight and height (in kg and cm, or pounds and feet and inches if you chose pounds). Weight must be between 25 and 350 kg and height between 100 and 250 cm. Your weight starts your weight trend and, with your height, gives your BMI. Tap **Save and start**.

After that the tab has three views: **Today**, **History** and **Progress**, plus a **Food settings** button at the bottom.

### Today

Use ‹ and › to move between days (you can't go past today).

- The ring shows energy **left** (or **over**) for the day: your energy target, minus what you've eaten, plus exercise if you've chosen to add exercise to your budget. Under it: "Nothing logged yet", "On track" or "Over by …", and what you've eaten of your budget.
- Protein, Carbs and Fat tiles show grams eaten against your targets.
- Until you set an energy target, Strain uses 2,000 kcal, 120 g protein, 220 g carbs and 65 g fat, and a **Set your daily targets** row opens the **Daily targets** sheet.
- **Meals**: Breakfast, Lunch, Dinner and Snacks. Each has **+ Add** (opens **Add food**) and lists what you logged. Tap an entry to change it: food logged by amount opens the **Edit** sheet, and quick adds open **Quick add**. **Copy from yesterday** (**Copy from the day before** on an earlier day) adds the same foods and amounts you logged for that meal the day before; it's greyed out if there were none. **Copy from a date** opens a sheet where you pick a day, see what that meal was and copy it, starting from the last day you logged that meal. Copies go after anything already there, and **Undo** takes them out again.
- **Exercise**: workouts from your Apple Health import for that day are listed automatically. **+ Log exercise** opens **Log exercise**; tap one you logged to open **Exercise**. A line says whether exercise is added to your budget or kept separate.
- **Weight**: that day's weigh-in, with **Log weight** or **Change weight** (opens **Weight**).

### History

A month calendar of energy eaten per day (‹ and › change month), with **Days logged** and **Daily average**. The average counts logged days only. Tap a day to open it and make changes.

### Progress

- **Weight trend** over the last 90 days. Daily weigh-ins jump around with water, so Strain shows a smoothed trend that moves 10% of the way toward each new weigh-in. Tiles show **Trend weight**, **Change per week** (over the last four weeks; it needs weigh-ins at least a week apart) and **BMI** (trend weight ÷ height in metres squared). BMI is a rough guide for adults and can't tell muscle from fat. **Log today's weight** opens **Weight**.
- **This week**, from the first day of your week (set by your browser's language) to today: average energy per logged day and how that compares with your target, average protein, carbs and fat, days logged, and exercise.
- **Logging streak**: days in a row with food logged. While today is still empty, the count runs to yesterday.

### Add food

Pick the meal at the top, then search. **All** searches your own foods and the food database; **My Foods** and **Database** search just one. The database is 1,588 foods from the Australian Food Composition Database, with values per 100 g (or per 100 mL for drinks). It loads once and is then kept for offline use.

Before you type, the sheet shows your **Favourites**, your 10 most recent other foods (**Recent**), three actions (**Quick add**, **Create a food**, **Scan a barcode**) and other foods you log often (**Frequent**). Tap the star beside any food to add it to your favourites or take it off. Tap a food to choose how much; if you've logged it before, your last amount is already filled in. An amount is a portion (such as a slice, or the serving size you saved) or plain grams or millilitres. The sheet shows the energy, protein, carbs and fat for that amount before you add it.

### Edit

Opens when you tap an entry that was logged by amount. Change the amount, unit or meal and tap **Save**, or **Delete** it (with an undo).

### Quick add

For when you only know the energy. Enter **Energy** (in kcal or kJ), an optional **Name**, and optional protein, carbs and fat in grams. Energy can be up to 10,000 kcal. The button says **Log to** and the meal. Editing a quick add uses the same sheet with **Save** and **Delete**.

### New food

Create a food from a nutrition label; it's saved to **My Foods**. Enter a **Name**, choose whether the **Label values are** per 100 g/mL or **Per serving**, the **Unit** (g or mL), the serving size and an optional serving name, the **Energy** (Australian labels list kJ: switch **Energy unit** to kJ to type it straight in), protein, carbs, fat and an optional **Barcode**. Strain checks that the energy is no more than 1,000 kcal per 100 g, that protein, carbs and fat don't add up to more than the food weighs, and that no other saved food has the same barcode. From **Add food** the button is **Save and log**, which saves the food and goes straight to choosing an amount.

### Scan a barcode

Scanning only finds foods **you've saved with a barcode**; Strain doesn't look products up online. Where the browser can read barcodes from the camera (Chrome on Android, for example), point the camera at the barcode. Safari can't do this yet, so type the numbers under the barcode instead and tap **Find**. A barcode you haven't saved offers to create the food once from its label, so later scans find it.

### Weight

Enter your weight for that day and tap **Save**. Weights from 25 to 350 kg are accepted. An existing weigh-in also has **Delete**.

### Log exercise

Record exercise that isn't in your Apple Health import: **What**, **Energy burned** (from your watch or the machine, up to 5,000 kcal) and optional **Minutes** (1 to 1,440). Workouts in your Apple Health import are already listed, so don't add them twice.

### Exercise

The same form for exercise you've already logged, with **Save** and **Delete**.

### Food settings

- **You**: starting weight and height, with **Change weight and height** (opens **Weight and height**).
- **Daily targets**: what you're aiming for, with **Type in your own numbers** (opens **Daily targets**).
- **Preferences**: **Energy unit** (kcal or kJ; 1 kcal = 4.184 kJ) and **Add exercise to budget**. When it's on, exercise you burn adds to what you can eat that day.
- **My Foods**: your saved foods. Tap one to edit or delete it; meals you logged with it stay. **+ New food** opens **New food**.

Food entries, My Foods, favourites, exercise, weigh-ins and these settings are all part of the backup.

### Weight and height

Change the starting weight and height you gave when you set up food tracking. The same limits apply (25 to 350 kg, 100 to 250 cm).

### Daily targets

Type the numbers you want to aim for each day: **Energy**, **Protein (g)**, **Carbs (g)** and **Fat (g)**. Leave one empty to leave it unset. Energy must be between 800 and 8,000 kcal (3,350 to 33,500 kJ), and each of protein, carbs and fat at most 1,000 g.

---

## Workouts

Workouts has three views: **History**, **Calendar** and **Progress**.

### History

A **This week** card counts workouts and training days this week and your streak: weeks in a row with at least one workout. Rest days don't break it. It also shows the last four weeks as a grid of training days.

Below that, every Apple Health workout from your import and every strength session with sets, newest first, grouped by month. Tap a workout for the **Workout** sheet, or a strength session for the **Strength session** sheet. With nothing to show, the tab offers **Import from Apple Health**.

### Calendar

A month view where each day with training is shaded by its hardest session's effort and labelled: **Easy** (1–3), **Mod** (4–6), **Hard** (7–8) or **Max** (9–10). **Done** means a workout with no effort entered, such as one from Apple Health. Tap a day to see its sessions.

### Progress

One card per exercise you've logged, with the last eight weeks and your best set. Tap one for its detail sheet (titled with the exercise's name):

- **Best set**, **Total reps** and **Sets logged**. Warm-ups aren't counted anywhere on this page.
- **Weekly volume** for weighted exercises (reps × weight) or **Weekly reps** for bodyweight ones, over the last 12 weeks.
- **Estimated one-rep max** for weighted exercises: the most you could likely lift once, worked out from sets of 1 to 12 reps as weight × (1 + reps ÷ 30). The app calls it an estimate, not a target, and says not to test it without a spotter.
- **Personal bests**: every set that beat all earlier ones, newest first.

### Workout

Details of one Apple Health workout: time, **Duration**, **Active energy**, **Per minute** (active energy per minute), **Average heart rate**, **Highest heart rate** and **Distance** with pace per kilometre, where the device recorded them. With heart rate readings, it shows a heart rate chart and time in five **Heart rate zones**: 50–60%, 60–70%, 70–80%, 80–90% and 90%+ of the highest heart rate in your recent workouts. Values the device didn't record show **Not recorded**.

### Strength session

Details of one logged session: date and time, **Duration**, **Effort**, **Strength load** (minutes × effort, or **Not available** without both) and its sets by exercise. **Edit session** opens the **Session** sheet.

---

## Trends

Trends shows your health numbers over **7 days**, **28 days** or **90 days**: Sleep, Resting heart rate, Heart rate variability, Heart rate (daily average) and Active energy, each with its average and a shaded band for your usual range. The last card is the **Load ratio** over the same range.

Tap a metric for its detail sheet (titled Sleep, Resting HR, HRV, Heart rate or Energy). It has the range switch, a larger chart (tap a day for its value), a table of values, **Latest**, **Average**, **Lowest**, **Highest**, **Usual range** (your average ± one standard deviation), **Days with data**, and **About this metric**. Days with no data are left out, not counted as zero. Tap **Load ratio** for the **Training load** sheet.

Heart rate (daily average) is shown for context only and doesn't affect the recommendation. Active energy for today is a partial day.

### Sleep detail

The Sleep detail sheet adds two cards when you've imported Apple Health data with sleep stages.

**Sleep stages** shows one night (step with ‹ and ›): time asleep, time in Deep, REM, Core, Asleep (no stage) and Awake, and a **sleep quality** score from 0 to 100 with a word: **Good** (80+), **Fair** (60+), **Light** (40+) or **Poor**. On nights with stages, the score is 40% duration, 20% deep sleep, 20% REM and 20% unbroken sleep (how much of the night you were asleep). Without stages, only duration counts. "How the score works" lists each part's score. If your Apple Watch recorded them, **Overnight** tiles show breathing rate, blood oxygen and wrist temperature next to your usual. The app says these are not medical measurements.

**Sleep pattern** covers the last 14 nights:

- **Sleep debt**: how many hours you fell short of your sleep target over the last 7 nights with sleep. Nights over the target don't make up for short ones.
- **Usually asleep** and **Usually awake**: your average times. Times are measured from noon, so 11 pm and 1 am average to midnight.
- **Consistency**: from the nights with sleep (at least 3), how much your bedtime and wake time varied, in minutes. The average of the two is the variation: up to 30 minutes is **Steady**, up to 60 **Fairly steady**, more is **Irregular**. Nights with no sleep are left out.
- A chart of hours in each stage per night.

---

## Settings

From top to bottom:

**⚠︎ Your data could be lost.** Everything is kept only in this browser. You can lose it if you clear your browsing data, switch phone, computer or browser, use a private window, or don't open Strain for a few weeks (Safari clears websites you don't visit). **⬇︎ Add Strain to your phone** and **Save a backup** are here, with when you last saved one.

**Recovery: Sleep target.** 5 to 12 hours in quarter-hour steps. Sleep scores 100 at your target.

**Apple Health.** When you last imported and how many days and workouts it had, anything the import skipped, and how many days you've typed in. Buttons: **Import from Apple Health**, **Check-in**, and **Remove imported data**.

**Units.** Weights in Kilograms (kg) or Pounds (lb).

**Exercises.** **Manage exercises** (opens **Exercises**) and **Routines** (opens **Routines**).

**Backup.** **Export full backup (JSON)**, **Export sets (CSV)**, **Export food log (CSV)**, **Export sleep nights (CSV)** and **Export Apple Health workouts (CSV)** (the last three only when you have that data), and **Restore from backup**.

**Share.** **Share link to Strain** shares or copies the page's address.

**Native iPhone app.** A note that the iPhone app reads Apple Health directly, and a link to how to install it.

**How this works.** Opens the **How this works** sheet.

### Import from Apple Health

A browser can't read Apple Health directly, so Strain reads the file the Health app exports.

1. On your iPhone, open the **Health** app.
2. Tap your picture (top right), then **Export All Health Data**, then **Export**. It can take a few minutes.
3. Choose **Save to Files**.
4. Back in Strain, tap **Choose export file** and pick **export.zip**.

Strain reads the last 120 days of sleep (with sleep stages), heart rate, resting heart rate, heart rate variability, active energy and workouts (with heart rate and distance). The file is read inside the browser and never uploaded. A progress bar shows on the Settings tab while it reads. Importing again replaces the previous import; numbers you typed in check-ins stay and still win for their days.

Active energy is listed by both iPhone and Apple Watch in the export, so each day keeps the larger of the two instead of adding them. Overlapping sleep records are merged, and each night counts for the day you wake up.

**Quicker: a CSV of daily numbers.** Instead of the full export, you can import a small CSV file with one row per day. The columns are `date`, `sleep_hours`, `resting_hr`, `hrv_ms` and `active_kcal`; you can use any of them, in any order:

```
date,sleep_hours,resting_hr,hrv_ms,active_kcal
2026-12-09,7.4,52,61,540
```

Paste it into the box and tap **Check my CSV**, or tap **Check my CSV** with the box empty, or **Choose CSV file**, to pick a file. The check lists any problems to fix and things worth a look; when it's happy, tap **Import** with the number of days. Numbers from the CSV count like typed check-in numbers and replace imported ones for those days.

"Make the CSV with an iPhone Shortcut (untested)" gives step-by-step instructions for building a Shortcut that writes this file for the last 7 days. The app says the recipe hasn't been tested end to end and may need adjusting for your iOS version. If your iPhone writes decimal commas (7,4), use semicolons between the columns.

### Exercises

Your exercises under **Active** and **Archived**, each with its type and number of sets. Tap one to edit it, or use **Archive** and **Restore**. Archiving keeps all past sets. **+ Add exercise** opens **Add exercises**.

### Add exercises

A list of common exercises grouped by body area, with a search box. Ticking one adds it to your list; unticking archives it, so past sets are kept. **+ Make your own exercise** opens **New exercise**.

### New exercise

Enter a **Name**, choose **Weighted** or **Bodyweight**, and for weighted exercises tick **Weight is per arm** if you log the weight in one hand (dumbbell curls, for example). Tap **Save**.

### Edit exercise

The same form for an existing exercise, plus **Archived**.

### Add Strain to your phone

On a phone, this opens the browser's own install prompt where there is one (Chrome and Edge). Otherwise it shows the steps:

- **iPhone or iPad**: tap **Share ⬆︎** in Safari (at the bottom; on iPad, at the top), scroll down, tap **Add to Home Screen**, then **Add**.
- **Android**: tap the **⋮** menu in Chrome, then **Install app** (or **Add to Home screen**), then **Install**.
- **On a computer**: open the page on your phone (tap **Share link to Strain** in Settings and send it to yourself), then follow the steps above.

"Bring your data with you": on iPhone the home-screen app keeps its own data, separate from Safari. Tap **Save a backup** before you add it, then open Strain from your home screen and choose **Settings → Restore from backup**. On Android the data comes with you.

---

## Backups and restoring

Everything lives in this browser, so a backup file is the only copy outside it.

**Saving.** **Save a backup** (on the reminder banner, the Settings warning and the install sheet) and **Export full backup (JSON)** all save the same file, named `strain-backup-` and the date, `.json`. On iPhone it goes to Files → Downloads. It holds your exercises, sessions and sets, routines, check-ins, sleep target, your Apple Health import and typed health numbers, and all of your food data. Saving resets the backup reminder.

**Restoring.** Settings → **Restore from backup** asks you to confirm, then lets you pick the file. A restore **adds and updates; it never deletes**. Entries from the file that aren't here yet are added, entries that already exist are updated to match the file, and anything here that isn't in the file stays. An exercise that only exists in the file joins one of yours with the same name and type. Your Apple Health import is replaced only if the backup's import is newer. Restoring the same file twice adds nothing the second time. The page then says how many new entries were added. If the file isn't a Strain backup or is damaged, nothing changes and the page says why.

A backup from the web page restores in the iPhone app (Settings → Restore from backup), and an iPhone app backup restores here. The iPhone app ignores the web page's Apple Health import and typed health numbers.

**Other exports.** **Export sets (CSV)** gives one row per set for a spreadsheet, with its type (`normal`, `warmup`, `drop` or `failure`) in the last column. **Export food log (CSV)** gives one row per food: date, meal, food, grams, kcal, protein, carbs, fat and mL (drinks fill in mL instead of grams). Energy is always in kcal, and anything you didn't enter is left empty. **Export sleep nights (CSV)** and **Export Apple Health workouts (CSV)** export those parts of your import.

---

## Using Strain offline and on your phone

Once you've opened the page over the internet, it keeps a copy of itself so it opens and works without a connection. The food database is kept the first time **Add food** loads it.

Each open copy of Strain, in a browser tab or on your home screen, checks for a new version when you come back to it and every 30 minutes. If there is one, a small bar at the top says "Strain was updated." with **Reload**. Nothing changes until you tap it, so finish and save what you're typing first; everything you've saved stays as it is. The version you're on is at the bottom of Settings.

On an iPhone, when the page isn't running from your home screen, an **Open iPhone app** link at the top opens the native app if you have it installed.
