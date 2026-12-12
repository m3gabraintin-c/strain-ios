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

private func s(_ day: Double, _ reps: Int, _ kg: Double, _ session: String) -> SetRecord {
    SetRecord(date: Date(timeIntervalSince1970: day * 86400), reps: reps, weightKg: kg, session: session)
}

@Test func weightedRecords() {
    let sets = [s(1, 10, 50, "a"), s(1.1, 8, 60, "a"), s(2, 12, 50, "b"), s(2.1, 8, 60, "b"), s(3, 3, 70, "c")]
    let r = ProgressMath.records(sets, bodyweight: false)
    #expect(r.top == s(3, 3, 70, "c"))
    #expect(r.repsAtWeight == [s(3, 3, 70, "c"), s(1.1, 8, 60, "a"), s(2, 12, 50, "b")])   // tie at 60 kg keeps the first
    #expect(r.bestSession == SessionBest(session: "b", date: Date(timeIntervalSince1970: 2 * 86400), total: 1080))
    #expect(r.oneRepMax == OneRepMaxRecord(set: s(3, 3, 70, "c"), kg: 77))   // 70 × 1.1 beats 50 × 1.4 and 60 × 1.27
}

@Test func bodyweightRecordsUseRepsOnly() {
    let r = ProgressMath.records([s(1, 10, 20, "a"), s(2, 12, 0, "b"), s(2.1, 5, 0, "b")], bodyweight: true)
    #expect(r.top == s(2, 12, 0, "b"))
    #expect(r.repsAtWeight.isEmpty && r.oneRepMax == nil)
    #expect(r.bestSession?.total == 17)
    #expect(ProgressMath.newRecords(s(3, 11, 40, "c"), earlier: [s(1, 12, 0, "a")], bodyweight: true).isEmpty)
    #expect(ProgressMath.newRecords(s(3, 13, 0, "c"), earlier: [s(1, 12, 0, "a")], bodyweight: true) == [.reps, .sessionVolume])
}

@Test func newRecordsOnlyBeatExistingOnes() {
    let earlier = [s(1, 10, 50, "a"), s(1.1, 10, 50, "a")]   // session a: 1000
    #expect(ProgressMath.newRecords(s(1, 10, 50, "a"), earlier: [], bodyweight: false).isEmpty)
    #expect(ProgressMath.newRecords(s(2, 1, 55, "b"), earlier: earlier, bodyweight: false) == [.weight])   // new weight, 1RM 55 < 66.7
    #expect(ProgressMath.newRecords(s(2, 11, 50, "b"), earlier: earlier, bodyweight: false) == [.repsAtWeight, .oneRepMax])
    #expect(ProgressMath.newRecords(s(2, 10, 40, "b"), earlier: earlier, bodyweight: false).isEmpty)   // first set at 40 kg
    // Session b passes 1000 on its third set, and only that set gets the badge.
    let b = [s(2, 8, 50, "b"), s(2.1, 8, 50, "b")]
    #expect(ProgressMath.newRecords(s(2.2, 8, 50, "b"), earlier: earlier + b, bodyweight: false) == [.sessionVolume])
    #expect(ProgressMath.newRecords(s(2.3, 8, 50, "b"), earlier: earlier + b + [s(2.2, 8, 50, "b")], bodyweight: false).isEmpty)
}
