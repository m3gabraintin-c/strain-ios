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

/// What to try next for one exercise, shown on the Log screen. Fills the fields only when tapped.
public struct NextSet: Sendable, Equatable {
    public enum Kind: String, Sendable { case addRep, addWeight, repeatSet }
    public var kind: Kind
    public var reps: Int
    public var weightKg: Double
    public var reason: String
}

extension ProgressMath {
    public static let kgPerPound = 1 / 2.2046226218

    /// From the last 3 sessions (each one's sets, any order). A session's target is the reps of its first set at its top weight;
    /// it's hit when every set at that weight matches it. All hit: +1 rep (bodyweight) or the smallest weight step (2.5 kg or 5 lb).
    /// Reps dropped, within a session or against the previous one at the same weight: repeat. Fewer than 3 sessions: nil.
    public static func nextSet(sessions: [[SetRecord]], repsFirst: Bool, pounds: Bool) -> NextSet? {
        let recent = sessions.filter { !$0.isEmpty }
            .map { $0.sorted { $0.date < $1.date } }
            .sorted { $0.last!.date < $1.last!.date }
            .suffix(3)
        guard recent.count == 3 else { return nil }
        var held = true
        var previous: (kg: Double, target: Int)?
        for sets in recent {
            let top = sets.map(\.weightKg).max()!
            let working = sets.filter { $0.weightKg == top }
            let target = working[0].reps
            if working.contains(where: { $0.reps < target }) { held = false }
            if let p = previous, p.kg == top, target < p.target { held = false }
            previous = (top, target)
        }
        let (kg, target) = previous!
        guard held else {
            return NextSet(kind: .repeatSet, reps: target, weightKg: kg,
                           reason: "Your reps dropped in a recent session, so repeat the same weight and reps.")
        }
        if repsFirst {
            return NextSet(kind: .addRep, reps: target + 1, weightKg: kg,
                           reason: "You hit your target reps on every set in your last 3 sessions, so try one more rep.")
        }
        return NextSet(kind: .addWeight, reps: target, weightKg: kg + (pounds ? 5 * kgPerPound : 2.5),
                       reason: "You hit your target reps on every set in your last 3 sessions, so try \(pounds ? "5 lb" : "2.5 kg") more.")
    }
}
