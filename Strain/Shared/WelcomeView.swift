import SwiftData
import SwiftUI

/// First launch: a few choices so Today makes sense from the start.
struct WelcomeView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Exercise.createdAt) private var exercises: [Exercise]
    @AppStorage(Prefs.hasWatch) private var hasWatch = true
    @AppStorage(Prefs.weightUnit) private var unit = WeightUnit.current.rawValue
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    let done: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Strain tells you whether to do more, the same or less training today, from your sleep, how you feel and, with an Apple Watch, your heart. Everything stays on this iPhone.")
                }
                Section {
                    Picker("Do you wear an Apple Watch?", selection: $hasWatch) {
                        Text("Yes").tag(true)
                        Text("No").tag(false)
                    }
                    .pickerStyle(.segmented)
                } header: {
                    Text("Do you wear an Apple Watch?")
                } footer: {
                    Text(hasWatch
                         ? "Next, iPhone asks which Health data Strain may read. Turn on all of them. Heart measures need 14 days before they count; until then, a daily check-in gives you advice."
                         : "Each morning, answer three quick questions and add your sleep. That's enough for advice from today.")
                }
                Section("Weights") {
                    Picker("Show weights in", selection: $unit) {
                        ForEach(WeightUnit.allCases) { Text($0.label).tag($0.rawValue) }
                    }
                }
                Section {
                    Stepper(value: $sleepTarget, in: 5...12, step: 0.25) {
                        LabeledContent("Sleep target", value: formatted(sleepTarget, 2, "h"))
                    }
                } header: {
                    Text("Sleep")
                } footer: {
                    Text("How much sleep you aim for. You can change it in Settings.")
                }
                Section {
                    ForEach(exercises) { ex in
                        Toggle(ex.name, isOn: Binding(get: { !ex.isArchived }, set: { ex.isArchived = !$0 }))
                    }
                } header: {
                    Text("Exercises to log")
                } footer: {
                    Text("Add your own in Settings → Manage exercises.")
                }
                Section {
                    Button {
                        try? context.save()
                        done()
                    } label: {
                        Text("Start").font(.headline).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.load)
                    .listRowBackground(Color.clear)
                }
            }
            .navigationTitle("Welcome to Strain")
        }
        .interactiveDismissDisabled()
    }
}

/// "Show as table" under a chart, so screen reader users (and anyone) can read every value.
struct ChartTable: View {
    let rows: [(String, String)]
    @State private var open = false

    var body: some View {
        DisclosureGroup("Show as table", isExpanded: $open) {
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack {
                        Text(row.0)
                        Spacer()
                        Text(row.1).monospacedDigit()
                    }
                    .font(.subheadline)
                    .padding(.vertical, 6)
                    .accessibilityElement(children: .combine)
                    Divider()
                }
            }
        }
        .font(.subheadline.weight(.semibold))
        .tint(.secondary)
    }
}
