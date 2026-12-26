import Foundation
import SwiftData
import StrainCore

/// The Food tab's part of a backup: same shape as the web version's `food` (mergeFood in app.js).
/// Dates are reference-date seconds on both sides. Invalid items are skipped, not fatal.
struct FoodBackup: Codable, Equatable {
    struct Profile: Codable, Equatable { var startWeightKg: Double, heightCm: Double, setAt: Date? }
    struct Targets: Codable, Equatable { var kcal: Double?, proteinG: Double?, carbsG: Double?, fatG: Double? }
    struct Food: Codable, Equatable {
        var id: UUID, name: String, unit: String, per100: Per100, servingAmount: Double?, servingName: String?, barcode: String?, createdAt: Date?
    }
    struct Entry: Codable, Equatable {
        var id: UUID, day: String, meal: String, name: String, kcal: Double, proteinG: Double?, carbsG: Double?, fatG: Double?
        var per100: Per100?, unit: String?, qty: Double?, portion: String?, portionAmount: Double?, source: String?, createdAt: Date?
    }
    struct Burn: Codable, Equatable { var id: UUID, day: String, name: String, kcal: Double, minutes: Double?, createdAt: Date? }
    struct Weigh: Codable, Equatable { var day: String, kg: Double }

    var profile: Profile?
    var targets: Targets?
    var energyUnit: String?
    var exerciseInBudget: Bool?
    var foods: [Food]?
    var entries: [Entry]?
    var exercise: [Burn]?
    var weighIns: [Weigh]?
    /// Starred foods' keys. Missing from backups made before favourites.
    var favourites: [String]?

    static func make(from context: ModelContext, defaults d: UserDefaults = .standard) throws -> FoodBackup {
        let pos = { (k: String) -> Double? in let v = d.double(forKey: k); return v > 0 ? v : nil }
        return FoodBackup(
            profile: pos(FoodPrefs.startWeightKg).flatMap { w in pos(FoodPrefs.heightCm).map { h in
                Profile(startWeightKg: w, heightCm: h, setAt: pos(FoodPrefs.setAt).map(Date.init(timeIntervalSinceReferenceDate:))) } },
            targets: Targets(kcal: pos(FoodPrefs.targetKcal), proteinG: pos(FoodPrefs.targetProteinG),
                             carbsG: pos(FoodPrefs.targetCarbsG), fatG: pos(FoodPrefs.targetFatG)),
            energyUnit: d.string(forKey: FoodPrefs.energyUnit) ?? "kcal",
            exerciseInBudget: d.bool(forKey: FoodPrefs.exerciseInBudget),
            foods: try context.fetch(FetchDescriptor<SavedFood>(sortBy: [SortDescriptor(\.createdAt)])).map {
                Food(id: $0.id, name: $0.name, unit: $0.unit, per100: $0.per100, servingAmount: $0.servingAmount,
                     servingName: $0.servingName, barcode: $0.barcode, createdAt: $0.createdAt)
            },
            entries: try context.fetch(FetchDescriptor<FoodEntry>(sortBy: [SortDescriptor(\.createdAt)])).map {
                Entry(id: $0.id, day: $0.day, meal: $0.mealRaw, name: $0.name, kcal: $0.kcal, proteinG: $0.proteinG, carbsG: $0.carbsG,
                      fatG: $0.fatG, per100: $0.per100, unit: $0.unit, qty: $0.qty, portion: $0.portion,
                      portionAmount: $0.portionAmount, source: $0.source, createdAt: $0.createdAt)
            },
            exercise: try context.fetch(FetchDescriptor<BurnEntry>(sortBy: [SortDescriptor(\.createdAt)])).map {
                Burn(id: $0.id, day: $0.day, name: $0.name, kcal: $0.kcal, minutes: $0.minutes, createdAt: $0.createdAt)
            },
            weighIns: try context.fetch(FetchDescriptor<WeighIn>(sortBy: [SortDescriptor(\.day)])).map { Weigh(day: $0.day, kg: $0.kg) },
            favourites: d.stringArray(forKey: FoodPrefs.favourites) ?? [])
    }

