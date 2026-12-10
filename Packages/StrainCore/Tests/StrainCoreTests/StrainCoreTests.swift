import Foundation
import Testing
@testable import StrainCore

// All fixtures are made up.
private var utc: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    return c
}
private let today = utc.date(from: DateComponents(year: 2026, month: 3, day: 1))!
private func day(_ offset: Int) -> Date { utc.date(byAdding: .day, value: offset, to: today)! }

/// 28 baseline days: HRV 50/60 (mean 55), resting HR 55/57 (mean 56), 8 h sleep, 500 kcal.
private func baseline(count: Int = 28, hrv: ((Int) -> Double?)? = nil, energy: ((Int) -> Double?)? = nil) -> [DayMetrics] {
    (1...count).map { i in
        DayMetrics(day: day(-i),
                   hrvMs: hrv.map { $0(i) } ?? (i.isMultiple(of: 2) ? 50 : 60),
                   restingHR: i.isMultiple(of: 2) ? 55 : 57,
                   sleepHours: 8,
                   activeEnergyKcal: energy.map { $0(i) } ?? 500)
    }
}
private let engine = RecommendationEngine(calendar: utc, sleepTargetHours: 8.5)
private let goodDay = DayMetrics(day: today, hrvMs: 70, restingHR: 53, sleepHours: 8.5)

@Test func highRecoveryDoesMore() {
    let a = engine.assess(today: today, days: baseline() + [goodDay], firstLogDay: nil, sickOrInjured: false)
    #expect(a.advice == .doMore)
    #expect(a.recovery! >= 67)
    #expect(a.reasons.count == 2)
    #expect(a.load.activityRatio == 1)
}

@Test func lowRecoveryDoesLess() {
    let bad = DayMetrics(day: today, hrvMs: 40, restingHR: 60, sleepHours: 4)
    let a = engine.assess(today: today, days: baseline() + [bad], firstLogDay: nil, sickOrInjured: false)
    #expect(a.advice == .doLess)
    #expect(a.recovery! < 34)
}

@Test func loadAbove1_3DropsOneLevel() throws {
    let days = baseline(energy: { $0 <= 7 ? 800 : 500 }) + [goodDay]
    let a = engine.assess(today: today, days: days, firstLogDay: nil, sickOrInjured: false)
    let ratio = try #require(a.load.ratio)
    #expect(ratio > 1.3 && ratio <= 1.5)
    #expect(a.advice == .keepSteady)
    #expect(a.reasons.first!.hasPrefix("Your activity over the last 7 days was"))
}

@Test func loadAbove1_5AlwaysDoesLess() {
    let days = baseline(energy: { $0 <= 7 ? 1200 : 500 }) + [goodDay]
    let a = engine.assess(today: today, days: days, firstLogDay: nil, sickOrInjured: false)
    #expect(a.load.ratio! > 1.5)
    #expect(a.advice == .doLess)
}

@Test func noLoadDataUsesRecoveryAloneAndSaysSo() {
    let days = baseline(energy: { _ in nil }) + [goodDay]
    let a = engine.assess(today: today, days: days, firstLogDay: nil, sickOrInjured: false)
    #expect(a.load.ratio == nil)
    #expect(a.advice == .doMore)
    #expect(a.notes.contains { $0.contains("recovery only") })
}

@Test func missingHRVReweightsOthers() {
    let noHRV = DayMetrics(day: today, hrvMs: nil, restingHR: 53, sleepHours: 4.25) // RHR 100, sleep 50
    let a = engine.assess(today: today, days: baseline() + [noHRV], firstLogDay: nil, sickOrInjured: false)
    #expect(!a.components.contains { $0.kind == .hrv })
    #expect(abs(a.recovery! - 75) < 0.001)
    #expect(a.advice == .doMore)
}

@Test func zeroStandardDeviationScores50() {
    let flat = baseline(hrv: { _ in 55 })
    let t = DayMetrics(day: today, hrvMs: 90, restingHR: 56, sleepHours: 4.25)
    let a = engine.assess(today: today, days: flat + [t], firstLogDay: nil, sickOrInjured: false)
    let hrv = a.components.first { $0.kind == .hrv }!
    #expect(hrv.baselineSD == 0)
    #expect(hrv.score == 50)
    #expect(abs(a.recovery! - 50) < 0.001)
}

