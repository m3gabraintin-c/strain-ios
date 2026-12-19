import Foundation
import Testing
@testable import StrainCore

private func calendar(_ zone: String) -> Calendar {
    var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: zone)!; return c
}

/// A night that ends on `day` (y, m, d), from `bed` to `wake`, given as clock times in hours (bed can be negative: -1 = 11 pm the evening before).
private func night(_ cal: Calendar, _ y: Int, _ m: Int, _ d: Int, bed: Double, wake: Double) -> SleepNight {
    let day = cal.date(from: DateComponents(year: y, month: m, day: d))!
    func clock(_ h: Double) -> Date {
        let base = h < 0 ? cal.date(byAdding: .day, value: -1, to: day)! : day
        let hh = h < 0 ? h + 24 : h
        return cal.date(bySettingHour: Int(hh), minute: Int((hh - Double(Int(hh))) * 60), second: 0, of: base)!
    }
    return SleepNight(wakeDay: day, start: clock(bed), end: clock(wake), hours: [.core: wake - bed])
}

@Test func sameClockTimesEveryNightAreSteady() throws {
    let utc = calendar("UTC")
    let nights = (1...14).map { night(utc, 2026, 5, $0, bed: -1, wake: 7) }
    let t = try #require(SleepMath.timing(nights, calendar: utc))
    #expect(t.bedtime == 660 && t.bedtimeSD == 0)
    #expect(t.wake == 1140 && t.wakeSD == 0)
    #expect(t.variation == 0 && t.word == "Steady")
    #expect(t.sentence == "Over 14 nights, your bedtime varied by about 0 min and your wake time by about 0 min, so your sleep times are steady.")
}

@Test func missingNightsAreLeftOutNotZero() throws {
    let utc = calendar("UTC")
    // 14-night window with only 4 nights recorded: the gaps change nothing.
    let sparse = [1, 5, 9, 14].map { night(utc, 2026, 5, $0, bed: -0.5, wake: 6.5) }
    let t = try #require(SleepMath.timing(sparse, calendar: utc))
    #expect(t.nights == 4 && t.bedtimeSD == 0 && t.bedtime == 690)
    #expect(SleepMath.timing(Array(sparse.prefix(2)), calendar: utc) == nil)
    #expect(SleepMath.timing([], calendar: utc) == nil)
}

@Test func bedtimesEitherSideOfMidnight() throws {
    let utc = calendar("UTC")
    // 10:30 pm, 1:30 am, 12 am: averages to midnight, not to the middle of the day.
    let nights = [night(utc, 2026, 5, 1, bed: -1.5, wake: 6), night(utc, 2026, 5, 2, bed: 1.5, wake: 9), night(utc, 2026, 5, 3, bed: 0, wake: 7.5)]
    let t = try #require(SleepMath.timing(nights, calendar: utc))
    #expect(t.bedtime == 720 && t.bedtimeSD == 90)
    #expect(t.wake == 1170 && t.wakeSD == 90)
    #expect(t.word == "Irregular")
    #expect(t.sentence.hasSuffix("by about 90 min, so your sleep times are irregular."))
}

@Test func boundariesOfTheWords() {
    #expect(SleepTiming(bedtime: 0, wake: 0, bedtimeSD: 20, wakeSD: 40, nights: 5).word == "Steady")          // 30
    #expect(SleepTiming(bedtime: 0, wake: 0, bedtimeSD: 30, wakeSD: 31, nights: 5).word == "Fairly steady")   // 30.5
    #expect(SleepTiming(bedtime: 0, wake: 0, bedtimeSD: 60, wakeSD: 60, nights: 5).word == "Fairly steady")
    #expect(SleepTiming(bedtime: 0, wake: 0, bedtimeSD: 60, wakeSD: 61, nights: 5).word == "Irregular")
}

@Test func daylightSavingDaysUseTheClock() throws {
    let mel = calendar("Australia/Melbourne")
    // Clocks go back at 3 am on Sunday 5 April 2026 and forward at 2 am on Sunday 4 October 2026.
    // Waking at 7 am on those days is still 7 am, not 8 am or 6 am.
    let nights = [night(mel, 2026, 4, 4, bed: -1, wake: 7), night(mel, 2026, 4, 5, bed: -1, wake: 7), night(mel, 2026, 4, 6, bed: -1, wake: 7),
                  night(mel, 2026, 10, 4, bed: -1, wake: 7)]
    let t = try #require(SleepMath.timing(nights, calendar: mel))
    #expect(t.wake == 1140 && t.wakeSD == 0)
    #expect(t.bedtime == 660 && t.bedtimeSD == 0)
    #expect(SleepMath.minutesFromNoon(nights[1].end, calendar: mel) == 1140)
}
