import SwiftData
import SwiftUI

@main
struct StrainApp: App {
    @State private var health = HealthModel()
    let container: ModelContainer

    init() {
        do {
            container = try Store.container()
        } catch {
            // Never silently replace the store: that would lose the log.
            fatalError("Could not open the workout log: \(error)")
        }
        Store.seedPresetsIfNeeded(container.mainContext)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(health)
        }
        .modelContainer(container)
    }
}

struct RootView: View {
    @Environment(HealthModel.self) private var health
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @Query private var sessions: [TrainingSession]

    var body: some View {
        TabView {
            Tab("Today", systemImage: "gauge.with.needle") {
                TodayView(strength: StrengthInput(sessions: sessions, calendar: .autoupdatingCurrent))
            }
            Tab("Log", systemImage: "square.and.pencil") { LogView() }
            Tab("Settings", systemImage: "gearshape") { SettingsView() }
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            if phase == .active { Task { await health.refresh(useSampleData: sampleData) } }
        }
        .onChange(of: sampleData) { _, on in
            Task { await health.refresh(useSampleData: on) }
        }
    }
}
