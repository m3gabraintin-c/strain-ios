import Foundation

// Pure Swift logic shared by the app. No UI, HealthKit or storage imports.

/// One calendar day of inputs. `nil` means "no data", never zero.
public struct DayMetrics: Sendable, Equatable {
    public var day: Date               // start of day in the caller's calendar
    public var hrvMs: Double?          // mean SDNN that day
    public var restingHR: Double?      // bpm
    public var sleepHours: Double?     // asleep time for the night ending this morning
    public var activeEnergyKcal: Double?
    public var strengthLoad: Double?   // sum of session minutes x effort; nil = rest day
    public var heartRate: Double?      // daily average bpm, shown in Trends only
    public var feel: Double?           // 0-100 from the daily check-in (RecommendationEngine.feelScore)
    /// Stages of the night ending this morning. With deep/REM/core recorded, sleep scores by quality, not hours alone.
    public var sleepNight: SleepNight?

    public init(day: Date, hrvMs: Double? = nil, restingHR: Double? = nil, sleepHours: Double? = nil,
                activeEnergyKcal: Double? = nil, strengthLoad: Double? = nil, heartRate: Double? = nil, feel: Double? = nil,
                sleepNight: SleepNight? = nil) {
        self.sleepNight = sleepNight
        self.day = day
        self.hrvMs = hrvMs
        self.restingHR = restingHR
        self.sleepHours = sleepHours
        self.activeEnergyKcal = activeEnergyKcal
        self.strengthLoad = strengthLoad
        self.heartRate = heartRate
        self.feel = feel
    }

    /// Measured values only: the baseline is for HRV and resting heart rate, so check-ins don't count toward it.
    var recoveryComponentCount: Int {
        [hrvMs, restingHR, sleepHours].compactMap { $0 }.count
    }
}

public enum Advice: String, Sendable, CaseIterable {
    case doMore = "Do more"
    case keepSteady = "Keep it steady"
    case doLess = "Do less"
    case rest = "Rest today"

    /// One level easier; `doLess` stays `doLess`.
    var easier: Advice {
        switch self {
        case .doMore: .keepSteady
        case .keepSteady, .doLess: .doLess
        case .rest: .rest
        }
    }
}

public enum RecoveryKind: String, Sendable, CaseIterable {
    case hrv = "Heart rate variability"
    case restingHR = "Resting heart rate"
    case sleep = "Sleep"
    case feel = "How you feel"

    public var weight: Double {
        switch self {
        case .hrv: 0.4
        case .restingHR, .sleep, .feel: 0.3
        }
    }
}

public struct ComponentScore: Sendable, Equatable {
    public var kind: RecoveryKind
    public var value: Double          // today's raw value (ms, bpm or hours)
    public var baselineMean: Double?  // nil for sleep (uses the target) and feel (already 0-100)
    public var baselineSD: Double?
    public var score: Double          // 0-100
    /// Sleep only: the SleepQuality score used instead of hours ÷ target, when the night had stages.
    public var sleepQuality: Double? = nil
}

public struct LoadResult: Sendable, Equatable {
    public var activityRatio: Double?
    public var strengthRatio: Double?
    public var ratio: Double? { [activityRatio, strengthRatio].compactMap { $0 }.max() }
}

public struct Assessment: Sendable, Equatable {
    public enum Status: Sendable, Equatable {
        case recommendation(Advice)
        case buildingBaseline(days: Int)   // fewer than 14 usable baseline days and no sleep + check-in today
        case notEnoughData                 // fewer than two recovery components today
    }

    public var status: Status
    public var recovery: Double?
    public var components: [ComponentScore]
    public var load: LoadResult
    public var reasonTexts: [CallText]     // at most two, biggest first
    public var noteTexts: [CallText]

    /// In English. The app shows `reasonTexts` and `noteTexts` through its string catalog instead.
    public var reasons: [String] { reasonTexts.map(\.english) }
    public var notes: [String] { noteTexts.map(\.english) }

    public var advice: Advice? {
        if case .recommendation(let a) = status { return a }
        return nil
    }
}

public struct RecommendationEngine: Sendable {
    public static let baselineDays = 28
    public static let minBaselineDays = 14
    public static let minLogHistoryDays = 14

    public var calendar: Calendar
    public var sleepTargetHours: Double

    public init(calendar: Calendar = .current, sleepTargetHours: Double = 8.5) {
        self.calendar = calendar
        self.sleepTargetHours = sleepTargetHours
    }

