import SwiftData
import SwiftUI
import StrainCore

extension RoutinePlan {
    /// Today's plan for a routine, with only exercises that are still active.
    @MainActor
    static func start(_ routine: Routine, active exercises: [Exercise], on day: String) -> RoutinePlan {
        RoutinePlan(routineID: routine.id, day: day, exerciseIDs: routine.exerciseIDs,
                    available: Set(exercises.filter { !$0.isArchived }.map(\.id)))
    }
}

/// Reorder or skip exercises for today only; the saved routine stays as it is.
struct RoutinePlanSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Query private var exercises: [Exercise]
    @Binding var plan: RoutinePlan
    let routineName: String
    let setsToday: (UUID) -> Int
    let onEnd: () -> Void

    private func name(_ id: UUID) -> String { exercises.first { $0.id == id }?.name ?? "Exercise" }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(plan.remaining, id: \.self) { id in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(name(id))
                                if setsToday(id) > 0 {
                                    Text(setsToday(id) == 1 ? "1 set today" : "\(setsToday(id)) sets today")
                                        .font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Button("Skip") { plan.skip(id) }
                                .buttonStyle(.borderless)
                                .accessibilityLabel("Skip \(name(id)) today")
                        }
                        .accessibilityElement(children: .contain)
                        .accessibilityAction(named: "Move up") { _ = plan.move(id, by: -1) }
                        .accessibilityAction(named: "Move down") { _ = plan.move(id, by: 1) }
                    }
                    .onMove { plan.move(fromOffsets: $0, toOffset: $1) }
                } header: {
                    Text("Today's order")
                } footer: {
                    Text("Drag to reorder. Changes apply to today only; edit the routine in Settings to change it for good.")
                }
                if !plan.skipped.isEmpty {
                    Section("Skipped today") {
                        ForEach(plan.skipped, id: \.self) { id in
                            Button { plan.restore(id) } label: {
                                Label("Add back \(name(id))", systemImage: "arrow.uturn.backward").foregroundStyle(.primary)
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                }
                Section {
                    Button("End routine", role: .destructive) { onEnd(); dismiss() }
                        .buttonStyle(.borderless)
                } footer: {
                    Text("Sets you've logged stay in today's session.")
                }
            }
            .environment(\.editMode, .constant(.active))
            .navigationTitle(routineName)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}
