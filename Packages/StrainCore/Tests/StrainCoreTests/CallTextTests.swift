import Foundation
import Testing
@testable import StrainCore

// Same cases as web-tests/messages.test.js, plus the keys' names in Swift.

@Test func templatesFillArgumentsInAnyOrder() {
    let t = CallText("reason.sleep", .number("6.9"), .number("81"), .number("8.5"))
    #expect(t.english == "You slept 6.9 h, 81% of your 8.5 h target.")
    #expect(t.text(decimalSeparator: ",") { _ in "%3$@ / %1$@ (%2$@%%) %4$@ 100%" } == "8,5 / 6,9 (81%) %4$@ 100%")
}

@Test func listsTranslateTheirNamesAndSeparator() {
    let t = CallText("note.absent", .list([CallText("measure.inline.hrv"), CallText("measure.inline.sleep")], separator: "list.or"))
    #expect(t.english == "No heart rate variability or sleep today, so the other measures count more.")
    let marked = t.text { "[\(CallText.english[$0]!)]" }
    #expect(marked == "[No [heart rate variability][ or ][sleep] today, so the other measures count more.]")
}

@Test func baselineWithNoSpreadSaysTheUsualValue() {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(identifier: "UTC")!
    let today = cal.date(from: DateComponents(year: 2026, month: 3, day: 1))!
    let days = (0...28).map { DayMetrics(day: cal.date(byAdding: .day, value: -$0, to: today)!, hrvMs: 50, restingHR: 56) }
    let a = RecommendationEngine(calendar: cal).assess(today: today, days: days, firstLogDay: nil, sickOrInjured: false)
    #expect(a.reasons == ["Heart rate variability is 50 ms; your usual is 50 ms.", "Resting heart rate is 56 bpm; your usual is 56 bpm."])
}

@Test func adviceAndPartNamesMatchTheirText() {
    for a in Advice.allCases { #expect(a.text.english == a.rawValue) }
    for k in RecoveryKind.allCases { #expect(k.text.english == k.rawValue) }
}
