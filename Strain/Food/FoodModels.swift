import Foundation
import SwiftData
import StrainCore

// Calorie tracker data. The backup format ("food" in strain-backup) matches the web version's, field for field.

enum Meal: String, CaseIterable, Identifiable, Codable {
    case breakfast, lunch, dinner, snacks
    var id: String { rawValue }
    var label: String { rawValue.capitalizedFirst }
    var symbol: String {
        switch self {
        case .breakfast: "sun.horizon.fill"
        case .lunch: "sun.max.fill"
        case .dinner: "moon.stars.fill"
        case .snacks: "takeoutbag.and.cup.and.straw.fill"
        }
    }
}

/// Energy and macros per 100 g (or 100 mL). Macros are nil when the label didn't give them.
struct Per100: Codable, Equatable, Hashable {
    var kcal: Double
    var proteinG: Double?
    var carbsG: Double?
    var fatG: Double?
}

/// A food you made from a label ("My Foods").
@Model
final class SavedFood {
    @Attribute(.unique) var id: UUID
    var name: String
    /// "g" or "ml": what the per-100 values and the serving are measured in.
    var unit: String
    var kcal: Double
    var proteinG: Double?
    var carbsG: Double?
    var fatG: Double?
    var servingAmount: Double?
    var servingName: String?
    var barcode: String?
    var createdAt: Date

    init(id: UUID = UUID(), name: String, unit: String, per100: Per100, servingAmount: Double? = nil, servingName: String? = nil,
         barcode: String? = nil, createdAt: Date = .now) {
        self.id = id
        self.name = name
        self.unit = unit
        self.kcal = per100.kcal
        self.proteinG = per100.proteinG
        self.carbsG = per100.carbsG
        self.fatG = per100.fatG
        self.servingAmount = servingAmount
        self.servingName = servingName
        self.barcode = barcode
        self.createdAt = createdAt
    }

    var per100: Per100 {
        get { Per100(kcal: kcal, proteinG: proteinG, carbsG: carbsG, fatG: fatG) }
        set { (kcal, proteinG, carbsG, fatG) = (newValue.kcal, newValue.proteinG, newValue.carbsG, newValue.fatG) }
    }
}

/// One thing eaten. Keeps its own copy of the food's values, so editing or deleting a food never changes past days.
/// Quick adds have no per-100 values, amount or portion.
@Model
final class FoodEntry {
    @Attribute(.unique) var id: UUID
    /// "YYYY-MM-DD"
    var day: String
    var mealRaw: String
    var name: String
    var kcal: Double
    var proteinG: Double?
    var carbsG: Double?
    var fatG: Double?
    var unit: String?
    var per100Kcal: Double?
    var per100ProteinG: Double?
    var per100CarbsG: Double?
    var per100FatG: Double?
    /// How many portions (or grams / mL when `portion` is nil).
    var qty: Double?
    var portion: String?
    /// Grams or mL in one portion; 1 when logging plain grams.
    var portionAmount: Double?
    /// "afcd:F000262" for the food database, "food:<uuid>" for My Foods.
    var source: String?
    var createdAt: Date

    init(id: UUID = UUID(), day: String, meal: Meal, name: String, kcal: Double, createdAt: Date = .now) {
        self.id = id
        self.day = day
        self.mealRaw = meal.rawValue
        self.name = name
        self.kcal = kcal
        self.createdAt = createdAt
    }

    /// The same key as the `FoodChoice` it was logged from.
    var foodKey: String { source ?? name }

    var meal: Meal {
        get { Meal(rawValue: mealRaw) ?? .snacks }
        set { mealRaw = newValue.rawValue }
    }

    var per100: Per100? {
        get { per100Kcal.map { Per100(kcal: $0, proteinG: per100ProteinG, carbsG: per100CarbsG, fatG: per100FatG) } }
        set { (per100Kcal, per100ProteinG, per100CarbsG, per100FatG) = (newValue?.kcal, newValue?.proteinG, newValue?.carbsG, newValue?.fatG) }
    }

