import Foundation
import Testing
@testable import StrainCore

// The recommendation rules from the "How this works" screen, one test per rule, checked at their exact edges.
// Same cases as web-tests/rules.test.js: if one fails, the test name says which rule changed.
// All fixtures are made up.

private let cal: Calendar = {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    return c
}()
private let today = cal.date(from: DateComponents(year: 2026, month: 3, day: 1))!
private func ago(_ n: Int) -> Date { cal.date(byAdding: .day, value: -n, to: today)! }
private let engine = RecommendationEngine(calendar: cal, sleepTargetHours: 8.5)

/// No watch: sleep at 100% of the 8.5 h target (score 100) or 0 h (score 0), plus a check-in. Recovery = (sleep + feel) / 2.
private func dayOne(_ sleepHours: Double, _ feel: Double) -> DayMetrics {
    DayMetrics(day: today, sleepHours: sleepHours, feel: feel)
}
/// 14 days of logs: load `recent` on days 1-7, `older` on days 8-14. Strength ratio = 2 * recent / (recent + older).
private func logs(_ recent: Double, _ older: Double) -> [DayMetrics] {
    (1...14).map { DayMetrics(day: ago($0), strengthLoad: $0 <= 7 ? recent : older) }
}

@Test func recoveryOfExactly67IsDoMore() {
    // 6.7 h of a 10 h target scores 67; (67 + 67) / 2 lands on 67 with no rounding error.
    let e = RecommendationEngine(calendar: cal, sleepTargetHours: 10)
    let at = e.assess(today: today, days: [DayMetrics(day: today, sleepHours: 6.7, feel: 67)], firstLogDay: nil, sickOrInjured: false)
    #expect(at.recovery == 67)
    #expect(at.advice == .doMore)
    let below = e.assess(today: today, days: [DayMetrics(day: today, sleepHours: 6.7, feel: 66)], firstLogDay: nil, sickOrInjured: false)
    #expect(below.advice == .keepSteady)
}

@Test func recoveryOfExactly34IsKeepSteady() {
    let at = engine.assess(today: today, days: [dayOne(0, 68)], firstLogDay: nil, sickOrInjured: false)
    #expect(at.recovery == 34)
    #expect(at.advice == .keepSteady)
    #expect(engine.assess(today: today, days: [dayOne(0, 67)], firstLogDay: nil, sickOrInjured: false).advice == .doLess)
}

@Test func loadRatioOfExactly1_3ChangesNothingAbove1_3DropsOneLevel() {
    func run(_ recent: Double, _ older: Double) -> Assessment {
        engine.assess(today: today, days: logs(recent, older) + [dayOne(8.5, 100)], firstLogDay: ago(14), sickOrInjured: false)
    }
    let at = run(13, 7)
    #expect(at.recovery == 100)
    #expect(at.load.strengthRatio == 1.3)
    #expect(at.advice == .doMore)
    let above = run(131, 69)
    #expect(above.load.strengthRatio == 1.31)
    #expect(above.advice == .keepSteady)
}

@Test func loadRatioOfExactly1_5DropsOneLevelAbove1_5IsAlwaysDoLess() {
    func advice(_ recent: Double, _ older: Double) -> Advice? {
        engine.assess(today: today, days: logs(recent, older) + [dayOne(8.5, 100)], firstLogDay: ago(14), sickOrInjured: false).advice
    }
    #expect(advice(15, 5) == .keepSteady)
    #expect(advice(151, 49) == .doLess)
}

@Test func strengthRatioNeeds14DaysOfHistoryNot13() {
    #expect(engine.loadResult(endingBefore: today, days: logs(15, 5), firstLogDay: ago(14)).strengthRatio == 1.5)
    #expect(engine.loadResult(endingBefore: today, days: logs(15, 5), firstLogDay: ago(13)).strengthRatio == nil)
}

@Test func loadUsesTheDaysBeforeTodayNeverToday() {
    let days = logs(10, 10).filter { $0.day != ago(1) } + [
        DayMetrics(day: today, activeEnergyKcal: 5000, strengthLoad: 1000),
        DayMetrics(day: ago(1), activeEnergyKcal: 500, strengthLoad: 10),
    ]
    let r = engine.loadResult(endingBefore: today, days: days, firstLogDay: ago(14))
    #expect(r.strengthRatio == 1)
    #expect(r.activityRatio == 1)
}

@Test func daysWithoutActiveEnergyAreSkippedNotCountedAsZero() {
    // Watch worn only on day 1 (600 kcal) and day 20 (400 kcal): 600 / 500.
    let days = [DayMetrics(day: ago(1), activeEnergyKcal: 600), DayMetrics(day: ago(20), activeEnergyKcal: 400)]
    #expect(engine.loadResult(endingBefore: today, days: days, firstLogDay: nil).activityRatio == 1.2)
}

@Test func baselineCountsThe28DaysBeforeTodaySoDay29DoesNotCount() {
    func watchDays(from: Int) -> [DayMetrics] {
        (0..<14).map { DayMetrics(day: ago(from + $0), hrvMs: 50 + Double($0 % 2) * 10, restingHR: 56, sleepHours: 8) }
    }
    let t = DayMetrics(day: today, hrvMs: 55, restingHR: 56, sleepHours: 8.5)
    let inside = engine.assess(today: today, days: watchDays(from: 15) + [t], firstLogDay: nil, sickOrInjured: false)
    #expect(inside.advice != nil)
    #expect(inside.components.map(\.kind) == [.hrv, .restingHR, .sleep])
    let outside = engine.assess(today: today, days: watchDays(from: 16) + [t], firstLogDay: nil, sickOrInjured: false)
    #expect(outside.status == .buildingBaseline(days: 13))
}

@Test func baselineDayNeedsTwoMeasuresAndCheckInDoesNotCount() {
    let days = (1...14).map { DayMetrics(day: ago($0), hrvMs: 50, feel: 80) }
    let a = engine.assess(today: today, days: days + [DayMetrics(day: today, hrvMs: 50, restingHR: 56)],
                          firstLogDay: nil, sickOrInjured: false)
    #expect(a.status == .buildingBaseline(days: 0))
}

@Test func napCountsInHoursButIsNotTheBedtimeOrWakeTime() throws {
    func at(_ h: Double) -> Date { today.addingTimeInterval(h * 3600) }
    func check(_ sleeps: [(Double, Double)], from: Double, to: Double, hours: Double) throws {
        let samples = sleeps.map { (stage: SleepStage.core, interval: DateInterval(start: at($0.0), end: at($0.1))) }
        let night = try #require(SleepMath.nightsByWakeDay(samples, calendar: cal)[today])
        #expect(night.start == at(from) && night.end == at(to))
        #expect(abs(night.asleepHours - hours) < 1e-9)
    }
    try check([(-2, 6), (14, 15.5)], from: -2, to: 6, hours: 9.5)       // afternoon nap
    try check([(0.5, 1.5), (6, 14)], from: 6, to: 14, hours: 9)         // short sleep well before the main one
    try check([(-2, 1), (5, 9)], from: -2, to: 9, hours: 7)             // exactly 4 hours awake: one night
    try check([(-2, 1), (5.1, 9.1)], from: 5.1, to: 9.1, hours: 7)      // more than 4 hours awake
}
