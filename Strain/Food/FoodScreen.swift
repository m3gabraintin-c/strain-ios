import SwiftData
import SwiftUI
import StrainCore

/// The Food tab: a calorie tracker with Today, History and Progress views (web: renderFood in app.js).
struct FoodScreen: View {
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage("foodView") private var view = "today"
    @AppStorage(FoodPrefs.energyUnit) private var energyUnit = "kcal"           // redraws when these change
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue
    @Environment(\.scenePhase) private var scenePhase
    @State private var nav = AppNavigator.shared
    @State private var showSettings = false

    /// Today unless another day was picked. Picking today goes back to following the date.
    private var day: Binding<String> {
        Binding(get: { nav.foodDay ?? Calendar.autoupdatingCurrent.dayKey() },
                set: { nav.foodDay = $0 == Calendar.autoupdatingCurrent.dayKey() ? nil : $0 })
    }

    var body: some View {
        let _ = scenePhase   // redraws when the app comes back, perhaps on a new day
        NavigationStack {
            CardPage {
                if startWeightKg == 0 {
                    FoodSetupCard()
                } else {
                    Picker("Show", selection: $view) {
                        Text("Today").tag("today")
                        Text("History").tag("history")
                        Text("Progress").tag("progress")
                    }
                    .pickerStyle(.segmented)
                    switch view {
                    case "history": FoodHistoryView { day.wrappedValue = $0; view = "today" }
                    case "progress": FoodProgressView()
                    default: FoodTodayView(day: day)
                    }
                }
            }
            .navigationTitle("Food")
            .scrollDismissesKeyboard(.immediately)
            .toolbar {
                if startWeightKg > 0 {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Food settings", systemImage: "slider.horizontal.3") { showSettings = true }
                    }
                }
            }
            .sheet(isPresented: $showSettings) { FoodSettingsView() }
        }
    }
}

// MARK: - First use

/// Asks for weight and height once (web: foodSetup). Change them later in Food settings.
struct FoodSetupCard: View {
    @Environment(\.modelContext) private var context
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage(FoodPrefs.heightCm) private var heightCm = 0.0
    @AppStorage(FoodPrefs.setAt) private var setAt = 0.0
    @State private var form = ProfileForm()

