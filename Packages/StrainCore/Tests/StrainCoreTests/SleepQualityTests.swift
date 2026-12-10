import Foundation
import Testing
@testable import StrainCore

private var utc: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }
private let night0 = Date(timeIntervalSince1970: 1_800_000_000)   // some evening, UTC
private func at(_ h: Double) -> Date { night0.addingTimeInterval(h * 3600) }
private func s(_ stage: SleepStage, _ from: Double, _ to: Double) -> (stage: SleepStage, interval: DateInterval) {
    (stage, DateInterval(start: at(from), end: at(to)))
}

@Test func stagesWinOverPlainAsleepAndAsleepWinsOverAwake() throws {
    let samples = [s(.unspecified, 0, 8),                 // iPhone: asleep all night
                   s(.core, 0, 3), s(.deep, 1, 2), s(.rem, 3, 4), s(.awake, 4, 4.5), s(.core, 4.5, 8),   // Watch
                   s(.awake, 8, 8.25)]                    // awake after the last sleep: not counted
    let night = try #require(SleepMath.nightsByWakeDay(samples, calendar: utc).values.first)
    #expect(night.hours(.deep) == 1 && night.hours(.rem) == 1)
    #expect(night.hours(.core) == 5.5)                    // 0–1, 2–3, 4.5–8
    #expect(night.hours(.unspecified) == 0.5)             // 4–4.5: the iPhone's asleep beats the Watch's awake
    #expect(night.hours(.awake) == 0)
    #expect(night.asleepHours == 8)
}

@Test func nightTotalsMatchHoursByWakeDay() {
    let samples = [s(.core, 0, 2), s(.awake, 2, 2.5), s(.deep, 2.5, 3.5), s(.rem, 3.5, 6),
                   s(.unspecified, 14, 15),               // afternoon nap, same wake day
                   s(.core, 20, 27)]                      // next night
    let nights = SleepMath.nightsByWakeDay(samples, calendar: utc)
    let hours = SleepMath.hoursByWakeDay(samples.filter { $0.stage.isAsleep }.map(\.interval), calendar: utc)
    #expect(Set(nights.keys) == Set(hours.keys))
    for (day, n) in nights { #expect(abs(n.asleepHours - hours[day]!) < 1e-9) }
    #expect(nights.values.contains { $0.hours(.awake) == 0.5 })
}

@Test func qualityRewardsTypicalStagesAndPenalisesShortBrokenSleep() {
    let good = SleepNight(wakeDay: night0, start: at(0), end: at(8.3),
                          hours: [.deep: 1.3, .rem: 1.7, .core: 5.0, .awake: 0.3])
    let q = SleepQuality.assess(good, targetHours: 8)
    #expect(q.usesStages && q.score >= 95 && q.word == "Good")

    let poor = SleepNight(wakeDay: night0, start: at(0), end: at(7),
                          hours: [.deep: 0.2, .rem: 0.5, .core: 4.3, .awake: 2])
    let p = SleepQuality.assess(poor, targetHours: 8)
    #expect(p.score < 50)
    #expect(p.notes.contains { $0.hasPrefix("Less deep") } && p.notes.contains { $0.hasPrefix("Broken") })
}

@Test func withoutStagesOnlyDurationCounts() {
    let night = SleepNight(wakeDay: night0, start: at(0), end: at(6), hours: [.unspecified: 6])
    let q = SleepQuality.assess(night, targetHours: 8)
    #expect(!q.usesStages && q.parts.map(\.name) == ["Duration"])
    #expect(q.score == 75)
    #expect(q.notes.last!.contains("No sleep stages"))
}

@Test func rulesAreAdjustable() {
    let night = SleepNight(wakeDay: night0, start: at(0), end: at(8), hours: [.deep: 0.8, .rem: 1.6, .core: 5.6])
    var rules = SleepQualityRules()
    #expect(SleepQuality.assess(night, targetHours: 8, rules: rules).parts[1].score == 0.1 / 0.13 * 100)
    rules.deepShare = 0.10...0.20
    #expect(SleepQuality.assess(night, targetHours: 8, rules: rules).parts[1].score == 100)
}

@Test func recoveryUsesQualityOnlyWhenStagesExist() {
    let day = utc.startOfDay(for: night0)
    let staged = SleepNight(wakeDay: day, start: at(0), end: at(6), hours: [.deep: 0.3, .rem: 0.6, .core: 5.1, .awake: 1])
    let engine = RecommendationEngine(calendar: utc, sleepTargetHours: 8)
    let a = engine.assess(today: day, days: [DayMetrics(day: day, sleepHours: 6, feel: 50, sleepNight: staged)], firstLogDay: nil, sickOrInjured: false)
    let sleep = a.components.first { $0.kind == .sleep }!
    #expect(sleep.sleepQuality == SleepQuality.assess(staged, targetHours: 8).score && sleep.score == sleep.sleepQuality)
    let plain = SleepNight(wakeDay: day, start: at(0), end: at(6), hours: [.unspecified: 6])
    let b = engine.assess(today: day, days: [DayMetrics(day: day, sleepHours: 6, feel: 50, sleepNight: plain)], firstLogDay: nil, sickOrInjured: false)
    #expect(b.components.first { $0.kind == .sleep }!.score == 75)
}

@Test func timingAveragesAcrossMidnight() throws {
    let base = utc.startOfDay(for: night0)
    let nights = [(-60.0, 420.0), (60, 480), (0, 450)].enumerated().map { i, t in
        let d = base.addingTimeInterval(Double(i) * 86400)
        return SleepNight(wakeDay: d, start: d.addingTimeInterval(t.0 * 60), end: d.addingTimeInterval(t.1 * 60), hours: [.core: 7])
    }
    let t = try #require(SleepMath.timing(nights, calendar: utc))
    #expect(t.bedtime == 720 && t.bedtimeSD == 60)   // midnight, ± 1 h: 11 pm and 1 am don't average to noon
    #expect(t.wake == 1170 && t.wakeSD == 30)        // 7:30 am
    #expect(t.word == "Fairly steady")
    #expect(SleepMath.timing(Array(nights.prefix(2)), calendar: utc) == nil)
    #expect(SleepMath.debt([7, 9, 6.5], targetHours: 8) == 2.5)
}

@Test func oneRepMaxOnlyInReliableRange() {
    #expect(ProgressMath.estimatedOneRepMax(weightKg: 100, reps: 1) == 100)
    #expect(ProgressMath.estimatedOneRepMax(weightKg: 90, reps: 10) == 120)
    #expect(ProgressMath.estimatedOneRepMax(weightKg: 50, reps: 20) == nil)
    #expect(ProgressMath.estimatedOneRepMax(weightKg: 0, reps: 5) == nil)
}