@Test func under14DaysIsBuildingBaseline() {
    let a = engine.assess(today: today, days: baseline(count: 13) + [goodDay], firstLogDay: nil, sickOrInjured: false)
    #expect(a.status == .buildingBaseline(days: 13))
    #expect(a.advice == nil)
    #expect(a.recovery == nil)
}

@Test func fewerThanTwoComponentsTodayGivesNoScore() {
    let one = DayMetrics(day: today, sleepHours: 8)
    let a = engine.assess(today: today, days: baseline() + [one], firstLogDay: nil, sickOrInjured: false)
    #expect(a.status == .notEnoughData)
    #expect(a.recovery == nil)
}

@Test func sickOverrideBeatsEverythingIncludingMissingData() {
    let a = engine.assess(today: today, days: [], firstLogDay: nil, sickOrInjured: true)
    #expect(a.advice == .rest)
    let b = engine.assess(today: today, days: baseline() + [goodDay], firstLogDay: nil, sickOrInjured: true)
    #expect(b.advice == .rest)
}

@Test func strengthRatioNeeds14DaysOfHistoryAndRestDaysCountAsZero() {
    // 20 days of history: 60-load sessions every other day, then 4 sessions of 100 in the last 7 days.
    let logs = (1...20).map { i in
        DayMetrics(day: day(-i), strengthLoad: i <= 7 ? ([1, 2, 4, 6].contains(i) ? 100 : nil) : (i.isMultiple(of: 2) ? 60 : nil))
    }
    let r = engine.loadResult(endingBefore: today, days: logs, firstLogDay: day(-20))
    // 7-day: 400/7. 20-day span: (400 + 7*60)/20 = 41.
    #expect(abs(r.strengthRatio! - (400.0 / 7) / 41) < 1e-9)
    #expect(engine.loadResult(endingBefore: today, days: logs, firstLogDay: day(-13)).strengthRatio == nil)
}

@Test func noWatchSleepAndCheckInGiveAdviceOnDayOne() {
    let feel = RecommendationEngine.feelScore(sleepQuality: 5, energy: 4, soreness: 1)   // 11/12
    let t = DayMetrics(day: today, sleepHours: 8.5, feel: feel)
    let a = engine.assess(today: today, days: [t], firstLogDay: nil, sickOrInjured: false)
    #expect(a.advice == .doMore)
    #expect(a.components.map(\.kind) == [.sleep, .feel])
    #expect(a.notes == ["No training history yet, so this is based on recovery only."])
}

@Test func checkInAloneIsNotEnough() {
    let a = engine.assess(today: today, days: [DayMetrics(day: today, feel: 90)], firstLogDay: nil, sickOrInjured: false)
    #expect(a.status == .buildingBaseline(days: 0))
}

@Test func watchMeasuresWaitForTheirBaseline() {
    let t = DayMetrics(day: today, hrvMs: 70, restingHR: 53, sleepHours: 8.5, feel: 50)
    let a = engine.assess(today: today, days: baseline(count: 5) + [t], firstLogDay: nil, sickOrInjured: false)
    #expect(a.components.map(\.kind) == [.sleep, .feel])
    #expect(a.notes.contains { $0.contains("(5/14)") })
}

@Test func feelScoreRange() {
    #expect(RecommendationEngine.feelScore(sleepQuality: 1, energy: 1, soreness: 5) == 0)
    #expect(RecommendationEngine.feelScore(sleepQuality: 5, energy: 5, soreness: 1) == 100)
    #expect(RecommendationEngine.feelScore(sleepQuality: 3, energy: 3, soreness: 3) == 50)
}

@Test func reasonsUsePlainWords() {
    let a = engine.assess(today: today, days: baseline() + [goodDay], firstLogDay: nil, sickOrInjured: false)
    #expect(a.reasons.allSatisfy { !$0.contains("SD") && !$0.contains("x your") })
    #expect(a.reasons.contains { $0.hasPrefix("Heart rate variability is 70 ms, far higher than your usual 55 ms") })
}
