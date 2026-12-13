import Foundation
import Testing
@testable import StrainCore

// All fixtures are made up.
private var melbourne: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "Australia/Melbourne")!
    return c
}
private let cal = melbourne
private func date(_ y: Int, _ m: Int, _ d: Int, _ h: Int = 0, _ min: Int = 0) -> Date {
    cal.date(from: DateComponents(year: y, month: m, day: d, hour: h, minute: min))!
}
/// Sunday 1 March 2026; the week is Mon 23 Feb – Sun 1 Mar.
private let sunday = date(2026, 3, 1)
private func day(_ offset: Int) -> Date { cal.date(byAdding: .day, value: offset, to: sunday)! }
private let engine = RecommendationEngine(calendar: cal, sleepTargetHours: 8)

@Test func weekIsTheSevenDaysEndingOnSunday() {
    let week = WeeklySummaryMath.days(endingOn: date(2026, 3, 1, 18), calendar: cal)
    #expect(week.count == 7)
    #expect(week.first == date(2026, 2, 23))
    #expect(week.last == sunday)
    #expect(cal.component(.weekday, from: week.first!) == 2)   // Monday
}

@Test func nextFireDateIsSundaySixPM() {
    // Wednesday morning -> this Sunday.
    #expect(WeeklySummaryMath.nextFireDate(after: date(2026, 2, 25, 9), calendar: cal) == date(2026, 3, 1, 18))
    // Sunday before 6 PM -> the same evening.
    #expect(WeeklySummaryMath.nextFireDate(after: date(2026, 3, 1, 17, 59), calendar: cal) == date(2026, 3, 1, 18))
    // Sunday at or after 6 PM -> next week.
    #expect(WeeklySummaryMath.nextFireDate(after: date(2026, 3, 1, 18), calendar: cal) == date(2026, 3, 8, 18))
}

@Test func nextFireDateKeepsSixPMLocalAcrossDaylightSaving() {
    // Melbourne leaves daylight saving on Sunday 5 April 2026 at 3 AM.
    let fire = WeeklySummaryMath.nextFireDate(after: date(2026, 4, 1, 12), calendar: cal)
    #expect(cal.dateComponents([.month, .day, .hour, .minute], from: fire) == DateComponents(month: 4, day: 5, hour: 18, minute: 0))
}

@Test func weekLastDayIsTodayOnSundayElseComingSunday() {
    #expect(WeeklySummaryMath.weekLastDay(containing: date(2026, 3, 1, 20), calendar: cal) == sunday)
    #expect(WeeklySummaryMath.weekLastDay(containing: date(2026, 2, 23, 7), calendar: cal) == sunday)
    #expect(WeeklySummaryMath.weekLastDay(containing: date(2026, 2, 28, 23, 59), calendar: cal) == sunday)
}

@Test func countsSessionsAndSetsInsideTheWeekOnly() {
    let sessions = [
        LoggedSession(date: date(2026, 2, 22, 18), sets: 9),   // previous Sunday: outside
        LoggedSession(date: date(2026, 2, 23, 7), sets: 12),   // Monday
        LoggedSession(date: date(2026, 2, 26, 19), sets: 15),  // Thursday
        LoggedSession(date: date(2026, 2, 27, 12), sets: 0),   // started, nothing logged: not a session
        LoggedSession(date: date(2026, 3, 1, 23, 30), sets: 4),  // Sunday night
        LoggedSession(date: date(2026, 3, 2, 0, 30), sets: 8),   // next Monday: outside
    ]
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: sessions, days: [],
                                        firstLogDay: nil, engine: engine)
    #expect(s.sessions == 3)
    #expect(s.sets == 31)
    #expect(s.firstDay == date(2026, 2, 23) && s.lastDay == sunday)
}

