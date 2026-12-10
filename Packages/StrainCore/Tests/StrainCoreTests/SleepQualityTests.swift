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
