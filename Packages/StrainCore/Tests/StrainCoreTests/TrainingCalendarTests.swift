import Foundation
import Testing
@testable import StrainCore

// Same cases as web-tests/calendar.test.js.

private func calendar(firstWeekday: Int) -> Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "Australia/Melbourne")!
    c.firstWeekday = firstWeekday
    return c
}

private func day(_ c: Calendar, _ y: Int, _ m: Int, _ d: Int, hour: Int = 0) -> Date {
    c.date(from: DateComponents(year: y, month: m, day: d, hour: hour))!
}

@Test func effortBands() {
    #expect(EffortBand(effort: nil) == .unrated)
    #expect([1, 3].map { EffortBand(effort: $0) } == [.easy, .easy])
    #expect([4, 6].map { EffortBand(effort: $0) } == [.moderate, .moderate])
    #expect([7, 8].map { EffortBand(effort: $0) } == [.hard, .hard])
    #expect([9, 10].map { EffortBand(effort: $0) } == [.max, .max])
    // Every band has its own word, and harder days are darker.
    #expect(Set(EffortBand.allCases.map(\.shortLabel)).count == EffortBand.allCases.count)
    #expect(EffortBand.allCases.map(\.shade) == EffortBand.allCases.map(\.shade).sorted())
}

@Test func monthGridFillsWholeWeeksFromTheFirstWeekday() {
    let mon = calendar(firstWeekday: 2), sun = calendar(firstWeekday: 1)
    // December 2026 starts on a Tuesday and ends on a Thursday.
    let a = TrainingCalendar.month(containing: day(mon, 2026, 12, 17), entries: [], calendar: mon)
    #expect(a.count == 35)
    #expect(a.first?.date == day(mon, 2026, 11, 30) && a.last?.date == day(mon, 2027, 1, 3))
    #expect(a.filter(\.inMonth).count == 31)
    #expect(!a[0].inMonth && a[1].inMonth && a[1].date == day(mon, 2026, 12, 1))
    let b = TrainingCalendar.month(containing: day(sun, 2026, 12, 17), entries: [], calendar: sun)
    #expect(b.first?.date == day(sun, 2026, 11, 29) && b.last?.date == day(sun, 2027, 1, 2))
    // February 2026 starts on a Sunday: exactly four weeks.
    let c = TrainingCalendar.month(containing: day(sun, 2026, 2, 10), entries: [], calendar: sun)
    #expect(c.count == 28 && c.allSatisfy(\.inMonth))
}

@Test func daysCountWorkoutsAndKeepTheHardestEffort() {
    let c = calendar(firstWeekday: 2)
    let entries = [
        TrainingCalendar.Entry(date: day(c, 2026, 12, 3, hour: 7), effort: 4),
        TrainingCalendar.Entry(date: day(c, 2026, 12, 3, hour: 18), effort: 8),
        TrainingCalendar.Entry(date: day(c, 2026, 12, 3, hour: 19), effort: nil),   // Apple Health workout
        TrainingCalendar.Entry(date: day(c, 2026, 12, 5, hour: 23), effort: nil),
        TrainingCalendar.Entry(date: day(c, 2026, 11, 30, hour: 6), effort: 10),   // shown in the first week
        TrainingCalendar.Entry(date: day(c, 2026, 10, 1), effort: 5),              // another month
    ]
    let days = TrainingCalendar.month(containing: day(c, 2026, 12, 1), entries: entries, calendar: c)
    let by = Dictionary(uniqueKeysWithValues: days.map { ($0.date, $0) })
    let third = by[day(c, 2026, 12, 3)]!
    #expect(third.workouts == 3 && third.effort == 8 && third.band == .hard)
    let fifth = by[day(c, 2026, 12, 5)]!
    #expect(fifth.workouts == 1 && fifth.effort == nil && fifth.band == .unrated)
    let spill = by[day(c, 2026, 11, 30)]!
    #expect(!spill.inMonth && spill.band == .max)
    #expect(by[day(c, 2026, 12, 4)]!.band == nil)
    #expect(days.reduce(0) { $0 + $1.workouts } == 5)
}

@Test func daylightSavingDaysAreStillOneSquareEach() {
    // Melbourne's clocks go forward on 4 October 2026.
    let c = calendar(firstWeekday: 2)
    let days = TrainingCalendar.month(containing: day(c, 2026, 10, 15), entries: [
        TrainingCalendar.Entry(date: day(c, 2026, 10, 4, hour: 12), effort: 2),
    ], calendar: c)
    #expect(days.count == 35)
    #expect(Set(days.map { c.component(.day, from: $0.date) }).count == 31)
    #expect(days.first { c.component(.day, from: $0.date) == 4 && $0.inMonth }?.band == .easy)
}
