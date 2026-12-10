import SwiftData
import SwiftUI
import StrainCore

struct LogView: View {
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<Exercise> { !$0.isArchived }, sort: \Exercise.createdAt) private var exercises: [Exercise]
    @Query(sort: \TrainingSession.date, order: .reverse) private var sessions: [TrainingSession]

    @State private var selectedID: UUID?
    @State private var reps = 10
    @State private var weight = 0.0
    @State private var note = ""

    private var calendar: Calendar { .autoupdatingCurrent }
    private var selected: Exercise? { exercises.first { $0.id == selectedID } }
    private var todaySession: TrainingSession? { sessions.first { calendar.isDateInToday($0.date) } }

    var body: some View {
        NavigationStack {
            List {
                Section("Exercise") {
                    if exercises.isEmpty {
                        Text("No active exercises. Add one in Settings.")
                    } else {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(exercises) { ex in
                                    let on = ex.id == selectedID
                                    Button { selectedID = ex.id } label: {
                                        Label(ex.name, systemImage: ex.symbol)
                                            .font(.subheadline.weight(.semibold))
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 9)
                                            .foregroundStyle(on ? Color.white : Color.primary)
                                            .background(on ? Theme.strength : Theme.strength.opacity(0.14), in: .capsule)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityAddTraits(on ? .isSelected : [])
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                    }
                }
                if let ex = selected {
                    Section {
                        Stepper(value: $reps, in: 0...1000) {
                            LabeledContent("Reps") {
                                Text("\(reps)").font(.title2.bold()).monospacedDigit().foregroundStyle(.primary)
                            }
                        }
                        WeightField(title: ex.kind == .bodyweight ? "Added kg" : (ex.perArm ? "kg per arm" : "kg"),
                                    weight: $weight)
                        TextField("Note (optional)", text: $note)
                    } header: {
                        Text("New set")
                    } footer: {
                        if let last = ex.lastSet {
                            Text("Pre-filled from your last \(ex.name): \(last.reps) reps, \(last.weightText), \(last.createdAt.formatted(date: .abbreviated, time: .omitted)).")
                        }
                    }
                }
                Section("Today's session") {
                    if let session = todaySession {
                        SessionDetails(session: session)
                    } else {
                        Text("No sets logged today yet.").foregroundStyle(.secondary)
                    }
                }
                Section {
                    NavigationLink("Past sessions") { HistoryView() }
                }
            }
            .navigationTitle("Log")
            .safeAreaInset(edge: .bottom) { entryButtons }
            .onAppear { if selectedID == nil { selectedID = exercises.first?.id; prefill() } }
            .onChange(of: selectedID) { prefill() }
        }
    }

    /// Bottom of the screen for one-handed use. Repeat is a single tap.
    @ViewBuilder private var entryButtons: some View {
        if let ex = selected {
            HStack(spacing: 12) {
                if let last = ex.lastSet {
                    Button {
                        add(ex, reps: last.reps, weight: last.weightKg, note: last.note)
                    } label: {
                        Label("Repeat " + ex.describe(SetRecord(date: last.createdAt, reps: last.reps, weightKg: last.weightKg)),
                              systemImage: "arrow.counterclockwise")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
                Button {
                    add(ex, reps: reps, weight: weight, note: note)
                    note = ""
                } label: {
                    Label("Add set", systemImage: "plus").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }
            .controlSize(.large)
            .buttonBorderShape(.capsule)
            .tint(Theme.strength)
            .padding()
            .background(.bar)
        }
    }

    private func prefill() {
        guard let last = selected?.lastSet else { return }
        reps = last.reps
        weight = last.weightKg
    }

    private func add(_ exercise: Exercise, reps: Int, weight: Double, note: String) {
        let session = todaySession ?? {
            let s = TrainingSession(date: .now)
            context.insert(s)
            return s
        }()
        context.insert(ExerciseSet(reps: reps, weightKg: weight, note: note, exercise: exercise, session: session))
        try? context.save()
    }
}

struct WeightField: View {
    let title: String
    @Binding var weight: Double

    var body: some View {
        HStack {
            Text(title)
            Spacer()
            TextField("0", value: $weight, format: .number.precision(.fractionLength(0...2)))
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: 90)
                .accessibilityLabel(title)
            Stepper(title, value: $weight, in: 0...1000, step: 0.5).labelsHidden()
        }
    }
}

/// Duration, effort and the sets of one session, with edit and confirmed delete.
struct SessionDetails: View {
    @Environment(\.modelContext) private var context
    @Bindable var session: TrainingSession
    @State private var editing: ExerciseSet?
    @State private var pendingDelete: ExerciseSet?

    var body: some View {
        HStack {
            Text("Duration")
            Spacer()
            TextField("minutes", value: $session.durationMinutes, format: .number)
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: 90)
            Text("min").foregroundStyle(.secondary)
        }
        Picker("Effort (1–10)", selection: $session.effort) {
            Text("Not set").tag(Int?.none)
            ForEach(1...10, id: \.self) { Text("\($0)").tag(Optional($0)) }
        }
        if session.load == nil {
            Text("Enter duration and effort so this session counts toward strength load.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        ForEach(session.sets.sorted { $0.createdAt < $1.createdAt }) { set in
            Button { editing = set } label: { SetRow(set: set) }
                .tint(.primary)
                .swipeActions {
                    Button("Delete", systemImage: "trash", role: .destructive) { pendingDelete = set }
                }
        }
        .sheet(item: $editing) { SetEditor(set: $0) }
        .confirmationDialog("Delete this set?", isPresented: Binding(get: { pendingDelete != nil },
                                                                      set: { if !$0 { pendingDelete = nil } }),
                            titleVisibility: .visible, presenting: pendingDelete) { set in
            Button("Delete set", role: .destructive) {
                context.delete(set)
                try? context.save()
            }
        } message: { set in
            Text("\(set.exercise?.name ?? "Set"): \(set.reps) reps, \(set.weightText). This can't be undone.")
        }
    }
}

struct SetRow: View {
    let set: ExerciseSet
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(set.exercise?.name ?? "Unknown") · \(set.reps) reps").font(.body)
            Text([set.weightText, set.note].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.footnote).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Double-tap to edit")
    }
}

struct SetEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Bindable var set: ExerciseSet
    @State private var confirmDelete = false

    var body: some View {
        NavigationStack {
            Form {
                Stepper(value: $set.reps, in: 0...1000) { LabeledContent("Reps", value: "\(set.reps)") }
                WeightField(title: set.exercise?.kind == .bodyweight ? "Added kg" : "kg", weight: $set.weightKg)
                TextField("Note (optional)", text: $set.note)
                Button("Delete set", role: .destructive) { confirmDelete = true }
            }
            .navigationTitle(set.exercise?.name ?? "Set")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { try? context.save(); dismiss() }
                }
            }
            .confirmationDialog("Delete this set?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Delete set", role: .destructive) {
                    context.delete(set)
                    try? context.save()
                    dismiss()
                }
            } message: { Text("This can't be undone.") }
        }
    }
}