    /// "1 medium banana (127 g)", "2 × 1 slice (60 g)" or "150 g".
    var portionText: String? {
        guard per100 != nil, let qty, let amount = portionAmount else { return nil }
        let total = "\(Int((qty * amount).rounded()).formatted()) \(unit == "ml" ? "mL" : "g")"
        guard let portion else { return total }
        return (qty == 1 ? "" : "\(qty.formatted(.number.precision(.fractionLength(0...2)))) × ") + "\(portion) (\(total))"
    }
}

/// Exercise typed on the Food tab (Apple Health workouts are read, not stored).
@Model
final class BurnEntry {
    @Attribute(.unique) var id: UUID
    var day: String
    var name: String
    var kcal: Double
    var minutes: Double?
    var createdAt: Date

    init(id: UUID = UUID(), day: String, name: String, kcal: Double, minutes: Double? = nil, createdAt: Date = .now) {
        self.id = id
        self.day = day
        self.name = name
        self.kcal = kcal
        self.minutes = minutes
        self.createdAt = createdAt
    }
}

/// At most one weigh-in per day.
@Model
final class WeighIn {
    @Attribute(.unique) var day: String
    var kg: Double

    init(day: String, kg: Double) {
        self.day = day
        self.kg = kg
    }
}

/// Settings for the Food tab, kept in UserDefaults like Strain's other preferences. 0 means "not set".
enum FoodPrefs {
    static let startWeightKg = "foodStartWeightKg"
    static let heightCm = "foodHeightCm"
    static let setAt = "foodProfileSetAt"
    static let targetKcal = "foodTargetKcal"
    static let targetProteinG = "foodTargetProteinG"
    static let targetCarbsG = "foodTargetCarbsG"
    static let targetFatG = "foodTargetFatG"
    static let energyUnit = "foodEnergyUnit"
    static let exerciseInBudget = "foodExerciseInBudget"
    /// Starred foods' keys (`FoodChoice.key`), oldest star first.
    static let favourites = "foodFavourites"

    /// Used, and labelled as such, until you type your own targets.
    static let placeholder = (kcal: 2000.0, proteinG: 120.0, carbsG: 220.0, fatG: 65.0)

    static var isKJ: Bool { UserDefaults.standard.string(forKey: energyUnit) == "kJ" }
    static var unitName: String { isKJ ? "kJ" : "kcal" }
    static func number(_ kcal: Double) -> String { Int((isKJ ? kcal * FoodMath.kJPerKcal : kcal).rounded()).formatted() }
    static func text(_ kcal: Double) -> String { number(kcal) + " " + unitName }
    /// A typed energy in the chosen unit, as kcal.
    static func kcal(fromTyped value: Double, kJ: Bool = isKJ) -> Double { kJ ? value / FoodMath.kJPerKcal : value }
}

enum Macro: String, CaseIterable, Identifiable {
    case proteinG, carbsG, fatG
    var id: String { rawValue }
    var label: String { switch self { case .proteinG: "Protein"; case .carbsG: "Carbs"; case .fatG: "Fat" } }
    var targetKey: String { switch self { case .proteinG: FoodPrefs.targetProteinG; case .carbsG: FoodPrefs.targetCarbsG; case .fatG: FoodPrefs.targetFatG } }
    var placeholder: Double { switch self { case .proteinG: FoodPrefs.placeholder.proteinG; case .carbsG: FoodPrefs.placeholder.carbsG; case .fatG: FoodPrefs.placeholder.fatG } }
    func of(_ p: Per100) -> Double? { switch self { case .proteinG: p.proteinG; case .carbsG: p.carbsG; case .fatG: p.fatG } }
    func of(_ e: FoodEntry) -> Double? { switch self { case .proteinG: e.proteinG; case .carbsG: e.carbsG; case .fatG: e.fatG } }
}

/// Something you can log an amount of: a database food, one of My Foods, or a past entry's own copy.
struct FoodChoice: Hashable, Identifiable {
    struct Portion: Hashable { var label: String; var amount: Double }
    var name: String
    var unit: String
    var per100: Per100
    var portions: [Portion]
    var source: String?
    var id: String { (source ?? "") + "|" + name }
    /// Names a food across entries, My Foods and the database: its source, or its name when it has none.
    var key: String { source ?? name }
    var unitLabel: String { unit == "ml" ? "mL" : "g" }

