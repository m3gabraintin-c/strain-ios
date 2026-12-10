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
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue   // redraws when the unit changes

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
                        WeightField(title: ex.kind == .bodyweight ? "Added weight" : (ex.perArm ? "Weight per arm" : "Weight"),
                                    weightKg: $weight)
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

/// Weight entry in the chosen unit; the binding is always kg.
struct WeightField: View {
    let title: String
    @Binding var weightKg: Double
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        let unit = WeightUnit(rawValue: unitRaw) ?? .kg
        let shown = Binding(get: { (unit.value(weightKg) * 100).rounded() / 100 }, set: { weightKg = unit.kg($0) })
        HStack {
            Text("\(title) (\(unit.rawValue))")
            Spacer()
            TextField("0", value: shown, format: .number.precision(.fractionLength(0...2)))
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .frame(minWidth: 60, maxWidth: 90)
                .accessibilityLabel("\(title) in \(unit == .kg ? "kilograms" : "pounds")")
            Stepper(title, value: shown, in: 0...(unit.value(1000)), step: unit.step).labelsHidden()
        }
    }
}

/// Duration, effort and the sets of one session, with edit and delete (undoable).
struct SessionDetails: View {
    @Environment(\.modelContext) private var context
    @Environment(UndoCenter.self) private var undo
    @Bindable var session: TrainingSession
    @State private var editing: ExerciseSet?
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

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
                    Button("Delete", systemImage: "trash", role: .destructive) { set.deleteWithUndo(context, undo) }
                }
                .accessibilityAction(named: "Delete") { set.deleteWithUndo(context, undo) }
        }
        .sheet(item: $editing) { SetEditor(set: $0) }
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
    @Environment(UndoCenter.self) private var undo
    @Bindable var set: ExerciseSet

    var body: some View {
        NavigationStack {
            Form {
                Stepper(value: $set.reps, in: 0...1000) { LabeledContent("Reps", value: "\(set.reps)") }
                WeightField(title: set.exercise?.kind == .bodyweight ? "Added weight" : "Weight", weightKg: $set.weightKg)
                TextField("Note (optional)", text: $set.note)
                Button("Delete set", role: .destructive) {
                    dismiss()
                    set.deleteWithUndo(context, undo)
                }
            }
            .navigationTitle(set.exercise?.name ?? "Set")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { try? context.save(); dismiss() }
                }
            }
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