    /// - Parameters:
    ///   - days: any number of days; missing days are treated as "no data".
    ///   - firstLogDay: day of the earliest logged strength session, if any.
    ///   - sickOrInjured: the "I'm sick, sore or injured" toggle.
    public func assess(today: Date, days: [DayMetrics], firstLogDay: Date?, sickOrInjured: Bool) -> Assessment {
        let today = calendar.startOfDay(for: today)
        let byDay = index(days)
        let load = loadResult(endingBefore: today, byDay: byDay, firstLogDay: firstLogDay)

        if sickOrInjured {
            return Assessment(status: .recommendation(.rest), recovery: nil, components: [], load: load,
                              reasonTexts: [CallText("reason.sick")], noteTexts: [])
        }

        let baseline = (1...Self.baselineDays).compactMap { byDay[shift(today, -$0)] }
        let usableDays = baseline.filter { $0.recoveryComponentCount >= 2 }.count
        let baselineReady = usableDays >= Self.minBaselineDays

        // HRV and resting heart rate are compared with your own baseline, so they wait for it. Sleep and the
        // check-in are scored on their own, which lets people without a watch get advice from day one.
        let todayMetrics = byDay[today]
        var components: [ComponentScore] = []
        if baselineReady, let v = todayMetrics?.hrvMs, let c = zScored(.hrv, v, baseline.compactMap(\.hrvMs), inverted: false) {
            components.append(c)
        }
        if baselineReady, let v = todayMetrics?.restingHR, let c = zScored(.restingHR, v, baseline.compactMap(\.restingHR), inverted: true) {
            components.append(c)
        }
        if let v = todayMetrics?.sleepHours, sleepTargetHours > 0 {
            // A night with stages scores by quality (duration is 40% of it); otherwise by hours alone.
            let q = todayMetrics?.sleepNight.flatMap { $0.hasStages ? SleepQuality.assess($0, targetHours: sleepTargetHours).score : nil }
            components.append(ComponentScore(kind: .sleep, value: v, baselineMean: nil, baselineSD: nil,
                                             score: q ?? clamp(v / sleepTargetHours * 100), sleepQuality: q))
        }
        if let f = todayMetrics?.feel {
            components.append(ComponentScore(kind: .feel, value: f, baselineMean: nil, baselineSD: nil, score: clamp(f)))
        }
        let measured: [RecoveryKind] = [.hrv, .restingHR, .sleep]
        let missing = measured.filter { k in !components.contains { $0.kind == k } }.map { CallText("measure.inline.\($0.keyName)") }

        guard components.count >= 2 else {
            if !baselineReady {
                return Assessment(status: .buildingBaseline(days: usableDays), recovery: nil, components: [],
                                  load: load, reasonTexts: [], noteTexts: [])
            }
            return Assessment(status: .notEnoughData, recovery: nil, components: components, load: load, reasonTexts: [],
                              noteTexts: [CallText("note.missing", .list(missing, separator: "list.comma"))])
        }

        let totalWeight = components.reduce(0) { $0 + $1.kind.weight }
        let recovery = components.reduce(0) { $0 + $1.score * $1.kind.weight } / totalWeight

        var advice: Advice = recovery >= 67 ? .doMore : recovery >= 34 ? .keepSteady : .doLess
        var notes: [CallText] = []
        if let ratio = load.ratio {
            if ratio > 1.5 { advice = .doLess } else if ratio > 1.3 { advice = advice.easier }
        } else {
            notes.append(CallText("note.noHistory"))
        }
        if !baselineReady {
            if usableDays > 0 {
                notes.append(CallText("note.baseline", .number("\(usableDays)")))
            }
        } else if !missing.isEmpty {
            notes.append(CallText("note.absent", .list(missing, separator: "list.or")))
        }

        return Assessment(status: .recommendation(advice), recovery: recovery, components: components, load: load,
                          reasonTexts: reasons(components, load), noteTexts: notes)
    }

    /// Load ratio from complete days ending the day before `day`. Used by Today and the Trends chart.
    public func loadResult(endingBefore day: Date, days: [DayMetrics], firstLogDay: Date?) -> LoadResult {
        loadResult(endingBefore: calendar.startOfDay(for: day), byDay: index(days), firstLogDay: firstLogDay)
    }

    // MARK: - Private

