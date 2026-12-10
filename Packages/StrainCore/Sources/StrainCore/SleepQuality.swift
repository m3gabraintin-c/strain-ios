import Foundation

/// Sleep stages as Apple Health records them. Lower raw value wins where records overlap,
/// so a Watch's deep/REM/core beats an iPhone's plain "asleep", and any asleep record beats "awake".
/// That keeps the asleep total identical to `SleepMath.hoursByWakeDay`.
public enum SleepStage: Int, CaseIterable, Codable, Sendable {
    case deep, rem, core, unspecified, awake

    public var isAsleep: Bool { self != .awake }
    public var name: String {
        switch self {
        case .deep: "Deep"
        case .rem: "REM"
        case .core: "Core"
        case .unspecified: "Asleep (no stage)"
        case .awake: "Awake"
        }
    }
}

/// One night (or nap) assigned to the day it ends, with hours per stage.
public struct SleepNight: Equatable, Sendable {
    public var wakeDay: Date
    public var start: Date
    public var end: Date
    public var hours: [SleepStage: Double]

    public init(wakeDay: Date, start: Date, end: Date, hours: [SleepStage: Double]) {
        self.wakeDay = wakeDay; self.start = start; self.end = end; self.hours = hours
    }

    public func hours(_ s: SleepStage) -> Double { hours[s] ?? 0 }
    public var asleepHours: Double { SleepStage.allCases.filter(\.isAsleep).reduce(0) { $0 + hours($1) } }
    /// Deep, REM or core recorded: an Apple Watch (or similar) tracked stages.
    public var hasStages: Bool { hours(.deep) + hours(.rem) + hours(.core) > 0 }
}

extension SleepMath {
    /// Nights per wake day with time in each stage. Same grouping as `hoursByWakeDay`:
    /// asleep blocks less than `sessionGap` apart are one sleep. Awake time counts only inside a sleep.
    public static func nightsByWakeDay(_ samples: [(stage: SleepStage, interval: DateInterval)], calendar: Calendar,
                                       sessionGap: TimeInterval = 2 * 3600) -> [Date: SleepNight] {
        // Sweep: at each boundary, the segment that follows takes the winning stage among active records.
        var events: [(t: Date, stage: SleepStage, delta: Int)] = []
        for s in samples where s.interval.duration > 0 {
            events.append((s.interval.start, s.stage, 1))
            events.append((s.interval.end, s.stage, -1))
        }
        events.sort { $0.t < $1.t }
        var active = [Int](repeating: 0, count: SleepStage.allCases.count)
        var segments: [(stage: SleepStage, interval: DateInterval)] = []
        var i = 0
        while i < events.count {
            let t = events[i].t
            while i < events.count, events[i].t == t {
                active[events[i].stage.rawValue] += events[i].delta
                i += 1
            }
            guard i < events.count, let win = active.firstIndex(where: { $0 > 0 }) else { continue }
            segments.append((SleepStage(rawValue: win)!, DateInterval(start: t, end: events[i].t)))
        }

        // Group asleep segments into sleeps, then add awake segments that fall inside each one.
        var sleeps: [(start: Date, end: Date, hours: [SleepStage: Double])] = []
        for seg in segments where seg.stage.isAsleep {
            if let last = sleeps.last, seg.interval.start.timeIntervalSince(last.end) <= sessionGap {
                sleeps[sleeps.count - 1].end = seg.interval.end
                sleeps[sleeps.count - 1].hours[seg.stage, default: 0] += seg.interval.duration / 3600
            } else {
                sleeps.append((seg.interval.start, seg.interval.end, [seg.stage: seg.interval.duration / 3600]))
            }
        }
        for seg in segments where seg.stage == .awake {
            if let k = sleeps.firstIndex(where: { seg.interval.start >= $0.start && seg.interval.end <= $0.end }) {
                sleeps[k].hours[.awake, default: 0] += seg.interval.duration / 3600
            }
        }

        var out: [Date: SleepNight] = [:]
        for s in sleeps {
            let day = calendar.startOfDay(for: s.end)
            if var night = out[day] {   // a nap and a night ending the same day count together, as in hoursByWakeDay
                night.start = min(night.start, s.start); night.end = max(night.end, s.end)
                for (k, v) in s.hours { night.hours[k, default: 0] += v }
                out[day] = night
            } else {
                out[day] = SleepNight(wakeDay: day, start: s.start, end: s.end, hours: s.hours)
            }
        }
        return out
    }
}

/// The thresholds behind the sleep quality score, in one place so they're easy to adjust.
/// Ranges are typical shares for healthy adults (deep roughly 13–23 % of sleep, REM roughly 20–25 %);
/// people vary, so treat them as rough guides, not targets.
public struct SleepQualityRules: Sendable {
    public var durationWeight = 0.4
    public var deepWeight = 0.2
    public var remWeight = 0.2
    public var continuityWeight = 0.2
    /// Deep sleep share of asleep time that scores 100. Below the lower end the score falls in a straight line to 0.
    public var deepShare = 0.13...0.23
    public var remShare = 0.20...0.25
    /// Asleep ÷ (asleep + awake). At or above `goodEfficiency` scores 100, at `poorEfficiency` or below 0.
    public var goodEfficiency = 0.90
    public var poorEfficiency = 0.70
    public init() {}
}

