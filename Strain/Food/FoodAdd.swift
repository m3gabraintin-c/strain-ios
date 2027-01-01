import SwiftData
import SwiftUI
import StrainCore
import VisionKit

/// Search the food database and My Foods, or quick add, create a food or scan a barcode (web: addSheet).
struct AddFoodSheet: View {
    let request: AddRequest
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \SavedFood.name) private var myFoods: [SavedFood]
    @Query(sort: \FoodEntry.createdAt, order: .reverse) private var entries: [FoodEntry]
    @State private var meal: Meal
    @State private var search = ""
    @State private var filter = "all"
    @State private var path: [Route] = []
    @State private var favourites = UserDefaults.standard.stringArray(forKey: FoodPrefs.favourites) ?? []

    enum Route: Hashable { case amount(FoodChoice), quickAdd, create(barcode: String?), scan }

    init(request: AddRequest) {
        self.request = request
        _meal = State(initialValue: request.meal)
    }

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    Picker("Meal", selection: $meal) { ForEach(Meal.allCases) { Text($0.label).tag($0) } }
                        .pickerStyle(.segmented)
                    Picker("Search in", selection: $filter) {
                        Text("All").tag("all"); Text("My Foods").tag("mine"); Text("Database").tag("db")
                    }
                    .pickerStyle(.segmented)
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                results
            }
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search foods")
            .autocorrectionDisabled()
            .navigationTitle("Add to \(meal.label.lowercased())")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .scrollDismissesKeyboard(.immediately)
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .amount(let c): AmountForm(choice: c, entry: nil, last: entries.first { $0.foodKey == c.key && $0.per100 != nil && ($0.qty ?? 0) > 0 }, meal: meal, day: request.day) { dismiss() }
                case .quickAdd: QuickAddForm(entry: nil, meal: meal, day: request.day) { dismiss() }
                case .create(let code):
                    FoodEditorForm(food: nil, barcode: code) { saved in path = [.amount(FoodChoice(saved))] }
                case .scan:
                    ScanView { code in
                        if let f = myFoods.first(where: { $0.barcode == code }) { path = [.amount(FoodChoice(f))] } else { path = [.create(barcode: code)] }
                    }
                }
            }
        }
    }

    @ViewBuilder private var results: some View {
        let words = search.trimmingCharacters(in: .whitespaces)
        let actions = Section {
            NavigationLink(value: Route.quickAdd) { action("Quick add", "Just an energy number", "bolt.fill") }
            NavigationLink(value: Route.create(barcode: nil)) { action("Create a food", "From a label, saved to My Foods", "square.and.pencil") }
            NavigationLink(value: Route.scan) { action("Scan a barcode", "Finds foods you've saved with their barcode", "barcode.viewfinder") }
        }
        if words.isEmpty {
            switch filter {
            case "db":
                Section {
                    Text("Search \(FoodDatabase.shared.foods.count.formatted()) foods from the Australian Food Composition Database. Values are per 100 g, or per 100 mL for drinks.")
                    Text(FoodDatabase.credit).font(.caption).foregroundStyle(.secondary)
                }
            case "mine":
                actions
                Section("My Foods") {
                    if myFoods.isEmpty { Text("No saved foods yet. Create one from a nutrition label.").foregroundStyle(.secondary) }
                    ForEach(myFoods) { row(FoodChoice($0)) }
                }
            default:
                let logged = entries.filter { $0.per100 != nil }
                let quick = FoodMath.quickFoods(logged: logged.map(\.foodKey), favourites: favourites)
                section("Favourites", quick.favourites, logged)
                section("Recent", quick.recent, logged)
                actions
                section("Frequent", quick.frequent, logged)
            }
        } else {
            let lower = words.lowercased().split(separator: " ")
            let mine = filter == "db" ? [] : myFoods.filter { f in lower.allSatisfy { f.name.lowercased().contains($0) } }
            let db = filter == "mine" ? [] : FoodDatabase.shared.search(words)
            if !mine.isEmpty { Section("My Foods") { ForEach(mine) { row(FoodChoice($0)) } } }
            if !db.isEmpty { Section("Database") { ForEach(db) { row($0) } } }
            if mine.isEmpty && db.isEmpty {
                Section { Text("No foods match \"\(words)\".").foregroundStyle(.secondary) }
                actions
            }
        }
    }

    @ViewBuilder private func section(_ title: LocalizedStringKey, _ keys: [String], _ logged: [FoodEntry]) -> some View {
        let choices = keys.compactMap { FoodChoice(key: $0, logged: logged, myFoods: myFoods) }
        if !choices.isEmpty { Section(title) { ForEach(choices) { row($0) } } }
    }

    private func row(_ c: FoodChoice) -> some View {
        HStack(spacing: 4) {
            star(c)
            NavigationLink(value: Route.amount(c)) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.name).font(.subheadline.weight(.semibold))
                    Text("\(FoodPrefs.text(c.per100.kcal)) per 100 \(c.unitLabel)").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }

    private func star(_ c: FoodChoice) -> some View {
        let on = favourites.contains(c.key)
        return Button {
            if on { favourites.removeAll { $0 == c.key } } else { favourites.append(c.key) }
            UserDefaults.standard.set(favourites, forKey: FoodPrefs.favourites)
        } label: {
            Image(systemName: on ? "star.fill" : "star").foregroundStyle(Theme.energy).frame(minWidth: 44, minHeight: 44)
        }
        .buttonStyle(.borderless)   // so the star and the rest of the row are separate taps
        .accessibilityLabel(on ? "Remove \(c.name) from favourites" : "Add \(c.name) to favourites")
    }

    private func action(_ title: String, _ detail: String, _ symbol: String) -> some View {
        HStack(spacing: 12) {
            IconChip(symbol: symbol, color: Theme.energy)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.semibold))
                Text(detail).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