    private func loadResult(endingBefore today: Date, byDay: [Date: DayMetrics], firstLogDay: Date?) -> LoadResult {
        let last7 = (1...7).map { shift(today, -$0) }
        let last28 = (1...28).map { shift(today, -$0) }

        // Active energy: days without data are skipped (watch not worn), not counted as 0.
        var activity: Double?
        let e7 = last7.compactMap { byDay[$0]?.activeEnergyKcal }
        let e28 = last28.compactMap { byDay[$0]?.activeEnergyKcal }
        if !e7.isEmpty, !e28.isEmpty, mean(e28) > 0 { activity = mean(e7) / mean(e28) }

        // Strength: rest days count as 0. Needs 14 days of log history ending yesterday.
        var strength: Double?
        if let first = firstLogDay {
            let historyDays = calendar.dateComponents([.day], from: calendar.startOfDay(for: first), to: today).day ?? 0
            if historyDays >= Self.minLogHistoryDays {
                let span = min(historyDays, 28) // don't dilute the long average before 28 days of history exist
                let s7 = last7.reduce(0) { $0 + (byDay[$1]?.strengthLoad ?? 0) } / 7
                let s28 = last28.prefix(span).reduce(0) { $0 + (byDay[$1]?.strengthLoad ?? 0) } / Double(span)
                if s28 > 0 { strength = s7 / s28 }
            }
        }
        return LoadResult(activityRatio: activity, strengthRatio: strength)
    }

    private func zScored(_ kind: RecoveryKind, _ value: Double, _ base: [Double], inverted: Bool) -> ComponentScore? {
        guard !base.isEmpty else { return nil }
        let m = mean(base)
        let sd = standardDeviation(base, mean: m)
        let z = sd > 0 ? (value - m) / sd : 0   // SD 0 scores 50
        return ComponentScore(kind: kind, value: value, baselineMean: m, baselineSD: sd,
                              score: clamp(50 + (inverted ? -25 : 25) * z))
    }

    private func reasons(_ components: [ComponentScore], _ load: LoadResult) -> [CallText] {
        var candidates: [(impact: Double, text: CallText)] = components.map { c in
            (c.kind.weight * abs(c.score - 50), describe(c))
        }
        if let ratio = load.ratio {
            let what = ratio == load.activityRatio ? "activity" : "strength"
            let impact = ratio > 1.5 ? 1000 : ratio > 1.3 ? 500 : abs(ratio - 1) * 50
            let pct = (ratio - 1) * 100
            let text = abs(pct) < 5 ? CallText("reason.load.\(what).same")
                : CallText("reason.load.\(what).\(pct > 0 ? "more" : "less")", .number(fmt(abs(pct), 0)))
            candidates.append((impact, text))
        }
        return candidates.sorted { $0.impact > $1.impact }.prefix(2).map(\.text)
    }

    private func describe(_ c: ComponentScore) -> CallText {
        switch c.kind {
        case .sleep:
            let slept = CallText.Argument.number(fmt(c.value, 1)), target = CallText.Argument.number(fmt(sleepTargetHours, 1))
            let percent = CallText.Argument.number(fmt(c.value / sleepTargetHours * 100, 0))
            if let q = c.sleepQuality { return CallText("reason.sleepQuality", slept, percent, target, .number(fmt(q, 0))) }
            return CallText("reason.sleep", slept, percent, target)
        case .feel:
            let word = c.score >= 80 ? "great" : c.score >= 60 ? "good" : c.score >= 40 ? "okay" : c.score >= 20 ? "tired" : "rough"
            return CallText("reason.feel.\(word)")
        case .hrv, .restingHR:
            let m = c.baselineMean ?? 0, sd = c.baselineSD ?? 0
            func say(_ variant: String) -> CallText {
                CallText("reason.\(c.kind.keyName).\(variant)", .number(fmt(c.value, 0)), .number(fmt(m, 0)))
            }
            guard sd > 0 else { return say("noSpread") }
            let z = abs(c.value - m) / sd
            if z < 0.5 { return say("usual") }
            let degree = z < 1 ? "little" : z < 2 ? "clearly" : "far"
            return say("\(degree).\(c.value > m ? "higher" : "lower")")
        }
    }

    /// Check-in answers, each 1-5, as a 0-100 score. Soreness counts against you.
    public static func feelScore(sleepQuality: Int, energy: Int, soreness: Int) -> Double {
        clamp(Double((sleepQuality - 1) + (energy - 1) + (5 - soreness)) / 12 * 100)
    }

    private func index(_ days: [DayMetrics]) -> [Date: DayMetrics] {
        Dictionary(days.map { (calendar.startOfDay(for: $0.day), $0) }, uniquingKeysWith: { _, last in last })
    }

    private func shift(_ day: Date, _ n: Int) -> Date { calendar.date(byAdding: .day, value: n, to: day)! }
}

func clamp(_ x: Double) -> Double { min(100, max(0, x)) }
func mean(_ xs: [Double]) -> Double { xs.reduce(0, +) / Double(xs.count) }
/// Sample standard deviation (n - 1). One value gives 0.
func standardDeviation(_ xs: [Double], mean m: Double) -> Double {
    guard xs.count > 1 else { return 0 }
    return (xs.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(xs.count - 1)).squareRoot()
}
func fmt(_ x: Double, _ digits: Int) -> String { String(format: "%.\(digits)f", x) }
