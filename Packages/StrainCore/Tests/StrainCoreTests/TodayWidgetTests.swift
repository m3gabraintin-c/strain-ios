import Foundation
import Testing
@testable import StrainCore

// All fixtures are made up.
private func assessment(_ status: Assessment.Status, recovery: Double? = nil, reasons: [String] = [],
                        notes: [String] = []) -> Assessment {
    Assessment(status: status, recovery: recovery, components: [], load: LoadResult(), reasons: reasons, notes: notes)
}

@Test func widgetSnapshotKeepsCallAndBiggestReason() {
    let a = assessment(.recommendation(.doLess), recovery: 31.6, reasons: ["Sleep was short.", "Resting heart rate is up."])
    let s = TodayWidgetSnapshot(assessment: a, day: "2026-03-01")
    #expect(s.call == .doLess)
    #expect(s.title == "Do less")
    #expect(s.reason == "Sleep was short.")
    #expect(s.recovery == 32)
}

@Test func widgetSnapshotExplainsMissingCall() {
    let building = TodayWidgetSnapshot(assessment: assessment(.buildingBaseline(days: 5)), day: "2026-03-01")
    #expect(building.call == .buildingBaseline)
    #expect(building.reason!.contains("5 of 14"))
    let none = TodayWidgetSnapshot(assessment: assessment(.notEnoughData), day: "2026-03-01")
    #expect(none.call == .notEnoughData)
    #expect(none.recovery == nil)
}

@Test func widgetStoreRoundTripsAndReportsChanges() {
    let suite = "strain.tests.widget.\(UUID().uuidString)"
    defer { UserDefaults().removePersistentDomain(forName: suite) }
    let store = TodayWidgetStore(suiteName: suite)
    #expect(store.read() == nil)
    #expect(store.write(.sample))
    #expect(store.read() == .sample)
    #expect(!store.write(.sample))   // unchanged: no reload needed
    var next = TodayWidgetSnapshot.sample
    next.call = .doMore
    #expect(store.write(next))
    #expect(store.read() == next)
}

@Test func widgetStoreWithoutAppGroupDoesNothing() {
    let store = TodayWidgetStore(suiteName: nil)
    #expect(!store.write(.sample))
    #expect(store.read() == nil)
}