/// Edits a logged entry: the amount form for foods, the quick add form for plain numbers.
struct EditEntrySheet: View {
    let entry: FoodEntry
    @Environment(\.dismiss) private var dismiss
    @Query private var myFoods: [SavedFood]

    var body: some View {
        NavigationStack {
            Group {
                if let c = FoodChoice(entry, myFoods: myFoods) {
                    AmountForm(choice: c, entry: entry, meal: entry.meal, day: entry.day) { dismiss() }
                } else {
                    QuickAddForm(entry: entry, meal: entry.meal, day: entry.day) { dismiss() }
                }
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
    }
}

/// How much of a food: one of its portions, or plain grams / millilitres (web: amountSheet).
struct AmountForm: View {
    let choice: FoodChoice
    let entry: FoodEntry?
    /// Where the amount starts: the entry being edited, or the last time this food was logged.
    private let start: FoodEntry?
    let day: String
    let done: () -> Void
    @Environment(\.modelContext) private var context
    @Environment(UndoCenter.self) private var undo
    @State private var meal: Meal
    @State private var portion: String      // "" for plain grams or millilitres
    @State private var qty: String

    init(choice: FoodChoice, entry: FoodEntry?, last: FoodEntry? = nil, meal: Meal, day: String, done: @escaping () -> Void) {
        (self.choice, self.entry, self.start, self.day, self.done) = (choice, entry, entry ?? last, day, done)
        _meal = State(initialValue: meal)
        let first = choice.portions.first { $0.label.range(of: #"\bmedium\b"#, options: .regularExpression) != nil } ?? choice.portions.first
        let label = start.map { $0.portion ?? "" } ?? first?.label ?? ""
        _portion = State(initialValue: label)
        _qty = State(initialValue: start?.qty.map { $0.formatted(.number.precision(.fractionLength(0...2)).grouping(.never)) } ?? (label.isEmpty ? "100" : "1"))
    }

    private var options: [FoodChoice.Portion] {
        var out = [FoodChoice.Portion(label: "", amount: 1)] + choice.portions
        if let e = start, let p = e.portion, let a = e.portionAmount, !out.contains(where: { $0.label == p }) { out.append(.init(label: p, amount: a)) }
        return out
    }
    private var perPortion: Double { options.first { $0.label == portion }?.amount ?? 1 }
    private var quantity: Double? { ProfileForm.number(qty).flatMap { $0 > 0 ? $0 : nil } }
    private static let maxAmount = 10_000.0
    private var amount: Double? { quantity.map { $0 * perPortion } }

    var body: some View {
        Form {
            Section {
                HStack {
                    Text("Amount")
                    TextField("Amount", text: $qty).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                        .accessibilityLabel("Amount")
                }
                Picker("Measure", selection: $portion) {
                    ForEach(options, id: \.label) { o in
                        Text(o.label.isEmpty ? choice.unitLabel : "\(o.label) (\(Int(o.amount.rounded())) \(choice.unitLabel))").tag(o.label)
                    }
                }
                .pickerStyle(.navigationLink)
                .onChange(of: portion) { old, new in
                    // A portion means one of it; switching to grams keeps the weight you had.
                    let was = options.first { $0.label == old }?.amount ?? 1
                    qty = new.isEmpty ? String(Int(min((quantity ?? 1) * was, 1_000_000).rounded())) : "1"
                }
            } footer: {
                Text("\(FoodPrefs.text(choice.per100.kcal)) per 100 \(choice.unitLabel)\(choice.source?.hasPrefix("afcd:") == true ? " · Australian Food Composition Database" : "")")
            }
            Section {
                if let a = amount, a > Self.maxAmount {
                    Text("Enter at most 10,000 \(choice.unitLabel).").foregroundStyle(Theme.low)
                } else if let a = amount {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(FoodPrefs.text(FoodMath.scaled(choice.per100.kcal, amount: a))).font(.title2.bold()).monospacedDigit()
                        Text("\(Int(a.rounded()).formatted()) \(choice.unitLabel) · " + Macro.allCases.map { m in
                            "\(m.label.lowercased()) " + (m.of(choice.per100).map { "\(Int(FoodMath.scaled($0, amount: a).rounded())) g" } ?? "—")
                        }.joined(separator: " · "))
                        .font(.footnote).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                } else {
                    Text("Enter an amount above 0.").foregroundStyle(.secondary)
                }
                Picker("Meal", selection: $meal) { ForEach(Meal.allCases) { Text($0.label).tag($0) } }
                    .pickerStyle(.segmented)
            }
            Section {
                Button(entry == nil ? "Add to \(meal.label.lowercased())" : "Save") { save() }
                    .bold()
                    .disabled(amount.map { $0 > Self.maxAmount } ?? true)
                if let entry {
                    Button("Delete", role: .destructive) {
                        let copy = EntryCopy(entry)
                        context.delete(entry); try? context.save()
                        undo.offer("Deleted \(copy.name)") { copy.restore(into: context) }
                        done()
                    }
                }
            }
        }
        .navigationTitle(choice.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func save() {
        guard let q = quantity, let a = amount, a <= Self.maxAmount else { return }
        let e = entry ?? {
            let new = FoodEntry(day: day, meal: meal, name: choice.name, kcal: 0)
            context.insert(new)
            return new
        }()
        e.meal = meal
        e.name = choice.name
        e.unit = choice.unit
        e.per100 = choice.per100
        e.qty = q
        e.portion = portion.isEmpty ? nil : portion
        e.portionAmount = perPortion
        e.kcal = FoodMath.scaled(choice.per100.kcal, amount: a)
        e.proteinG = choice.per100.proteinG.map { FoodMath.scaled($0, amount: a) }
        e.carbsG = choice.per100.carbsG.map { FoodMath.scaled($0, amount: a) }
        e.fatG = choice.per100.fatG.map { FoodMath.scaled($0, amount: a) }
        e.source = choice.source
        try? context.save()
        done()
    }
}

/// A deleted entry's values, so Undo can put the same entry back.
struct EntryCopy {
    var id: UUID, day: String, createdAt: Date   // a copy to another day gets its own (MealCopy)
    let meal: Meal, name: String, kcal: Double, proteinG: Double?, carbsG: Double?, fatG: Double?
    let unit: String?, per100: Per100?, qty: Double?, portion: String?, portionAmount: Double?, source: String?

    init(_ e: FoodEntry) {
        (id, day, meal, name, kcal, proteinG, carbsG, fatG) = (e.id, e.day, e.meal, e.name, e.kcal, e.proteinG, e.carbsG, e.fatG)
        (unit, per100, qty, portion, portionAmount, source, createdAt) = (e.unit, e.per100, e.qty, e.portion, e.portionAmount, e.source, e.createdAt)
    }

    func restore(into context: ModelContext) {
        let e = FoodEntry(id: id, day: day, meal: meal, name: name, kcal: kcal, createdAt: createdAt)
        (e.proteinG, e.carbsG, e.fatG, e.unit, e.per100) = (proteinG, carbsG, fatG, unit, per100)
        (e.qty, e.portion, e.portionAmount, e.source) = (qty, portion, portionAmount, source)
        context.insert(e)
        try? context.save()
    }
}

/// An energy number with optional macros, for food without a label (web: quickAddSheet).
struct QuickAddForm: View {
    let entry: FoodEntry?
    let day: String
    let done: () -> Void
    @Environment(\.modelContext) private var context
    @Environment(UndoCenter.self) private var undo
    @State private var meal: Meal
    @State private var energy: String
    @State private var kJ = FoodPrefs.isKJ
    @State private var name: String
    @State private var macros: [Macro: String]
    @State private var problem: String?

    init(entry: FoodEntry?, meal: Meal, day: String, done: @escaping () -> Void) {
        (self.entry, self.day, self.done) = (entry, day, done)
        _meal = State(initialValue: meal)
        _energy = State(initialValue: entry.map { FoodPrefs.number($0.kcal).filter(\.isNumber) } ?? "")
        _name = State(initialValue: entry?.name == "Quick add" ? "" : entry?.name ?? "")
        _macros = State(initialValue: Dictionary(uniqueKeysWithValues: Macro.allCases.map { m in
            (m, entry.flatMap { m.of($0) }.map { $0.formatted(.number.precision(.fractionLength(0...1)).grouping(.never)) } ?? "")
        }))
    }

    var body: some View {
        Form {
            Section {
                HStack {
                    TextField("Energy", text: $energy).keyboardType(.numberPad)
                    Picker("Energy unit", selection: $kJ) { Text("kcal").tag(false); Text("kJ").tag(true) }
                        .pickerStyle(.segmented).frame(width: 120)
                }
                TextField("Name (optional), e.g. Café muffin", text: $name)
            }
            Section("Protein, carbs and fat (optional)") {
                ForEach(Macro.allCases) { m in
                    HStack {
                        Text(m.label)
                        TextField("g", text: Binding(get: { macros[m] ?? "" }, set: { macros[m] = $0 }))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                        Text("g").foregroundStyle(.secondary)
                    }
                }
            }
            Section {
                Picker("Meal", selection: $meal) { ForEach(Meal.allCases) { Text($0.label).tag($0) } }.pickerStyle(.segmented)
                if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.low) }
                Button(entry == nil ? "Log to \(meal.label.lowercased())" : "Save") { save() }.bold()
                if let entry {
                    Button("Delete", role: .destructive) {
                        let copy = EntryCopy(entry)
                        context.delete(entry); try? context.save()
                        undo.offer("Deleted \(copy.name)") { copy.restore(into: context) }
                        done()
                    }
                }
            }
        }
        .navigationTitle("Quick add")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func save() {
        let kcal = ProfileForm.number(energy).map { FoodPrefs.kcal(fromTyped: $0, kJ: kJ) }
        var values: [Macro: Double?] = [:]
        for m in Macro.allCases { values[m] = macros[m].flatMap { $0.trimmingCharacters(in: .whitespaces).isEmpty ? nil : ProfileForm.number($0) ?? -1 } }
        guard let kcal, (0...10_000).contains(kcal), values.values.allSatisfy({ $0.map { (0...1000).contains($0) } ?? true }) else {
            problem = "Enter the energy (up to 10,000 kcal) and, if you like, protein, carbs and fat in grams."
            return
        }
        let e = entry ?? {
            let new = FoodEntry(day: day, meal: meal, name: "", kcal: 0)
            context.insert(new)
            return new
        }()
        e.meal = meal
        e.name = name.trimmingCharacters(in: .whitespaces).isEmpty ? "Quick add" : name.trimmingCharacters(in: .whitespaces)
        e.kcal = kcal
        (e.proteinG, e.carbsG, e.fatG) = (values[.proteinG] ?? nil, values[.carbsG] ?? nil, values[.fatG] ?? nil)
        e.per100 = nil
        (e.qty, e.portion, e.portionAmount, e.unit, e.source) = (nil, nil, nil, nil, nil)
        try? context.save()
        done()
    }
}

/// A food from a nutrition label, saved to My Foods (web: foodEditor).
struct FoodEditorForm: View {
    let food: SavedFood?
    let onSaved: (SavedFood) -> Void
    @Environment(\.modelContext) private var context
    @Environment(UndoCenter.self) private var undo
    @Environment(\.dismiss) private var dismiss
    @Query private var myFoods: [SavedFood]
    @State private var name: String
    @State private var perServing = false
    @State private var unit: String
    @State private var serving: String
    @State private var servingName: String
    @State private var energy: String
    @State private var kJ = FoodPrefs.isKJ
    @State private var macros: [Macro: String]
    @State private var barcode: String
    @State private var problem: String?

    init(food: SavedFood?, barcode: String?, onSaved: @escaping (SavedFood) -> Void) {
        self.food = food
        self.onSaved = onSaved
        let n = { (x: Double?) in x.map { $0.formatted(.number.precision(.fractionLength(0...1)).grouping(.never)) } ?? "" }
        _name = State(initialValue: food?.name ?? "")
        _unit = State(initialValue: food?.unit ?? "g")
        _serving = State(initialValue: n(food?.servingAmount))
        _servingName = State(initialValue: food?.servingName ?? "")
        _energy = State(initialValue: n(food.map { FoodPrefs.isKJ ? $0.kcal * FoodMath.kJPerKcal : $0.kcal }))
        _macros = State(initialValue: Dictionary(uniqueKeysWithValues: Macro.allCases.map { m in (m, n(food.flatMap { m.of($0.per100) })) }))
        _barcode = State(initialValue: food?.barcode ?? barcode ?? "")
    }

    private var u: String { unit == "ml" ? "mL" : "g" }

    var body: some View {
        Form {
            Section { TextField("Name, e.g. Rolled oats", text: $name) }
            Section {
                Picker("Label values are", selection: $perServing) { Text("Per 100 \(u)").tag(false); Text("Per serving").tag(true) }
                Picker("Measured in", selection: $unit) { Text("grams").tag("g"); Text("millilitres").tag("ml") }
                HStack {
                    Text("Serving size")
                    TextField(perServing ? "required" : "optional", text: $serving).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    Text(u).foregroundStyle(.secondary)
                }
                TextField("Serving name (optional): slice, cup", text: $servingName)
            } footer: { Text("A serving size lets you log by serving.") }
            Section {
                HStack {
                    TextField("Energy \(perServing ? "per serving" : "per 100 \(u)")", text: $energy).keyboardType(.decimalPad)
                    Picker("Energy unit", selection: $kJ) { Text("kcal").tag(false); Text("kJ").tag(true) }
                        .pickerStyle(.segmented).frame(width: 120)
                }
                ForEach(Macro.allCases) { m in
                    HStack {
                        Text(m.label)
                        TextField("optional", text: Binding(get: { macros[m] ?? "" }, set: { macros[m] = $0 }))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                        Text("g").foregroundStyle(.secondary)
                    }
                }
            } footer: { Text("Australian labels list kJ. Switch to kJ to type it straight in.") }
            Section("Barcode (optional)") { TextField("Numbers under the barcode", text: $barcode).keyboardType(.numberPad) }
            Section {
                if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.low) }
                Button(food == nil ? "Save food" : "Save") { save() }.bold()
                if let food {
                    Button("Delete", role: .destructive) {
                        let (id, name, unit, per100, s, sn, code, created) = (food.id, food.name, food.unit, food.per100, food.servingAmount, food.servingName, food.barcode, food.createdAt)
                        context.delete(food); try? context.save()
                        undo.offer("Deleted \(name). Meals you logged with it stay.") {
                            context.insert(SavedFood(id: id, name: name, unit: unit, per100: per100, servingAmount: s, servingName: sn, barcode: code, createdAt: created))
                            try? context.save()
                        }
                        dismiss()
                    }
                }
            }
        }
        .navigationTitle(food == nil ? "New food" : food!.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func save() {
        let num = { (s: String) -> Double? in s.trimmingCharacters(in: .whitespaces).isEmpty ? nil : ProfileForm.number(s) ?? -1 }
        let servingAmount = num(serving), typed = num(energy), code = barcode.filter(\.isNumber)
        let scale = perServing ? (servingAmount ?? 0) / 100 : 1
        let typedMacros = Macro.allCases.map { num(macros[$0] ?? "") }
        if name.trimmingCharacters(in: .whitespaces).isEmpty { problem = "Give the food a name." }
        else if let s = servingAmount, !(s > 0 && s <= 5000) { problem = "Serving size must be between 1 and 5,000 \(u)." }
        else if perServing, servingAmount == nil { problem = "Enter the serving size the label values are for." }
        else if !(typed.map { $0 >= 0 && $0 <= (kJ ? 4000 : 1000) * scale } ?? false) { problem = "Enter the energy from the label (at most 1,000 kcal per 100 g)." }
        else if typedMacros.contains(where: { $0.map { !($0 >= 0 && $0 <= 100 * scale) } ?? false }) { problem = "Protein, carbs and fat can't be more than the food itself weighs." }
        else if !code.isEmpty, myFoods.contains(where: { $0.barcode == code && $0.id != food?.id }) { problem = "Another of your foods has this barcode." }
        else { problem = nil }
        guard problem == nil, let typed else { return }
        let toPer100 = { (v: Double?) in v.map { perServing ? $0 / scale : $0 } }
        let per100 = Per100(kcal: toPer100(FoodPrefs.kcal(fromTyped: typed, kJ: kJ))!, proteinG: toPer100(typedMacros[0]),
                            carbsG: toPer100(typedMacros[1]), fatG: toPer100(typedMacros[2]))
        let f = food ?? {
            let new = SavedFood(name: "", unit: unit, per100: per100)
            context.insert(new)
            return new
        }()
        f.name = name.trimmingCharacters(in: .whitespaces)
        f.unit = unit
        f.per100 = per100
        f.servingAmount = servingAmount
        f.servingName = servingName.trimmingCharacters(in: .whitespaces).isEmpty ? nil : servingName.trimmingCharacters(in: .whitespaces)
        f.barcode = code.isEmpty ? nil : code
        try? context.save()
        onSaved(f)
    }
}

/// Reads a barcode with the camera or by typing it. Matches only foods you saved: nothing is looked up online.
struct ScanView: View {
    let found: (String) -> Void
    @State private var typed = ""
    @State private var handled = false

    var body: some View {
        Form {
            Section {
                if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
                    BarcodeCamera { code in
                        guard !handled else { return }
                        handled = true
                        found(code)
                    }
                    .frame(height: 260)
                    .listRowInsets(EdgeInsets())
                    .accessibilityLabel("Camera view for scanning")
                } else {
                    Text("The camera can't read barcodes here. Allow camera access for Strain in the Settings app, or type the number below.")
                        .foregroundStyle(.secondary)
                }
            } footer: {
                Text("Scanning matches barcodes you've saved on your own foods. Strain doesn't look products up online.")
            }
            Section("Barcode number") {
                TextField("Numbers under the barcode", text: $typed).keyboardType(.numberPad)
                Button("Find") { let code = typed.filter(\.isNumber); if !code.isEmpty { found(code) } }
                    .disabled(typed.filter(\.isNumber).isEmpty)
            }
        }
        .navigationTitle("Scan a barcode")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// VisionKit's live scanner, limited to product barcodes.
struct BarcodeCamera: UIViewControllerRepresentable {
    let found: (String) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.ean13, .ean8, .upce])],
                                           qualityLevel: .balanced, isHighlightingEnabled: true)
        vc.delegate = context.coordinator
        try? vc.startScanning()
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}

    static func dismantleUIViewController(_ vc: DataScannerViewController, coordinator: Coordinator) { vc.stopScanning() }

    func makeCoordinator() -> Coordinator { Coordinator(found: found) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let found: (String) -> Void
        init(found: @escaping (String) -> Void) { self.found = found }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            for case .barcode(let b) in items {
                if let code = b.payloadStringValue?.filter(\.isNumber), !code.isEmpty {
                    scanner.stopScanning()
                    found(code)
                    return
                }
            }
        }
    }
}
