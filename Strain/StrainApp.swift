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
    @Environment(\.modelContext) private var context
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @AppStorage(Prefs.didWelcome) private var didWelcome = false
    @Query private var sessions: [TrainingSession]
    @Query private var checkIns: [CheckIn]
    @State private var undo = UndoCenter()

    var body: some View {
        let strength = StrengthInput(sessions: sessions, checkIns: checkIns, calendar: .autoupdatingCurrent)
        TabView {
            Tab("Today", systemImage: "circle.circle") { TodayView(strength: strength) }
            Tab("Log", systemImage: "square.and.pencil") { LogView() }
            Tab("Food", systemImage: "fork.knife") { FoodScreen() }
            Tab("Workouts", systemImage: "figure.mixed.cardio") { WorkoutsScreen() }
            Tab("Trends", systemImage: "chart.xyaxis.line") { TrendsView(strength: strength) }
            Tab("Settings", systemImage: "gearshape") { SettingsView() }
        }
        .tint(Theme.load)
        .overlay(alignment: .bottom) {
            UndoBar().animation(reduceMotion ? nil : .spring(duration: 0.3), value: undo.offer?.id)
        }
        .environment(undo)
        .fullScreenCover(isPresented: Binding(get: { !didWelcome }, set: { _ in })) {
            WelcomeView {
                didWelcome = true
                Task { await health.refresh(useSampleData: sampleData) }
            }
        }
        .onAppear { if !sessions.isEmpty { didWelcome = true } }   // people who used Strain before skip the welcome
        .onChange(of: scenePhase, initial: true) { _, phase in
            // Wait for the welcome, so the Health permission sheet doesn't appear on top of it.
            if phase == .active, didWelcome { Task { await health.refresh(useSampleData: sampleData) } }
            // Failures show up as the stale warning in Settings > Automatic backup.
            if phase == .active { try? AutoBackup.run(context: context) }
        }
        .onChange(of: sampleData) { _, on in
            Task { await health.refresh(useSampleData: on) }
        }
    }
}