    init(name: String, unit: String, per100: Per100, portions: [Portion], source: String?) {
        (self.name, self.unit, self.per100, self.portions, self.source) = (name, unit, per100, portions, source)
    }

    init(_ f: SavedFood) {
        self.init(name: f.name, unit: f.unit, per100: f.per100,
                  portions: f.servingAmount.map { [Portion(label: "1 \(f.servingName ?? "serving")", amount: $0)] } ?? [],
                  source: "food:\(f.id.uuidString)")
    }

    /// What an entry was logged from, if it's still there; otherwise the entry's own copy.
    init?(_ e: FoodEntry, myFoods: [SavedFood]) {
        guard let p = e.per100 else { return nil }
        if let s = e.source, s.hasPrefix("food:"), let f = myFoods.first(where: { "food:\($0.id.uuidString)" == s }) { self.init(f); return }
        if let s = e.source, s.hasPrefix("afcd:"), let d = FoodDatabase.shared.food(key: String(s.dropFirst(5))) { self = d; return }
        let own = e.portion.flatMap { label in e.portionAmount.map { [Portion(label: label, amount: $0)] } } ?? []
        self.init(name: e.name, unit: e.unit ?? "g", per100: p, portions: own, source: e.source)
    }

    /// The food behind a key. nil if it's gone and was never logged. `logged` is newest first.
    init?(key: String, logged: [FoodEntry], myFoods: [SavedFood]) {
        if let e = logged.first(where: { $0.foodKey == key }) { self.init(e, myFoods: myFoods); return }
        if let f = myFoods.first(where: { "food:\($0.id.uuidString)" == key }) { self.init(f); return }
        guard key.hasPrefix("afcd:"), let d = FoodDatabase.shared.food(key: String(key.dropFirst(5))) else { return nil }
        self = d
    }
}

/// The bundled Australian Food Composition Database (Foods.json, built by scripts/build-foods.py). Offline.
final class FoodDatabase: @unchecked Sendable {
    static let shared = FoodDatabase()
    static let credit = "Food database: Australian Food Composition Database – Release 3 (December 2025) and AUSNUT 2023 food measures. © Food Standards Australia New Zealand, used under CC BY 4.0. Energy converted from kJ. FSANZ does not endorse Strain."

    private(set) lazy var foods: [FoodChoice] = load()
    private lazy var byKey: [String: FoodChoice] = Dictionary(foods.map { (String(($0.source ?? "").dropFirst(5)), $0) }, uniquingKeysWith: { a, _ in a })

    func food(key: String) -> FoodChoice? { byKey[key] }

    /// Foods whose name contains every word, names starting with the first word first.
    func search(_ query: String, limit: Int = 40) -> [FoodChoice] {
        let words = query.lowercased().split(separator: " ").map(String.init)
        guard let first = words.first else { return [] }
        return foods.filter { f in let n = f.name.lowercased(); return words.allSatisfy(n.contains) }
            .sorted { a, b in
                let (sa, sb) = (a.name.lowercased().hasPrefix(first), b.name.lowercased().hasPrefix(first))
                return sa != sb ? sa : a.name.count < b.name.count
            }
            .prefix(limit).map { $0 }
    }

    private func load() -> [FoodChoice] {
        guard let url = Bundle.main.url(forResource: "Foods", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let rows = root["foods"] as? [[Any]] else { return [] }
        return rows.compactMap { r in
            guard r.count == 8, let key = r[0] as? String, let name = r[1] as? String, let unit = r[2] as? String,
                  let kcal = (r[3] as? NSNumber)?.doubleValue, let portions = r[7] as? [[Any]] else { return nil }
            let n = { (i: Int) in (r[i] as? NSNumber)?.doubleValue }
            return FoodChoice(name: name, unit: unit, per100: Per100(kcal: kcal, proteinG: n(4), carbsG: n(5), fatG: n(6)),
                              portions: portions.compactMap { p in
                                  guard p.count == 2, let l = p[0] as? String, let a = (p[1] as? NSNumber)?.doubleValue else { return nil }
                                  return .init(label: l, amount: a)
                              },
                              source: "afcd:\(key)")
        }
    }
}
