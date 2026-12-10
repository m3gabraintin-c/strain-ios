import Foundation
import Testing
@testable import StrainCore

private var utc: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    return c
}
private func t(_ day: Int, _ hour: Double) -> Date {
    utc.date(from: DateComponents(year: 2026, month: 3, day: day))!.addingTimeInterval(hour * 3600)
}

@Test func overlappingSourcesAreMergedAndAssignedToWakeDay() {
    let watch = [DateInterval(start: t(1, 23), end: t(2, 3)), DateInterval(start: t(2, 3.5), end: t(2, 7))]
    let phone = [DateInterval(start: t(1, 23.5), end: t(2, 2))]         // fully inside the watch block
    let hours = SleepMath.hoursByWakeDay(watch + phone, calendar: utc)
    #expect(hours.count == 1)
    #expect(abs(hours[t(2, 0)]! - 7.5) < 1e-9)                         // 4 h + 3.5 h; 30 min awake gap excluded
}

@Test func separateNightsAndNapsStaySeparate() {
    let nights = [DateInterval(start: t(1, 22), end: t(2, 6)),
                  DateInterval(start: t(2, 14), end: t(2, 15)),           // nap, 8 h after waking
                  DateInterval(start: t(2, 23), end: t(3, 7))]
    let hours = SleepMath.hoursByWakeDay(nights, calendar: utc)
    #expect(hours[t(2, 0)] == 9)   // 8 h night + 1 h nap
    #expect(hours[t(3, 0)] == 8)
}
