import Foundation

/// Calorie tracker maths. Days are "YYYY-MM-DD" keys; the web version's engine.js mirrors every function here.
public enum FoodMath {
    public static let kJPerKcal = 4.184
    /// Typical adult ranges; anything outside is almost certainly a typo or the wrong unit.
    public static let weightRangeKg = 25.0...350.0
    public static let heightRangeCm = 100.0...250.0
    /// Smoothing for the weight trend: each weigh-in moves the trend 10% of the way (as in The Hacker's Diet).
    public static let trendAlpha = 0.1

    public enum ProfileProblem: Equatable, Sendable { case weight, height }

    /// The first problem with a typed weight and height, or nil when both are numbers in range.
    public static func check(weightKg: Double?, heightCm: Double?) -> ProfileProblem? {
        guard let w = weightKg, w.isFinite, weightRangeKg.contains(w) else { return .weight }
        guard let h = heightCm, h.isFinite, heightRangeCm.contains(h) else { return .height }
        return nil
    }

    public static func bmi(weightKg: Double, heightCm: Double) -> Double {
        weightKg / pow(heightCm / 100, 2)
    }

    /// A food's value per 100 g (or mL) scaled to the amount eaten.
    public static func scaled(_ per100: Double, amount: Double) -> Double { per100 * amount / 100 }

    /// Calories you can still eat today. Exercise counts only when you choose to add it.
    public static func remaining(targetKcal: Double, eatenKcal: Double, exerciseKcal: Double, exerciseInBudget: Bool) -> Double {
        targetKcal + (exerciseInBudget ? exerciseKcal : 0) - eatenKcal
    }

    /// What the Today screen's food card shows for one day.
    public struct DaySummary: Equatable, Sendable {
        public var proteinG: Double
        /// nil when no protein target is set.
        public var proteinTargetG: Double?
        public var kcalLeft: Double
        /// Protein eaten as a share of the target, 0...1; nil without a target.
        public var proteinShare: Double? { proteinTargetG.map { min(1, proteinG / $0) } }
    }

    /// Protein eaten against its target, and energy left, from a day's entries. A target of 0 or less means not set.
    public static func daySummary(entries: [(kcal: Double, proteinG: Double?)], exerciseKcal: Double, targetKcal: Double,
                                  targetProteinG: Double?, exerciseInBudget: Bool) -> DaySummary {
        let eaten = entries.reduce(0) { $0 + $1.kcal }
        return DaySummary(proteinG: entries.reduce(0) { $0 + ($1.proteinG ?? 0) },
                          proteinTargetG: targetProteinG.flatMap { $0 > 0 ? $0 : nil },
                          kcalLeft: remaining(targetKcal: targetKcal, eatenKcal: eaten, exerciseKcal: exerciseKcal, exerciseInBudget: exerciseInBudget))
    }

    /// Smoothed weight after each weigh-in, oldest first. Daily weights jump with water; the trend shows the direction.
    /// shortcut: missing days are skipped, not interpolated; fine for weigh-ins most mornings.
    public static func weightTrend(_ weights: [Double]) -> [Double] {
        var out: [Double] = []
        for w in weights { out.append(out.last.map { $0 + trendAlpha * (w - $0) } ?? w) }
        return out
    }

    /// Change in trend weight per week over the last 28 days, or nil with fewer than two weigh-ins a week apart.
    public static func trendPerWeek(_ weighIns: [(day: String, kg: Double)]) -> Double? {
        let sorted = weighIns.sorted { $0.day < $1.day }
        guard let last = sorted.last, let lastDay = dayNumber(last.day) else { return nil }
        let trend = weightTrend(sorted.map(\.kg))
        let window = sorted.indices.filter { i in dayNumber(sorted[i].day).map { lastDay - $0 <= 28 } ?? false }
        guard let first = window.first, let firstDay = dayNumber(sorted[first].day), lastDay - firstDay >= 7 else { return nil }
        return (trend[trend.count - 1] - trend[first]) / Double(lastDay - firstDay) * 7
    }

    /// Days in a row with something logged, counting back from today, or from yesterday while today is still empty.
    public static func loggingStreak(_ loggedDays: Set<String>, today: String) -> Int {
        guard var n = dayNumber(today) else { return 0 }
        if !loggedDays.contains(today) { n -= 1 }
        var count = 0
        while loggedDays.contains(dayKey(n)) { count += 1; n -= 1 }
        return count
    }

    /// Days since 1970-01-01 for a "YYYY-MM-DD" key.
    public static func dayNumber(_ key: String) -> Int? {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        var c = DateComponents(); (c.year, c.month, c.day) = (p[0], p[1], p[2])
        return utc.date(from: c).map { Int(($0.timeIntervalSince1970 / 86400).rounded()) }
    }

    public static func dayKey(_ number: Int) -> String {
        let c = utc.dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: Double(number) * 86400))
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    private static let utc: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        return cal
    }()
}
