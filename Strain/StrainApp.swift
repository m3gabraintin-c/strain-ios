import SwiftUI

@main
struct StrainApp: App {
    @State private var health = HealthModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(health)
        }
    }
}

struct RootView: View {
    @Environment(HealthModel.self) private var health
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(Prefs.sampleData) private var sampleData = false

    var body: some View {
        TabView {
            Tab("Today", systemImage: "gauge.with.needle") { TodayView() }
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