struct HistoryView: View {
    @Query(sort: \TrainingSession.date, order: .reverse) private var sessions: [TrainingSession]

    var body: some View {
        List {
            if sessions.isEmpty { Text("No sessions yet.").foregroundStyle(.secondary) }
            ForEach(sessions) { s in
                NavigationLink {
                    SessionEditor(session: s)
                } label: {
                    VStack(alignment: .leading) {
                        Text(s.date.formatted(date: .complete, time: .omitted))
                        Text("\(s.sets.count) sets · \(s.durationMinutes.map { "\(Int($0)) min" } ?? "no duration") · effort \(s.effort.map(String.init) ?? "not set")")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Past sessions")
    }
}

struct SessionEditor: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Bindable var session: TrainingSession
    @State private var confirmDelete = false

    var body: some View {
        Form {
            DatePicker("Date", selection: $session.date, displayedComponents: [.date, .hourAndMinute])
            SessionDetails(session: session)
            Button("Delete session", role: .destructive) { confirmDelete = true }
        }
        .navigationTitle("Session")
        .onDisappear { try? context.save() }
        .confirmationDialog("Delete this session?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete session and its \(session.sets.count) sets", role: .destructive) {
                context.delete(session)
                try? context.save()
                dismiss()
            }
        } message: { Text("This can't be undone.") }
    }
}