    var body: some View {
        Card {
            CardHeader(title: "Set up food tracking", symbol: "fork.knife", color: Theme.energy)
            Text("First, your weight and height. Strain asks only once; you can change them any time in Food settings.")
                .font(.subheadline)
            ProfileFields(form: $form)
            Caption("Your weight starts your weight trend, and with your height gives your body mass index (BMI). Both stay on this iPhone.")
            Button {
                guard let p = form.validated() else { return }
                startWeightKg = p.weightKg
                heightCm = p.heightCm
                setAt = Date.now.timeIntervalSinceReferenceDate
                let today = Calendar.autoupdatingCurrent.dayKey()
                if (try? context.fetchCount(FetchDescriptor<WeighIn>(predicate: #Predicate { $0.day == today }))) == 0 {
                    context.insert(WeighIn(day: today, kg: p.weightKg))
                    try? context.save()
                }
            } label: {
                Text("Save and start").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
        }
    }
}

/// Weight and height as typed, in the chosen unit (kg with cm, lb with feet and inches).
struct ProfileForm {
    var weight = ""
    var cm = ""
    var feet = ""
    var inches = ""
    var problem: String?

    init() {}
    init(weightKg: Double, heightCm: Double) {
        let u = WeightUnit.current
        weight = u.value(weightKg).formatted(.number.precision(.fractionLength(0...1)).grouping(.never))
        cm = String(Int(heightCm.rounded()))
        let totalIn = Int((heightCm / 2.54).rounded())
        (feet, inches) = (String(totalIn / 12), String(totalIn % 12))
    }

    static func number(_ s: String) -> Double? {
        Double(s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
    }

    /// Weight in kg and height in cm, or nil after setting `problem`.
    mutating func validated() -> (weightKg: Double, heightCm: Double)? {
        let u = WeightUnit.current
        let weightKg = Self.number(weight).map(u.kg)
        let heightCm: Double?
        if u == .lb {
            let inch = inches.trimmingCharacters(in: .whitespaces).isEmpty ? 0 : Self.number(inches)
            heightCm = (Self.number(feet), inch).0.flatMap { ft in inch.flatMap { (0..<12).contains($0) ? (ft * 12 + $0) * 2.54 : nil } }
        } else {
            heightCm = Self.number(cm)
        }
        switch FoodMath.check(weightKg: weightKg, heightCm: heightCm) {
        case nil:
            problem = nil
            return (weightKg!, heightCm!)
        case .weight:
            let r = FoodMath.weightRangeKg
            problem = "Enter your weight as a number between \(Int(u.value(r.lowerBound).rounded())) and \(Int(u.value(r.upperBound).rounded())) \(u.rawValue)."
        case .height:
            let r = FoodMath.heightRangeCm
            problem = "Enter your height\(u == .lb ? " in feet and inches" : " in cm"), between \(heightText(r.lowerBound)) and \(heightText(r.upperBound))."
        }
        return nil
    }
}

/// "178 cm", or "5 ft 10 in" when weights are in pounds.
func heightText(_ cm: Double) -> String {
    guard WeightUnit.current == .lb else { return "\(Int(cm.rounded())) cm" }
    let inch = Int((cm / 2.54).rounded())
    return "\(inch / 12) ft \(inch % 12) in"
}

struct ProfileFields: View {
    @Binding var form: ProfileForm
    private var unit: WeightUnit { .current }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            LabeledField("Weight (\(unit.rawValue))") { TextField("e.g. \(unit == .kg ? "70" : "155")", text: $form.weight).keyboardType(.decimalPad) }
            if unit == .lb {
                HStack {
                    LabeledField("Height (feet)") { TextField("5", text: $form.feet).keyboardType(.numberPad) }
                    LabeledField("and inches") { TextField("10", text: $form.inches).keyboardType(.decimalPad) }
                }
            } else {
                LabeledField("Height (cm)") { TextField("e.g. 175", text: $form.cm).keyboardType(.decimalPad) }
            }
            if let p = form.problem {
                Text(p).font(.footnote).foregroundStyle(Theme.low)
                    .accessibilityAddTraits(.updatesFrequently)
            }
        }
        .onChange(of: form.problem) { _, p in if let p { AccessibilityNotification.Announcement(p).post() } }
    }
}

/// A small label above a rounded text field, as on the web version.
struct LabeledField<Field: View>: View {
    let title: String
    @ViewBuilder var field: Field
    init(_ title: String, @ViewBuilder field: () -> Field) { self.title = title; self.field = field() }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            field
                .padding(10)
                .background(Theme.canvas, in: .rect(cornerRadius: 10, style: .continuous))
                .accessibilityLabel(title)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Today

struct FoodTodayView: View {
    @Binding var day: String
    @Environment(HealthModel.self) private var health
    @Environment(\.modelContext) private var context
    @Environment(UndoCenter.self) private var undo
    @Query private var allEntries: [FoodEntry]
    @Query private var burns: [BurnEntry]
    @Query private var weighIns: [WeighIn]
    @AppStorage(FoodPrefs.targetKcal) private var targetKcal = 0.0
    @AppStorage(FoodPrefs.exerciseInBudget) private var exerciseInBudget = false
    @State private var adding: AddRequest?
    @State private var copying: AddRequest?
    @State private var editing: FoodEntry?
    @State private var showTargets = false

    private var calendar: Calendar { .autoupdatingCurrent }
    private var today: String { calendar.dayKey() }

    var body: some View {
        let entries = allEntries.filter { $0.day == day }.sorted { $0.createdAt < $1.createdAt }
        let eaten = entries.reduce(0) { $0 + $1.kcal }
        let workouts = healthWorkouts(on: day)
        let myBurns = burns.filter { $0.day == day }.sorted { $0.createdAt < $1.createdAt }
        let exercise = myBurns.reduce(0) { $0 + $1.kcal } + workouts.reduce(0) { $0 + ($1.energyKcal ?? 0) }
        let target = targetKcal > 0 ? targetKcal : FoodPrefs.placeholder.kcal
        let budget = target + (exerciseInBudget ? exercise : 0)
        let left = FoodMath.remaining(targetKcal: target, eatenKcal: eaten, exerciseKcal: exercise, exerciseInBudget: exerciseInBudget)

        dayBar
        Card {
            VStack(spacing: 8) {
                Ring(progress: min(1, eaten / budget), color: left >= 0 ? Theme.energy : Theme.low, lineWidth: 12) {
                    VStack(spacing: 0) {
                        Text(FoodPrefs.number(abs(left))).font(.largeTitle.bold()).monospacedDigit()
                        Text("\(FoodPrefs.unitName) \(left >= 0 ? "left" : "over")").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                .frame(width: 190, height: 190)
                .accessibilityElement(children: .combine)
                Text("\(entries.isEmpty ? "Nothing logged yet" : left >= 0 ? "On track" : "Over by \(FoodPrefs.text(-left))") · \(FoodPrefs.number(eaten)) of \(FoodPrefs.text(budget)) eaten")
                    .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            HStack(spacing: 8) {
                ForEach(Macro.allCases) { m in
                    let target = UserDefaults.standard.double(forKey: m.targetKey)
                    StatTile(title: m.label, value: "\(Int(entries.reduce(0) { $0 + (m.of($1) ?? 0) }.rounded())) g",
                             detail: "of \(Int((target > 0 ? target : m.placeholder).rounded())) g")
                }
            }
            if exerciseInBudget, exercise > 0 { Caption("Your budget includes \(FoodPrefs.text(exercise)) of exercise.") }
            if targetKcal == 0 {
                Button { showTargets = true } label: {
                    HStack {
                        VStack(alignment: .leading) {
                            Text("Set your daily targets").font(.subheadline.bold())
                            Text("Using \(FoodPrefs.text(FoodPrefs.placeholder.kcal)) for now").font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        Text("Meals · \(FoodPrefs.text(eaten))")
            .font(.headline).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
            .accessibilityAddTraits(.isHeader)
        ForEach(Meal.allCases) { meal in mealCard(meal, entries.filter { $0.meal == meal }) }
        ExerciseCard(day: day, workouts: workouts, burns: myBurns, total: exercise)
        WeightCard(day: day, weighIn: weighIns.first { $0.day == day })
            .sheet(item: $adding) { AddFoodSheet(request: $0) }
            .sheet(item: $copying) { MealCopySheet(request: $0, source: copySource($0)) }
            .sheet(item: $editing) { e in EditEntrySheet(entry: e) }
            .sheet(isPresented: $showTargets) { NavigationStack { TargetsForm() } }
    }

    private var dayBar: some View {
        HStack {
            Button("Previous day", systemImage: "chevron.left") { shift(-1) }
            Spacer()
            Text(day == today ? "Today" : day == shifted(today, -1) ? "Yesterday" : calendar.date(fromKey: day).map(dayText) ?? day)
                .font(.headline)
                .accessibilityAddTraits(.updatesFrequently)
            Spacer()
            Button("Next day", systemImage: "chevron.right") { shift(1) }
                .disabled(day >= today)
        }
        .labelStyle(.iconOnly)
        .buttonStyle(.bordered)
        .buttonBorderShape(.circle)
    }

    private func shifted(_ key: String, _ n: Int) -> String {
        FoodMath.dayNumber(key).map { FoodMath.dayKey($0 + n) } ?? key
    }
    private func shift(_ n: Int) { day = min(shifted(day, n), today) }

    private func healthWorkouts(on day: String) -> [WorkoutSummary] {
        guard health.snapshot?.isSample != true else { return [] }
        return (health.snapshot?.workouts ?? []).filter { calendar.dayKey($0.start) == day }
    }

    private func mealCard(_ meal: Meal, _ items: [FoodEntry]) -> some View {
        Card {
            CardHeader(title: meal.label, symbol: meal.symbol, color: Theme.energy,
                       trailing: items.isEmpty ? nil : FoodPrefs.text(items.reduce(0) { $0 + $1.kcal }))
            if items.isEmpty {
                Caption("Nothing logged yet")
            } else {
                ForEach(items) { e in
                    Button { editing = e } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(e.name).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                                if let p = e.portionText { Text(p).font(.caption).foregroundStyle(.secondary) }
                            }
                            Spacer()
                            Text(FoodPrefs.text(e.kcal)).font(.subheadline).monospacedDigit()
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Edit")
                }
            }
            HStack {
                Button { adding = AddRequest(meal: meal, day: day) } label: {
                    Label("Add", systemImage: "plus").frame(maxWidth: .infinity)
                }
                .accessibilityLabel("Add to \(meal.label)")
                copyMenu(meal)
            }
            .buttonStyle(.bordered)
        }
    }

    private func copyMenu(_ meal: Meal) -> some View {
        let before = allEntries.filter { $0.day == shifted(day, -1) && $0.meal == meal }
        return Menu {
            Button(day == today ? "Copy from yesterday" : "Copy from the day before", systemImage: "clock.arrow.circlepath") {
                MealCopy.addWithUndo(before, to: day, meal: meal, in: context, undo: undo)
            }
            .disabled(before.isEmpty)
            Button("Copy from a date", systemImage: "calendar") { copying = AddRequest(meal: meal, day: day) }
        } label: {
            Label("Copy", systemImage: "doc.on.doc").frame(maxWidth: .infinity)
        }
        .accessibilityLabel("Copy to \(meal.label)")
    }

    private func copySource(_ request: AddRequest) -> String {
        let days = Set(allEntries.filter { $0.meal == request.meal }.map(\.day))
        return FoodMath.copySource(days, for: request.day, today: today) ?? shifted(request.day, -1)
    }
}

struct AddRequest: Identifiable {
    let id = UUID()
    var meal: Meal
    var day: String
}

struct ExerciseCard: View {
    let day: String
    let workouts: [WorkoutSummary]
    let burns: [BurnEntry]
    let total: Double
    @AppStorage(FoodPrefs.exerciseInBudget) private var exerciseInBudget = false
    @State private var editing: BurnEntry?
    @State private var adding = false

    var body: some View {
        Card {
            CardHeader(title: "Exercise", symbol: "figure.run", color: Theme.recovery, trailing: total > 0 ? FoodPrefs.text(total) : nil)
            if workouts.isEmpty && burns.isEmpty { Caption("Nothing logged yet") }
            ForEach(workouts) { w in
                row(w.name, "\(durationText(w.duration)) · from Apple Health", w.energyKcal)
            }
            ForEach(burns) { b in
                Button { editing = b } label: { row(b.name, b.minutes.map { durationText($0 * 60) }, b.kcal) }
                    .buttonStyle(.plain)
            }
            Caption(exerciseInBudget ? "Added to your budget. Change this in Food settings." : "Separate from your budget. Change this in Food settings.")
            Button { adding = true } label: { Label("Log exercise", systemImage: "plus").frame(maxWidth: .infinity) }
                .buttonStyle(.bordered)
        }
        .sheet(isPresented: $adding) { NavigationStack { BurnForm(day: day, burn: nil) } }
        .sheet(item: $editing) { b in NavigationStack { BurnForm(day: day, burn: b) } }
    }

    private func row(_ name: String, _ detail: String?, _ kcal: Double?) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(name).font(.subheadline.weight(.semibold))
                if let detail { Text(detail).font(.caption).foregroundStyle(.secondary) }
            }
            Spacer()
            Text(kcal.map(FoodPrefs.text) ?? "—").font(.subheadline).monospacedDigit()
        }
        .contentShape(.rect)
    }
}

struct WeightCard: View {
    let day: String
    let weighIn: WeighIn?
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue
    @State private var editing = false

    var body: some View {
        Card {
            CardHeader(title: "Weight", symbol: "scalemass.fill", color: Theme.rest, trailing: weighIn.map { WeightUnit.current.text($0.kg) })
            Caption(weighIn == nil ? "No weigh-in. Weighing in most mornings gives a steady trend."
                    : "Weighed in \(day == Calendar.autoupdatingCurrent.dayKey() ? "today" : Calendar.autoupdatingCurrent.date(fromKey: day).map(dayText) ?? day).")
            Button { editing = true } label: { Text(weighIn == nil ? "Log weight" : "Change weight").frame(maxWidth: .infinity) }
                .buttonStyle(.bordered)
        }
        .sheet(isPresented: $editing) { NavigationStack { WeighInForm(day: day) } }
    }
}
