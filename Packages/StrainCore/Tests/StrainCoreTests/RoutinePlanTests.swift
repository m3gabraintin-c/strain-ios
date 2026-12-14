import Foundation
import Testing
@testable import StrainCore

private let a = UUID(), b = UUID(), c = UUID(), d = UUID(), gone = UUID()

private func plan() -> RoutinePlan {
    RoutinePlan(routineID: UUID(), day: "2026-12-14", exerciseIDs: [a, gone, b, c, a, d], available: [a, b, c, d])
}

@Test func startKeepsRoutineOrderWithoutMissingOrRepeatedExercises() {
    let p = plan()
    #expect(p.order == [a, b, c, d])
    #expect(p.remaining == [a, b, c, d])
    #expect(p.isCurrent(on: "2026-12-14") && !p.isCurrent(on: "2026-12-15"))
}

@Test func skipAndRestore() {
    var p = plan()
    p.skip(b); p.skip(b); p.skip(gone)
    #expect(p.remaining == [a, c, d] && p.skipped == [b])
    p.restore(b)
    #expect(p.remaining == [a, b, c, d] && p.skipped.isEmpty)
}

@Test func moveUpAndDownSkipsOverSkippedExercises() {
    var p = plan()
    p.skip(b)
    // #expect can't call a mutating method, so each move's result is taken first.
    let up = p.move(c, by: -1)
    #expect(up && p.remaining == [c, a, d])
    let pastTop = p.move(c, by: -1), pastBottom = p.move(d, by: 1)
    #expect(!pastTop && !pastBottom && p.remaining == [c, a, d])
    let down = p.move(c, by: 1)
    #expect(down && p.remaining == [a, c, d])
}

@Test func dragReorderMatchesListOnMove() {
    var p = plan()
    p.skip(d)
    p.move(fromOffsets: [0], toOffset: 3)        // a to the end of [a, b, c]
    #expect(p.remaining == [b, c, a])
    p.move(fromOffsets: [2], toOffset: 0)
    #expect(p.remaining == [a, b, c])
    #expect(p.skipped == [d] && Set(p.order) == [a, b, c, d])
}

@Test func nextIsFirstUndoneAfterCurrentWrappingRound() {
    var p = plan()
    #expect(p.next(after: nil, done: []) == a)
    #expect(p.next(after: b, done: [a]) == c)
    #expect(p.next(after: d, done: [b]) == a)
    #expect(p.next(after: a, done: [a, b, c, d]) == nil)
    p.skip(c)
    #expect(p.next(after: b, done: []) == d)
}

@Test func survivesAPreferencesRoundTrip() {
    var p = plan()
    p.skip(c); p.move(d, by: -1)
    #expect(RoutinePlan.decode(p.encoded) == p)
    #expect(RoutinePlan.decode("") == nil)
}
