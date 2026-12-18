import Foundation

/// How hard a day's hardest workout was, for shading the training calendar. Each band has a word as well
/// as a shade, so colour is never the only signal.
public enum EffortBand: String, CaseIterable, Sendable {
    /// A workout with no effort entered: an Apple Health workout, or a session whose effort is still blank.
    case unrated, easy, moderate, hard, max

    /// Session effort 1–10: 1–3 easy, 4–6 moderate, 7–8 hard, 9–10 max. nil is unrated.
    public init(effort: Int?) {
        guard let e = effort else { self = .unrated; return }
        switch e {
        case ...3: self = .easy
        case 4...6: self = .moderate
        case 7...8: self = .hard
        default: self = .max
        }
    }

    /// Shown under the day number.
    public var shortLabel: String {
        switch self {
        case .unrated: "Done"
        case .easy: "Easy"
        case .moderate: "Mod"
        case .hard: "Hard"
        case .max: "Max"
        }
    }

    /// Read out by VoiceOver and used in the legend.
    public var label: String {
        switch self {
        case .unrated: "effort not entered"
        case .easy: "easy"
        case .moderate: "moderate"
        case .hard: "hard"
        case .max: "maximum"
        }
    }

    /// Fill opacity for the day, darker for harder days.
    public var shade: Double {
        switch self {
        case .unrated: 0.2
        case .easy: 0.35
        case .moderate: 0.55
        case .hard: 0.75
        case .max: 1
        }
    }
}

/// One square of the month grid.
public struct TrainingDay: Sendable, Equatable, Identifiable {
    /// Start of the day.
    public let date: Date
    /// False for the days of the previous and next months that fill out the first and last weeks.
    public let inMonth: Bool
    public let workouts: Int
    /// The highest effort entered that day, or nil if none was.
    public let effort: Int?

    public var id: Date { date }
    /// nil on a day with no workouts.
    public var band: EffortBand? { workouts == 0 ? nil : EffortBand(effort: effort) }
}

/// The month calendar on the Workouts tab: logged sessions and Apple Health workouts by day.
public enum TrainingCalendar {
    public struct Entry: Sendable {
        public let date: Date
        public let effort: Int?
        public init(date: Date, effort: Int?) { self.date = date; self.effort = effort }
    }

    /// Whole weeks covering the month that contains `date`, starting on the calendar's first weekday.
    public static func month(containing date: Date, entries: [Entry], calendar: Calendar = .autoupdatingCurrent) -> [TrainingDay] {
        guard let month = calendar.dateInterval(of: .month, for: date),
              let first = calendar.dateInterval(of: .weekOfYear, for: month.start)?.start,
              let lastDay = calendar.date(byAdding: .day, value: -1, to: month.end),
              let end = calendar.dateInterval(of: .weekOfYear, for: lastDay)?.end else { return [] }
        let byDay = Dictionary(grouping: entries) { calendar.startOfDay(for: $0.date) }
        var days: [TrainingDay] = []
        var d = first
        while d < end {
            let items = byDay[d] ?? []
            // Not month.contains(d): a DateInterval includes its end, which is the next month's first day.
            days.append(TrainingDay(date: d, inMonth: d >= month.start && d < month.end, workouts: items.count,
                                    effort: items.compactMap(\.effort).max()))
            guard let next = calendar.date(byAdding: .day, value: 1, to: d) else { break }
            d = next
        }
        return days
    }
}
