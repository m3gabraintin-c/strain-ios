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

    /// The add sheet's shortcut lists, as food keys. No food is in more than one list.
    public struct QuickFoods: Equatable, Sendable {
        public var favourites: [String]
        public var recent: [String]
        public var frequent: [String]
    }

    /// Ranks foods for the add sheet from every logged food's key, newest first, and the starred keys, oldest star first.
    /// Favourites: last logged first, then the ones never logged. Recent: the newest `recentLimit` others.
    /// Frequent: others logged more than once, most often first (ties: newest first).
    public static func quickFoods(logged: [String], favourites: [String], recentLimit: Int = 10, frequentLimit: Int = 5) -> QuickFoods {
        var counts: [String: Int] = [:], order: [String] = []
        for key in logged {
            if counts[key] == nil { order.append(key) }
            counts[key, default: 0] += 1
        }
        var starred = Set<String>()
        let stars = favourites.filter { starred.insert($0).inserted }
        let others = order.filter { !starred.contains($0) }
        let frequent = others.enumerated().dropFirst(recentLimit).filter { counts[$0.element]! > 1 }
            .sorted { a, b in
                let (x, y) = (counts[a.element]!, counts[b.element]!)
                return x != y ? x > y : a.offset < b.offset
            }
        return QuickFoods(favourites: order.filter(starred.contains) + stars.filter { counts[$0] == nil },
                          recent: Array(others.prefix(recentLimit)),
                          frequent: frequent.prefix(frequentLimit).map(\.element))
    }

    /// The day "Copy from a date" starts on: the latest day before `day` that has the meal, else the latest later one up to today.
    /// nil when no other day has it. `loggedDays` are the days with something logged for that meal.
    public static func copySource(_ loggedDays: Set<String>, for day: String, today: String) -> String? {
        let others = loggedDays.filter { $0 != day && $0 <= today }
        return others.filter { $0 < day }.max() ?? others.max()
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
