import Foundation
import Testing
@testable import StrainCore

private func r(_ day: Double, _ reps: Int, _ kg: Double) -> SetRecord {
    SetRecord(date: Date(timeIntervalSince1970: day * 86400), reps: reps, weightKg: kg)
}

@Test func bodyweightRanksByRepsWeightedByKg() {
    let sets = [r(1, 10, 0), r(2, 8, 10), r(3, 12, 0)]
    #expect(ProgressMath.best(sets, repsFirst: true) == r(3, 12, 0))
    #expect(ProgressMath.best(sets, repsFirst: false) == r(2, 8, 10))
}

@Test func personalBestsOnlyWhenBeatingEveryEarlierSet() {
    let sets = [r(3, 9, 0), r(1, 8, 0), r(2, 8, 0), r(4, 12, 0)]
    #expect(ProgressMath.personalBests(sets, repsFirst: true) == [r(1, 8, 0), r(3, 9, 0), r(4, 12, 0)])
}

@Test func weeklyVolumeSumsPerWeek() {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(identifier: "UTC")!
    let v = ProgressMath.weeklyVolume([r(5, 10, 10), r(5.5, 5, 10), r(12, 10, 10)], repsOnly: false, calendar: cal)
    #expect(v.values.sorted() == [100, 150])
    #expect(ProgressMath.weeklyVolume([r(5, 10, 10)], repsOnly: true, calendar: cal).values.first == 10)
}
