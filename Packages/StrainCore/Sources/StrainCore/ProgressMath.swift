import Foundation

public struct SetRecord: Sendable, Equatable {
    public var date: Date
    public var reps: Int
    public var weightKg: Double
    public init(date: Date, reps: Int, weightKg: Double) {
        self.date = date
        self.reps = reps
        self.weightKg = weightKg
    }
}

public enum ProgressMath {
    /// Bodyweight exercises rank by reps first (added kg breaks ties); weighted ones by kg first (reps break ties).
    public static func isBetter(_ a: SetRecord, than b: SetRecord, repsFirst: Bool) -> Bool {
        repsFirst ? (a.reps, a.weightKg) > (b.reps, b.weightKg) : (a.weightKg, a.reps) > (b.weightKg, b.reps)
    }

    public static func best(_ sets: [SetRecord], repsFirst: Bool) -> SetRecord? {
        sets.reduce(nil) { best, s in best.map { isBetter(s, than: $0, repsFirst: repsFirst) ? s : $0 } ?? s }
    }

    /// Sets that beat every earlier set, oldest first. The first set ever counts as the first record.
    public static func personalBests(_ sets: [SetRecord], repsFirst: Bool) -> [SetRecord] {
        var out: [SetRecord] = []
        for s in sets.sorted(by: { $0.date < $1.date }) where out.last.map({ isBetter(s, than: $0, repsFirst: repsFirst) }) ?? true {
            out.append(s)
        }
        return out
    }

    /// Estimated one-rep max (Epley: kg × (1 + reps ÷ 30)). Only from 1–12 reps with weight; beyond that it's guesswork.
    public static func estimatedOneRepMax(weightKg: Double, reps: Int) -> Double? {
        guard weightKg > 0, (1...12).contains(reps) else { return nil }
        return reps == 1 ? weightKg : weightKg * (1 + Double(reps) / 30)
    }

    /// Weekly totals keyed by week start: reps for bodyweight, reps x kg for weighted.
    public static func weeklyVolume(_ sets: [SetRecord], repsOnly: Bool, calendar: Calendar) -> [Date: Double] {
        var out: [Date: Double] = [:]
        for s in sets {
            guard let week = calendar.dateInterval(of: .weekOfYear, for: s.date)?.start else { continue }
            out[week, default: 0] += repsOnly ? Double(s.reps) : Double(s.reps) * s.weightKg
        }
        return out
    }
}