@Test func averageSleepSkipsNightsWithoutSleep() throws {
    let days = [
        DayMetrics(day: day(-6), sleepHours: 7),
        DayMetrics(day: day(-4), sleepHours: 8),
        DayMetrics(day: day(-2)),                       // no sleep that night
        DayMetrics(day: day(0), sleepHours: 6.5),
        DayMetrics(day: day(-7), sleepHours: 2),        // outside the week
    ]
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: [], days: days,
                                        firstLogDay: nil, engine: engine)
    #expect(s.sleepNights == 3)
    #expect(abs(try #require(s.averageSleepHours) - 7.1666) < 0.001)
}

@Test func noSleepGivesNil() {
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: [], days: [],
                                        firstLogDay: nil, engine: engine)
    #expect(s.averageSleepHours == nil)
    #expect(s.sleepNights == 0)
    #expect(s.calls.isEmpty)
}

@Test func callsMatchTheEngineDayByDay() {
    // Sleep and check-in only, so every day gets a call without a baseline.
    // feel 90 + sleep 8/8 -> do more; feel 50 + sleep 4/8 -> keep steady; feel 0 + 2 h -> do less.
    let pattern: [(Double, Double)] = [(8, 90), (8, 90), (4, 50), (2, 0), (8, 90), (4, 50), (4, 50)]
    let days = pattern.enumerated().map { i, p in DayMetrics(day: day(i - 6), sleepHours: p.0, feel: p.1) }
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: [], days: days,
                                        firstLogDay: nil, engine: engine)
    for (i, d) in WeeklySummaryMath.days(endingOn: sunday, calendar: cal).enumerated() {
        #expect(engine.assess(today: d, days: days, firstLogDay: nil, sickOrInjured: false).advice != nil, "day \(i)")
    }
    #expect(s.days(.doMore) == 3)
    #expect(s.days(.keepSteady) == 3)
    #expect(s.days(.doLess) == 1)
    #expect(s.days(.rest) == 0)
}

@Test func sickDaysCountAsRest() {
    let days = (0..<7).map { DayMetrics(day: day(-$0), sleepHours: 8, feel: 90) }
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: [], days: days,
                                        firstLogDay: nil, sickDays: [day(-3)], engine: engine)
    #expect(s.days(.rest) == 1)
    #expect(s.days(.doMore) == 6)
}

@Test func daysAfterNowGetNoCall() {
    // Shown on Wednesday: Thursday to Sunday haven't happened yet.
    let days = (0..<7).map { DayMetrics(day: day(-$0), sleepHours: 8, feel: 90) }
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 2, 25, 10), sessions: [], days: days,
                                        firstLogDay: nil, engine: engine)
    #expect(s.days(.doMore) == 3)
}

@Test func daysWithoutEnoughDataGetNoCall() {
    // Sleep alone is one component, so no call.
    let days = (0..<7).map { DayMetrics(day: day(-$0), sleepHours: 8) }
    let s = WeeklySummaryMath.summarize(lastDay: sunday, now: date(2026, 3, 1, 18), sessions: [], days: days,
                                        firstLogDay: nil, engine: engine)
    #expect(s.calls.isEmpty)
    #expect(s.line.hasSuffix("No daily calls yet."))
}

@Test func lineReadsInPlainWords() {
    let s = WeekSummary(firstDay: day(-6), lastDay: sunday, sessions: 4, sets: 52, averageSleepHours: 7.44, sleepNights: 7,
                        calls: [.doMore: 2, .keepSteady: 3, .doLess: 1])
    #expect(s.line == "4 sessions, 52 sets, 7.4 h average sleep. Do more 2 days, keep steady 3, do less 1.")
}

@Test func lineHandlesSingularsMissingSleepAndRest() {
    let s = WeekSummary(firstDay: day(-6), lastDay: sunday, sessions: 1, sets: 1, averageSleepHours: nil, sleepNights: 0,
                        calls: [.keepSteady: 1, .rest: 2])
    #expect(s.line == "1 session, 1 set, no sleep recorded. Keep steady 1 day, rest 2.")
}
