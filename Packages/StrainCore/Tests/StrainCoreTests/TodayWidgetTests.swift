import Foundation
import Testing
@testable import StrainCore

// All fixtures are made up.
private func assessment(_ status: Assessment.Status, recovery: Double? = nil, reasons: [CallText] = []) -> Assessment {
    Assessment(status: status, recovery: recovery, components: [], load: LoadResult(), reasonTexts: reasons, noteTexts: [])
}

@Test func widgetSnapshotKeepsCallAndBiggestReason() {
    let a = assessment(.recommendation(.doLess), recovery: 31.6, reasons: [CallText("reason.feel.rough"), CallText("reason.sick")])
    let s = TodayWidgetSnapshot(assessment: a, day: "2026-03-01")
    #expect(s.call == .doLess)
    #expect(s.title == "Do less")
    #expect(s.reason == "Your check-in says you feel rough today.")
    #expect(s.recovery == 32)
    let translated = TodayWidgetSnapshot(assessment: a, day: "2026-03-01", translate: \.key)
    #expect(translated.title == "advice.doLess" && translated.reason == "reason.feel.rough")
}

@Test func widgetSnapshotExplainsMissingCall() {
    let building = TodayWidgetSnapshot(assessment: assessment(.buildingBaseline(days: 5)), day: "2026-03-01")
    #expect(building.call == .buildingBaseline)
    #expect(building.reason!.contains("5 of 14"))
    let none = TodayWidgetSnapshot(assessment: assessment(.notEnoughData), day: "2026-03-01")
    #expect(none.call == .notEnoughData)
    #expect(none.recovery == nil)
    #expect(none.title == "Not enough data" && none.reason == "Do today's check-in in Strain.")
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
