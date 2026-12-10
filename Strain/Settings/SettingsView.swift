import SwiftUI

struct SettingsView: View {
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sampleData) private var sampleData = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Recovery") {
                    Stepper(value: $sleepTarget, in: 5...12, step: 0.25) {
                        LabeledContent("Sleep target", value: formatted(sleepTarget, 2, "h"))
                    }
                }
                #if DEBUG && targetEnvironment(simulator)
                Section {
                    Toggle("Use sample data", isOn: $sampleData)
                } header: {
                    Text("Developer (simulator only)")
                } footer: {
                    Text("Replaces Apple Health with invented numbers so you can try the app in the simulator. Never available on a phone.")
                }
                #endif
                Section {
                    NavigationLink("How this works") { HowItWorksView() }
                }
            }
            .navigationTitle("Settings")
        }
    }
}