    /// Upserts by id (weigh-ins by day); settings from the file win. Returns how many items were added. Caller saves.
    func restore(into context: ModelContext, defaults d: UserDefaults = .standard) throws -> Int {
        let isDay = { (s: String) in s.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil }
        let ok = { (v: Double?) in v.map { $0.isFinite && $0 >= 0 } ?? true }
        let validP = { (p: Per100) in ok(p.kcal) && ok(p.proteinG) && ok(p.carbsG) && ok(p.fatG) }
        var added = 0

        if let p = profile, FoodMath.check(weightKg: p.startWeightKg, heightCm: p.heightCm) == nil {
            d.set(p.startWeightKg, forKey: FoodPrefs.startWeightKg)
            d.set(p.heightCm, forKey: FoodPrefs.heightCm)
            d.set((p.setAt ?? .now).timeIntervalSinceReferenceDate, forKey: FoodPrefs.setAt)
        }
        if let t = targets {
            for (v, k) in [(t.kcal, FoodPrefs.targetKcal), (t.proteinG, FoodPrefs.targetProteinG), (t.carbsG, FoodPrefs.targetCarbsG), (t.fatG, FoodPrefs.targetFatG)] {
                d.set(ok(v) ? v ?? 0 : 0, forKey: k)
            }
        }
        if let u = energyUnit, ["kcal", "kJ"].contains(u) { d.set(u, forKey: FoodPrefs.energyUnit) }
        if let b = exerciseInBudget { d.set(b, forKey: FoodPrefs.exerciseInBudget) }
        // Stars add to yours, like foods do: a restore never removes one.
        let stars = d.stringArray(forKey: FoodPrefs.favourites) ?? []
        d.set((favourites ?? []).reduce(into: stars) { if !$1.isEmpty, !$0.contains($1) { $0.append($1) } }, forKey: FoodPrefs.favourites)

        var foodsByID = Dictionary(try context.fetch(FetchDescriptor<SavedFood>()).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for f in foods ?? [] where !f.name.isEmpty && ["g", "ml"].contains(f.unit) && validP(f.per100) {
            let t = foodsByID[f.id] ?? {
                let new = SavedFood(id: f.id, name: f.name, unit: f.unit, per100: f.per100)
                context.insert(new); foodsByID[f.id] = new; added += 1
                return new
            }()
            (t.name, t.unit, t.per100) = (f.name, f.unit, f.per100)
            t.servingAmount = f.servingAmount.flatMap { $0 > 0 ? $0 : nil }
            (t.servingName, t.barcode, t.createdAt) = (f.servingName, f.barcode, f.createdAt ?? .now)
        }
        var entriesByID = Dictionary(try context.fetch(FetchDescriptor<FoodEntry>()).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for e in entries ?? [] {
            guard isDay(e.day), let meal = Meal(rawValue: e.meal), !e.name.isEmpty, ok(e.kcal) else { continue }
            let t = entriesByID[e.id] ?? {
                let new = FoodEntry(id: e.id, day: e.day, meal: meal, name: e.name, kcal: e.kcal)
                context.insert(new); entriesByID[e.id] = new; added += 1
                return new
            }()
            let portioned = e.per100.map(validP) == true && e.qty != nil && e.portionAmount != nil && ["g", "ml"].contains(e.unit ?? "")
            (t.day, t.meal, t.name, t.kcal) = (e.day, meal, e.name, e.kcal)
            (t.proteinG, t.carbsG, t.fatG) = (ok(e.proteinG) ? e.proteinG : nil, ok(e.carbsG) ? e.carbsG : nil, ok(e.fatG) ? e.fatG : nil)
            t.per100 = portioned ? e.per100 : nil
            (t.unit, t.qty, t.portionAmount) = portioned ? (e.unit, e.qty, e.portionAmount) : (nil, nil, nil)
            t.portion = portioned ? e.portion : nil
            (t.source, t.createdAt) = (e.source, e.createdAt ?? .now)
        }
        var burnsByID = Dictionary(try context.fetch(FetchDescriptor<BurnEntry>()).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for x in exercise ?? [] where isDay(x.day) && !x.name.isEmpty && ok(x.kcal) {
            let t = burnsByID[x.id] ?? {
                let new = BurnEntry(id: x.id, day: x.day, name: x.name, kcal: x.kcal)
                context.insert(new); burnsByID[x.id] = new; added += 1
                return new
            }()
            (t.day, t.name, t.kcal, t.minutes, t.createdAt) = (x.day, x.name, x.kcal, ok(x.minutes) ? x.minutes : nil, x.createdAt ?? .now)
        }
        var weighs = Dictionary(try context.fetch(FetchDescriptor<WeighIn>()).map { ($0.day, $0) }, uniquingKeysWith: { a, _ in a })
        for w in weighIns ?? [] where isDay(w.day) && FoodMath.weightRangeKg.contains(w.kg) {
            if let t = weighs[w.day] { t.kg = w.kg } else { let n = WeighIn(day: w.day, kg: w.kg); context.insert(n); weighs[w.day] = n; added += 1 }
        }
        return added
    }
}
