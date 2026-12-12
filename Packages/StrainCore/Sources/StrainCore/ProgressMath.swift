import Foundation

public struct SetRecord: Sendable, Equatable {
    public var date: Date
    public var reps: Int
    public var weightKg: Double
    /// Which training session the set belongs to; sets with the same key count as one session.
    public var session: String?
    public init(date: Date, reps: Int, weightKg: Double, session: String? = nil) {
        self.date = date
        self.reps = reps
        self.weightKg = weightKg
        self.session = session
    }
}

public enum RecordKind: String, CaseIterable, Sendable {
    /// Heaviest set (weighted), most reps in a set (bodyweight).
    case weight, reps
    case repsAtWeight, sessionVolume, oneRepMax
}

public struct SessionBest: Sendable, Equatable {
    public var session: String?
    /// Date of the session's first set.
    public var date: Date
    /// reps × kg for weighted exercises, reps for bodyweight.
    public var total: Double
}

public struct OneRepMaxRecord: Sendable, Equatable {
    public var set: SetRecord
    public var kg: Double
}

/// Records per exercise. Bodyweight exercises use reps only: `top` is most reps, no weight, reps-at-weight or 1RM.
public struct PersonalRecords: Sendable, Equatable {
    /// Weighted: heaviest set (more reps break ties). Bodyweight: most reps. Earliest wins a tie.
    public var top: SetRecord?
    /// Weighted only: the most reps at each weight, heaviest first.
    public var repsAtWeight: [SetRecord] = []
    public var bestSession: SessionBest?
    /// Weighted only. An Epley estimate, not a measured lift.
    public var oneRepMax: OneRepMaxRecord?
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

    static func volume(_ s: SetRecord, bodyweight: Bool) -> Double {
        bodyweight ? Double(s.reps) : Double(s.reps) * s.weightKg
    }

    public static func records(_ sets: [SetRecord], bodyweight: Bool) -> PersonalRecords {
        var r = PersonalRecords()
        var atWeight: [Double: SetRecord] = [:]
        var sessions: [String?: SessionBest] = [:]
        for s in sets.sorted(by: { $0.date < $1.date }) {
            if bodyweight {
                if r.top.map({ s.reps > $0.reps }) ?? true { r.top = s }
            } else {
                if r.top.map({ isBetter(s, than: $0, repsFirst: false) }) ?? true { r.top = s }
                if atWeight[s.weightKg].map({ s.reps > $0.reps }) ?? true { atWeight[s.weightKg] = s }
                if let e = estimatedOneRepMax(weightKg: s.weightKg, reps: s.reps), r.oneRepMax.map({ e > $0.kg }) ?? true {
                    r.oneRepMax = OneRepMaxRecord(set: s, kg: e)
                }
            }
            sessions[s.session, default: SessionBest(session: s.session, date: s.date, total: 0)].total += volume(s, bodyweight: bodyweight)
        }
        r.repsAtWeight = atWeight.values.sorted { $0.weightKg > $1.weightKg }
        // Ties go to the earlier session.
        r.bestSession = sessions.values.max { ($0.total, $1.date) < ($1.total, $0.date) }
        return r
    }

    /// Records `set` beats, given every set of the exercise logged before it. Only beating an existing record counts:
    /// the first set ever, the first set at a weight and the first session are not records.
    public static func newRecords(_ set: SetRecord, earlier: [SetRecord], bodyweight: Bool) -> [RecordKind] {
        let old = records(earlier, bodyweight: bodyweight)
        guard let top = old.top else { return [] }
        var out: [RecordKind] = []
        if bodyweight {
            if set.reps > top.reps { out.append(.reps) }
        } else {
            if set.weightKg > top.weightKg { out.append(.weight) }
            if let prev = old.repsAtWeight.first(where: { $0.weightKg == set.weightKg }), set.reps > prev.reps { out.append(.repsAtWeight) }
            if let e = estimatedOneRepMax(weightKg: set.weightKg, reps: set.reps), let prev = old.oneRepMax, e > prev.kg { out.append(.oneRepMax) }
        }
        var totals: [String?: Double] = [:]
        for s in earlier { totals[s.session, default: 0] += volume(s, bodyweight: bodyweight) }
        let before = totals.removeValue(forKey: set.session) ?? 0
        // Only the set that takes the session past the old best gets the badge.
        if let best = totals.values.max(), before <= best, before + volume(set, bodyweight: bodyweight) > best { out.append(.sessionVolume) }
        return out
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
