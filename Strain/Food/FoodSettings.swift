import SwiftData
import SwiftUI
import StrainCore

/// Profile, targets, preferences and My Foods (web: foodSettings).
struct FoodSettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \SavedFood.name) private var myFoods: [SavedFood]
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage(FoodPrefs.heightCm) private var heightCm = 0.0
    @AppStorage(FoodPrefs.targetKcal) private var targetKcal = 0.0
    @AppStorage(FoodPrefs.energyUnit) private var energyUnit = "kcal"
    @AppStorage(FoodPrefs.exerciseInBudget) private var exerciseInBudget = false

    var body: some View {
        NavigationStack {
            Form {
                Section("You") {
                    LabeledContent("Starting weight", value: WeightUnit.current.text(startWeightKg))
                    LabeledContent("Height", value: heightText(heightCm))
                    NavigationLink("Change weight and height") { ProfileEditForm() }
                }
                Section {
                    NavigationLink { TargetsForm() } label: {
                        LabeledContent("Daily targets", value: targetKcal > 0 ? FoodPrefs.text(targetKcal) : "Not set")
                    }
                } footer: {
                    if targetKcal == 0 { Text("Using \(FoodPrefs.text(FoodPrefs.placeholder.kcal)) and 120 g protein, 220 g carbs, 65 g fat for now.") }
                }
                Section {
                    Picker("Energy unit", selection: $energyUnit) { Text("kcal").tag("kcal"); Text("kJ").tag("kJ") }
                    Toggle("Add exercise to budget", isOn: $exerciseInBudget)
                } header: {
                    Text("Preferences")
                } footer: {
                    Text(exerciseInBudget ? "On: exercise adds to what you can eat." : "Off: exercise is shown separately.")
                }
                Section("My Foods") {
                    if myFoods.isEmpty { Text("Foods you create from labels appear here.").foregroundStyle(.secondary) }
                    ForEach(myFoods) { f in
                        NavigationLink {
                            SavedFoodForm(food: f)
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(f.name)
                                Text("\(FoodPrefs.text(f.kcal)) per 100 \(f.unit == "ml" ? "mL" : "g")\(f.barcode == nil ? "" : " · barcode")")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    NavigationLink("New food") { SavedFoodForm(food: nil) }
                }
                Section {
                    Text("Food entries, My Foods, exercise, weigh-ins and these settings are part of Strain's backup (Settings → Export full backup).")
                    Text(FoodDatabase.credit)
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            .navigationTitle("Food settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}

/// Saving a food from settings returns to the list.
private struct SavedFoodForm: View {
    let food: SavedFood?
    @Environment(\.dismiss) private var dismiss
    var body: some View { FoodEditorForm(food: food, barcode: nil) { _ in dismiss() } }
}

struct ProfileEditForm: View {
    @Environment(\.dismiss) private var dismiss
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage(FoodPrefs.heightCm) private var heightCm = 0.0
    @State private var form = ProfileForm()

    var body: some View {
        Form {
            Section {
                ProfileFields(form: $form)
            } footer: {
                Text("This is your starting weight. Log weigh-ins on the Food tab to follow your trend.")
            }
            Button("Save") {
                guard let p = form.validated() else { return }
                (startWeightKg, heightCm) = (p.weightKg, p.heightCm)
                dismiss()
            }
            .bold()
        }
        .navigationTitle("Weight and height")
        .onAppear { form = ProfileForm(weightKg: startWeightKg, heightCm: heightCm) }
    }
}

struct TargetsForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var energy = ""
    @State private var macros: [Macro: String] = [:]
    @State private var problem: String?

    var body: some View {
        Form {
            Section {
                HStack {
                    Text("Energy")
                    TextField("not set", text: $energy).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                    Text(FoodPrefs.unitName).foregroundStyle(.secondary)
                }
                ForEach(Macro.allCases) { m in
                    HStack {
                        Text(m.label)
                        TextField("not set", text: Binding(get: { macros[m] ?? "" }, set: { macros[m] = $0 }))
                            .keyboardType(.numberPad).multilineTextAlignment(.trailing)
                        Text("g").foregroundStyle(.secondary)
                    }
                }
            } footer: {
                Text("Type the numbers you want to aim for each day. Leave one empty to leave it unset.")
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.low) }
            Button("Save") { save() }.bold()
        }
        .navigationTitle("Daily targets")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        .onAppear {
            let d = UserDefaults.standard, kcal = d.double(forKey: FoodPrefs.targetKcal)
            energy = kcal > 0 ? FoodPrefs.number(kcal).filter(\.isNumber) : ""
            for m in Macro.allCases { let v = d.double(forKey: m.targetKey); macros[m] = v > 0 ? String(Int(v.rounded())) : "" }
        }
    }

    private func save() {
        let num = { (s: String) -> Double? in s.trimmingCharacters(in: .whitespaces).isEmpty ? nil : ProfileForm.number(s) ?? -1 }
        let kcal = num(energy).map { FoodPrefs.kcal(fromTyped: $0) }
        let values = Macro.allCases.map { ($0, num(macros[$0] ?? "")) }
        guard kcal.map({ (800...8000).contains($0) }) ?? true, values.allSatisfy({ $0.1.map { (0...1000).contains($0) } ?? true }) else {
            problem = "Energy must be between 800 and 8,000 kcal (3,350 to 33,500 kJ), and each of protein, carbs and fat at most 1,000 g."
            return
        }
        let d = UserDefaults.standard
        d.set(kcal ?? 0, forKey: FoodPrefs.targetKcal)
        for (m, v) in values { d.set(v ?? 0, forKey: m.targetKey) }
        dismiss()
    }
}

struct WeighInForm: View {
    let day: String
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(UndoCenter.self) private var undo
    @Query private var weighIns: [WeighIn]
    @State private var text = ""
    @State private var problem: String?

    private var existing: WeighIn? { weighIns.first { $0.day == day } }

    var body: some View {
        let unit = WeightUnit.current
        Form {
            Section {
                HStack {
                    TextField("Weight", text: $text).keyboardType(.decimalPad)
                    Text(unit.rawValue).foregroundStyle(.secondary)
                }
            } header: {
                Text("Weight on \(Calendar.autoupdatingCurrent.date(fromKey: day).map(dayText) ?? day)")
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.low) }
            Button("Save") {
                let r = FoodMath.weightRangeKg
                guard let kg = ProfileForm.number(text).map(unit.kg), r.contains(kg) else {
                    problem = "Enter a number between \(Int(unit.value(r.lowerBound).rounded())) and \(Int(unit.value(r.upperBound).rounded())) \(unit.rawValue)."
                    return
                }
                if let existing { existing.kg = kg } else { context.insert(WeighIn(day: day, kg: kg)) }
                try? context.save()
                dismiss()
            }
            .bold()
            if let existing {
                Button("Delete", role: .destructive) {
                    let (d, kg) = (existing.day, existing.kg)
                    context.delete(existing); try? context.save()
                    undo.offer("Weigh-in deleted") { context.insert(WeighIn(day: d, kg: kg)); try? context.save() }
                    dismiss()
                }
            }
        }
        .navigationTitle("Weight")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        .onAppear { if let existing { text = unit.number(existing.kg) } }
    }
}

struct BurnForm: View {
    let day: String
    let burn: BurnEntry?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(UndoCenter.self) private var undo
    @State private var name = ""
    @State private var energy = ""
    @State private var minutes = ""
    @State private var problem: String?

    var body: some View {
        Form {
            Section {
                TextField("What, e.g. Swim", text: $name)
                HStack {
                    TextField("Energy burned", text: $energy).keyboardType(.numberPad)
                    Text(FoodPrefs.unitName).foregroundStyle(.secondary)
                }
                HStack {
                    TextField("Minutes (optional)", text: $minutes).keyboardType(.numberPad)
                    Text("min").foregroundStyle(.secondary)
                }
            } footer: {
                Text("Use the number from your watch or the machine. Workouts in Apple Health are listed already; don't add them twice.")
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.low) }
            Button(burn == nil ? "Log exercise" : "Save") { save() }.bold()
            if let burn {
                Button("Delete", role: .destructive) {
                    let (id, d, n, k, m, c) = (burn.id, burn.day, burn.name, burn.kcal, burn.minutes, burn.createdAt)
                    context.delete(burn); try? context.save()
                    undo.offer("Deleted \(n)") { context.insert(BurnEntry(id: id, day: d, name: n, kcal: k, minutes: m, createdAt: c)); try? context.save() }
                    dismiss()
                }
            }
        }
        .navigationTitle("Exercise")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        .onAppear {
            guard let burn else { return }
            name = burn.name
            energy = FoodPrefs.number(burn.kcal).filter(\.isNumber)
            minutes = burn.minutes.map { String(Int($0.rounded())) } ?? ""
        }
    }

    private func save() {
        let kcal = ProfileForm.number(energy).map { FoodPrefs.kcal(fromTyped: $0) }
        let mins = minutes.trimmingCharacters(in: .whitespaces).isEmpty ? nil : ProfileForm.number(minutes) ?? -1
        let n = name.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty, let kcal, kcal > 0, kcal <= 5000, mins.map({ $0 > 0 && $0 <= 1440 }) ?? true else {
            problem = "Give it a name and the energy burned (up to 5,000 kcal); minutes, if you add them, between 1 and 1,440."
            return
        }
        let b = burn ?? {
            let new = BurnEntry(day: day, name: n, kcal: kcal)
            context.insert(new)
            return new
        }()
        (b.name, b.kcal, b.minutes) = (n, kcal, mins)
        try? context.save()
        dismiss()
    }
}
