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
        let strength = StrengthInput(sessions: sessions, calendar: .autoupdatingCurrent)
        TabView {
            Tab("Today", systemImage: "circle.circle") { TodayView(strength: strength) }
            Tab("Log", systemImage: "square.and.pencil") { LogView() }
            Tab("Progress", systemImage: "trophy.fill") { ProgressScreen() }
            Tab("Trends", systemImage: "chart.xyaxis.line") { TrendsView(strength: strength) }
            Tab("Settings", systemImage: "gearshape") { SettingsView() }
        }
        .tint(Theme.load)
        .onChange(of: scenePhase, initial: true) { _, phase in
            if phase == .active { Task { await health.refresh(useSampleData: sampleData) } }
        }
        .onChange(of: sampleData) { _, on in
            Task { await health.refresh(useSampleData: on) }
        }
    }
}
