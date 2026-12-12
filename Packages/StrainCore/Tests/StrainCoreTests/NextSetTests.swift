import Foundation
import Testing
@testable import StrainCore

/// Sessions on days 1, 2, 3...; each inner array is one session's (reps, kg) sets in order.
private func sessions(_ s: [[(Int, Double)]]) -> [[SetRecord]] {
    s.enumerated().map { day, sets in
        sets.enumerated().map { i, x in SetRecord(date: Date(timeIntervalSince1970: Double(day) * 86400 + Double(i) * 60), reps: x.0, weightKg: x.1) }
    }
}

@Test func needsThreeSessions() {
    #expect(ProgressMath.nextSet(sessions: sessions([[(8, 50)], [(8, 50)]]), repsFirst: false, pounds: false) == nil)
    #expect(ProgressMath.nextSet(sessions: sessions([[(8, 50)], [], [(8, 50)]]), repsFirst: false, pounds: false) == nil)
}

@Test func allHitAddsSmallestWeightStep() {
    let s = sessions([[(8, 50), (8, 50)], [(8, 50), (9, 50)], [(8, 50), (8, 50), (8, 50)]])
    let kg = ProgressMath.nextSet(sessions: s, repsFirst: false, pounds: false)
    #expect(kg?.kind == .addWeight)
    #expect(kg?.reps == 8)
    #expect(kg?.weightKg == 52.5)
    #expect(kg?.reason == "You hit your target reps on every set in your last 3 sessions, so try 2.5 kg more.")
    let lb = ProgressMath.nextSet(sessions: s, repsFirst: false, pounds: true)!
    #expect(abs((lb.weightKg - 50) * 2.2046226218 - 5) < 1e-9)
    #expect(lb.reason.hasSuffix("try 5 lb more."))
}

@Test func bodyweightAddsOneRep() {
    let s = sessions([[(10, 0)], [(10, 0), (10, 0)], [(12, 0), (12, 0)]])
    #expect(ProgressMath.nextSet(sessions: s, repsFirst: true, pounds: false)
            == NextSet(kind: .addRep, reps: 13, weightKg: 0,
                       reason: "You hit your target reps on every set in your last 3 sessions, so try one more rep."))
}

@Test func droppedRepsRepeat() {
    // Within a session.
    let within = ProgressMath.nextSet(sessions: sessions([[(8, 50)], [(8, 50)], [(8, 50), (6, 50)]]), repsFirst: false, pounds: false)
    #expect(within == NextSet(kind: .repeatSet, reps: 8, weightKg: 50,
                              reason: "Your reps dropped in a recent session, so repeat the same weight and reps."))
    // Against the previous session at the same weight.
    #expect(ProgressMath.nextSet(sessions: sessions([[(8, 50)], [(10, 50)], [(9, 50)]]), repsFirst: false, pounds: false)?.kind == .repeatSet)
}

@Test func onlyLastThreeAndTopWeightCount() {
    // An old bad session is ignored; light warm-up sets don't count; moving up in weight isn't a drop.
    let s = sessions([[(8, 50), (3, 50)], [(12, 20), (8, 50)], [(8, 50)], [(15, 20), (6, 55), (6, 55)]])
    #expect(ProgressMath.nextSet(sessions: s, repsFirst: false, pounds: false)?.weightKg == 57.5)
    // Session order comes from dates, not array order.
    #expect(ProgressMath.nextSet(sessions: Array(s.reversed()), repsFirst: false, pounds: false)?.weightKg == 57.5)
}
