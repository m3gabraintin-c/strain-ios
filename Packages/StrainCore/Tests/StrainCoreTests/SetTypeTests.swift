import Testing
@testable import StrainCore

// web-tests/set-types.test.js checks the same cases against docs/engine.js.
@Test func onlyWarmUpsDoNotCount() {
    #expect(SetType.allCases.map(\.rawValue) == ["normal", "warmup", "drop", "failure"])
    #expect(SetType.allCases.map(\.counts) == [true, false, true, true])
}

@Test func aSessionCountsUnlessItIsAllWarmUps() {
    #expect(SetType.sessionCounts([]))
    #expect(!SetType.sessionCounts([.warmUp, .warmUp]))
    #expect(SetType.sessionCounts([.warmUp, .normal]))
    #expect(SetType.sessionCounts([.dropSet]))
}
