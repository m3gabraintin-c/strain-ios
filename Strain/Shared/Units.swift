import SwiftUI

/// Weights are always stored in kg; this only changes what you see and type.
enum WeightUnit: String, CaseIterable, Identifiable {
    case kg, lb
    var id: Self { self }

    static let poundsPerKg = 2.2046226218

    /// Saved choice, or the region's usual unit.
    static var current: WeightUnit {
        if let raw = UserDefaults.standard.string(forKey: Prefs.weightUnit), let u = WeightUnit(rawValue: raw) { return u }
        return Locale.current.measurementSystem == .us ? .lb : .kg
    }

    var perKg: Double { self == .kg ? 1 : Self.poundsPerKg }
    var step: Double { self == .kg ? 0.5 : 2.5 }
    var label: String { self == .kg ? "Kilograms (kg)" : "Pounds (lb)" }

    func value(_ kg: Double) -> Double { kg * perKg }
    func kg(_ value: Double) -> Double { value / perKg }
    /// "12.5" in this unit, without the unit name.
    func number(_ kg: Double) -> String { value(kg).formatted(.number.precision(.fractionLength(0...(self == .kg ? 2 : 1)))) }
    func text(_ kg: Double) -> String { number(kg) + " " + rawValue }
}