public struct SleepQuality: Equatable, Sendable {
    public struct Part: Equatable, Sendable {
        public let name: String
        public let weight: Double
        public let score: Double
        public let detail: String
    }
    /// 0–100, the weighted average of the parts that could be measured.
    public let score: Double
    public let parts: [Part]
    /// How the person should realistically expect to feel.
    public let feeling: String
    public let notes: [String]
    /// False when there was no stage data, so only duration (and awake time, if any) counted.
    public let usesStages: Bool

    public var word: String { score >= 80 ? "Good" : score >= 60 ? "Fair" : score >= 40 ? "Light" : "Poor" }

    public static func assess(_ night: SleepNight, targetHours: Double, rules: SleepQualityRules = .init()) -> SleepQuality {
        let asleep = night.asleepHours
        var parts: [Part] = []
        var notes: [String] = []
        let pct = { (x: Double) in "\(fmt(x * 100, 0))%" }

        parts.append(Part(name: "Duration", weight: rules.durationWeight, score: clamp(asleep / targetHours * 100),
                          detail: "\(fmt(asleep, 1)) h of your \(fmt(targetHours, 1)) h target"))
        if asleep < targetHours - 1 { notes.append("About \(fmt(targetHours - asleep, 1)) h short of your target.") }

        if night.hasStages && asleep > 0 {
            let deep = night.hours(.deep) / asleep, rem = night.hours(.rem) / asleep
            parts.append(Part(name: "Deep sleep", weight: rules.deepWeight, score: shareScore(deep, rules.deepShare),
                              detail: "\(pct(deep)) of sleep, typical \(pct(rules.deepShare.lowerBound))–\(pct(rules.deepShare.upperBound))"))
            parts.append(Part(name: "REM sleep", weight: rules.remWeight, score: shareScore(rem, rules.remShare),
                              detail: "\(pct(rem)) of sleep, typical \(pct(rules.remShare.lowerBound))–\(pct(rules.remShare.upperBound))"))
            if deep < rules.deepShare.lowerBound { notes.append("Less deep sleep than typical, so your body may feel less recovered.") }
            if rem < rules.remShare.lowerBound { notes.append("Less REM sleep than typical, so focus and mood may feel a bit off.") }
        }
        let awake = night.hours(.awake)
        if night.hasStages || awake > 0 {
            let eff = asleep / max(asleep + awake, .leastNonzeroMagnitude)
            let score = clamp((eff - rules.poorEfficiency) / (rules.goodEfficiency - rules.poorEfficiency) * 100)
            parts.append(Part(name: "Unbroken sleep", weight: rules.continuityWeight, score: score,
                              detail: "\(fmt(awake * 60, 0)) min awake, \(pct(eff)) of the night asleep"))
            if eff < rules.goodEfficiency { notes.append("Broken sleep: \(fmt(awake * 60, 0)) minutes awake.") }
        }

        let total = parts.reduce(0) { $0 + $1.weight }
        let score = parts.reduce(0) { $0 + $1.score * $1.weight } / total
        let feeling = score >= 80 ? "You should feel well rested."
            : score >= 60 ? "Mostly rested. You may be a little slow to get going."
            : score >= 40 ? "You'll likely feel somewhat tired today."
            : "Expect to feel tired. Go easier and aim for an earlier night."
        if !night.hasStages {
            notes.append("No sleep stages were recorded, so this is based on how long you slept. An Apple Watch worn to bed records stages.")
        }
        return SleepQuality(score: score, parts: parts, feeling: feeling, notes: notes, usesStages: night.hasStages)
    }

    /// 100 at or above the range's lower end, falling in a straight line to 0 at a share of 0.
    static func shareScore(_ share: Double, _ range: ClosedRange<Double>) -> Double {
        share >= range.lowerBound ? 100 : clamp(share / range.lowerBound * 100)
    }
}

/// When you usually fall asleep and wake up, and how much that varies.
public struct SleepTiming: Equatable, Sendable {
    /// Minutes after noon, so a bedtime either side of midnight averages sensibly (11 pm = 660, 1 am = 780).
    public let bedtime: Double, wake: Double
    /// Sample standard deviation in minutes.
    public let bedtimeSD: Double, wakeSD: Double
    public let nights: Int

    /// Steady up to 30 min of variation, fairly steady up to 60, irregular above.
    public var word: String { let v = (bedtimeSD + wakeSD) / 2; return v <= 30 ? "Steady" : v <= 60 ? "Fairly steady" : "Irregular" }
}

extension SleepMath {
    /// Needs at least 3 nights.
    public static func timing(_ nights: [SleepNight], calendar: Calendar) -> SleepTiming? {
        guard nights.count >= 3 else { return nil }
        func fromNoon(_ d: Date) -> Double {
            let m = d.timeIntervalSince(calendar.startOfDay(for: d)) / 60
            return (m < 720 ? m + 1440 : m) - 720
        }
        func stats(_ xs: [Double]) -> (Double, Double) {
            let m = xs.reduce(0, +) / Double(xs.count)
            return (m, (xs.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(xs.count - 1)).squareRoot())
        }
        let (b, bsd) = stats(nights.map { fromNoon($0.start) }), (w, wsd) = stats(nights.map { fromNoon($0.end) })
        return SleepTiming(bedtime: b, wake: w, bedtimeSD: bsd, wakeSD: wsd, nights: nights.count)
    }

    /// Hours short of the target, added up over the nights given. Nights above target don't pay debt back.
    public static func debt(_ hours: [Double], targetHours: Double) -> Double {
        hours.reduce(0) { $0 + max(0, targetHours - $1) }
    }
}
