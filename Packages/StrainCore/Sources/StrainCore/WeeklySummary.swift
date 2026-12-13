import Foundation

/// One logged training session, reduced to what the weekly summary counts.
public struct LoggedSession: Sendable, Equatable {
    public var date: Date
    public var sets: Int

    public init(date: Date, sets: Int) {
        self.date = date
        self.sets = sets
    }
}

/// The week in numbers, for the Sunday notification and the Week screen.
public struct WeekSummary: Sendable, Equatable {
    /// Start of the first day (6 days before `lastDay`).
    public var firstDay: Date
    /// Start of the last day counted, normally the Sunday the summary is for.
    public var lastDay: Date
    /// Sessions with at least one set.
    public var sessions: Int
    public var sets: Int
    /// Mean asleep hours over the nights that have sleep; nil when none do.
    public var averageSleepHours: Double?
    public var sleepNights: Int
    /// How many days got each call. Days without a call (not enough data, building a baseline) aren't counted.
    public var calls: [Advice: Int]

    public func days(_ advice: Advice) -> Int { calls[advice] ?? 0 }

    /// The week in one line, e.g. "4 sessions, 52 sets, 7.4 h average sleep. Do more 2 days, keep steady 3, do less 1."
    public var line: String {
        let training = "\(count(sessions, "session")), \(count(sets, "set"))"
        let sleep = averageSleepHours.map { "\(fmt($0, 1)) h average sleep" } ?? "no sleep recorded"
        var parts = ["\(training), \(sleep)."]
        let names: [(advice: Advice, name: String)] = [(.doMore, "do more"), (.keepSteady, "keep steady"),
                                                        (.doLess, "do less"), (.rest, "rest")]
        var callParts: [String] = []
        for entry in names where days(entry.advice) > 0 {
            let n = days(entry.advice)
            // Only the first count says "days", like "Do more 2 days, keep steady 3".
            callParts.append(callParts.isEmpty ? "\(entry.name) \(count(n, "day"))" : "\(entry.name) \(n)")
        }
        if callParts.isEmpty {
            parts.append("No daily calls yet.")
        } else {
            parts.append(callParts.joined(separator: ", ").capitalizedFirst + ".")
        }
        return parts.joined(separator: " ")
    }
}

public enum WeeklySummaryMath {
    /// Sunday (weekday 1 in the Gregorian calendar), 6 PM local time.
    public static let weekday = 1
    public static let hour = 18

    /// The 7 days ending on `lastDay`, oldest first, each at start of day.
    public static func days(endingOn lastDay: Date, calendar: Calendar) -> [Date] {
        let end = calendar.startOfDay(for: lastDay)
        return (-6...0).map { calendar.date(byAdding: .day, value: $0, to: end)! }
    }

    /// The next Sunday 6 PM strictly after `date`.
    public static func nextFireDate(after date: Date, calendar: Calendar) -> Date {
        calendar.nextDate(after: date, matching: DateComponents(hour: hour, minute: 0, second: 0, weekday: weekday),
                          matchingPolicy: .nextTime)!
    }

    /// The Sunday a summary shown at `date` is about: today if it's Sunday, otherwise the coming Sunday.
    /// The Week screen uses this, so on a Sunday evening it matches the notification.
    public static func weekLastDay(containing date: Date, calendar: Calendar) -> Date {
        let day = calendar.startOfDay(for: date)
        if calendar.component(.weekday, from: day) == weekday { return day }
        return calendar.nextDate(after: day, matching: DateComponents(weekday: weekday), matchingPolicy: .nextTime)!
    }

    /// Summarises the 7 days ending on `lastDay`. Days after `now` are left out of the calls, since they haven't happened.
    /// - Parameters:
    ///   - days: Health days with check-ins and strength load already merged in, as Today uses them.
    ///   - sickDays: days marked sick, sore or injured (start of day), which get "Rest today".
    public static func summarize(lastDay: Date, now: Date, sessions: [LoggedSession], days: [DayMetrics],
                                 firstLogDay: Date?, sickDays: Set<Date> = [],
                                 engine: RecommendationEngine) -> WeekSummary {
        let calendar = engine.calendar
        let week = Self.days(endingOn: lastDay, calendar: calendar)
        let weekSet = Set(week)
        let today = calendar.startOfDay(for: now)

        let inWeek = sessions.filter { $0.sets > 0 && weekSet.contains(calendar.startOfDay(for: $0.date)) }
        let byDay = Dictionary(days.map { (calendar.startOfDay(for: $0.day), $0) }, uniquingKeysWith: { _, last in last })
        let sleep = week.compactMap { byDay[$0]?.sleepHours }

        var calls: [Advice: Int] = [:]
        for day in week where day <= today {
            let a = engine.assess(today: day, days: days, firstLogDay: firstLogDay, sickOrInjured: sickDays.contains(day))
            if let advice = a.advice { calls[advice, default: 0] += 1 }
        }

        return WeekSummary(firstDay: week[0], lastDay: week[6], sessions: inWeek.count,
                           sets: inWeek.reduce(0) { $0 + $1.sets },
                           averageSleepHours: sleep.isEmpty ? nil : mean(sleep), sleepNights: sleep.count,
                           calls: calls)
    }
}

private func count(_ n: Int, _ noun: String) -> String { "\(n) \(noun)\(n == 1 ? "" : "s")" }
private extension String { var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() } }
