import SwiftData
import SwiftUI
import StrainCore

struct LogView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var scenePhase
    @Query(filter: #Predicate<Exercise> { !$0.isArchived }, sort: \Exercise.createdAt) private var exercises: [Exercise]
    @Query(sort: \TrainingSession.date, order: .reverse) private var sessions: [TrainingSession]
    @Query(sort: \Routine.createdAt) private var routines: [Routine]
    @AppStorage(Prefs.activeRoutine) private var activeRoutineID = ""
    @AppStorage(Prefs.routinePlan) private var planText = ""
    @State private var editingPlan = false
    @AppStorage(Prefs.restSeconds) private var restSeconds = 90
    @State private var rest = RestTimer()
    @State private var restTask: Task<Void, Never>?
    @State private var restFinished = 0
    @State private var personalBest: String?
    @State private var bestCount = 0
    @State private var editingRoutines = false
    @State private var logError: String?

    @State private var selectedID: UUID?
    @State private var reps = 10
    @State private var weight = 0.0
    @State private var note = ""
    @State private var type = SetType.normal
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue   // redraws when the unit changes

    private var calendar: Calendar { .autoupdatingCurrent }
    private var selected: Exercise? { exercises.first { $0.id == selectedID } }
    private var routine: Routine? { routines.first { $0.id.uuidString == activeRoutineID } }
    /// Today's order and skips for the active routine; nil on another day or with no routine.
    private var plan: RoutinePlan? {
        guard let routine, let p = RoutinePlan.decode(planText), p.routineID == routine.id, p.isCurrent(on: calendar.dayKey()) else { return nil }
        return p
    }
    /// Today's plan, else the routine's exercises in its order, else every active exercise.
    private var shown: [Exercise] {
        guard let routine else { return exercises }
        let ids = plan?.remaining ?? routine.exerciseIDs
        return ids.compactMap { id in exercises.first { $0.id == id } }
    }
    /// Exercises with a set today that wasn't a warm-up.
    private var doneToday: Set<UUID> { Set(todaySession?.sets.filter(\.type.counts).compactMap { $0.exercise?.id } ?? []) }
    /// Picking a routine starts today's plan for it; "All exercises" ends it.
    private var routineChoice: Binding<String> {
        Binding(get: { activeRoutineID }, set: { id in
            if let r = routines.first(where: { $0.id.uuidString == id }) { start(r) } else { endRoutine() }
        })
    }
    private func setsToday(_ ex: Exercise) -> Int { todaySession?.sets.filter { $0.exercise?.id == ex.id && $0.type.counts }.count ?? 0 }
    private var todaySession: TrainingSession? { sessions.first { calendar.isDateInToday($0.date) } }

    var body: some View {
        NavigationStack {
            List {
                if routine == nil, !routines.isEmpty, !exercises.isEmpty {
                    Section {
                        ForEach(routines) { r in
                            let count = r.exerciseIDs.filter { id in exercises.contains { $0.id == id } }.count
                            Button { start(r) } label: {
                                LabeledContent {
                                    Text(count == 1 ? "1 exercise" : "\(count) exercises")
                                } label: {
                                    Label("Start \(r.name)", systemImage: "play.fill").foregroundStyle(Theme.strength)
                                }
                            }
                            .disabled(count == 0)
                        }
                    } header: {
                        Text("Start a routine")
                    } footer: {
                        Text("Weights pre-fill from the last time you did each exercise.")
                    }
                }
                Section {
                    if exercises.isEmpty {
                        Text("No active exercises. Add one in Settings.")
                    } else {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(shown) { ex in
                                    let on = ex.id == selectedID
                                    let done = setsToday(ex)
                                    Button { selectedID = ex.id } label: {
                                        Label(ex.name + (routine != nil && done > 0 ? " · \(done)" : ""), systemImage: done > 0 && routine != nil ? "checkmark" : ex.symbol)
                                            .font(.subheadline.weight(.semibold))
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 9)
                                            .foregroundStyle(on ? Color.white : Color.primary)
                                            .background(on ? Theme.strength : Theme.strength.opacity(0.14), in: .capsule)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityAddTraits(on ? .isSelected : [])
                                    .contextMenu {
                                        if plan != nil {
                                            Button("Move earlier", systemImage: "arrow.left") { updatePlan { _ = $0.move(ex.id, by: -1) } }
                                            Button("Move later", systemImage: "arrow.right") { updatePlan { _ = $0.move(ex.id, by: 1) } }
                                            Button("Skip today", systemImage: "forward") { skip(ex.id) }
                                        }
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                        if let routine {
                            let done = shown.filter { setsToday($0) > 0 }.count
                            HStack {
                                Text("\(done) of \(shown.count) exercises done today").font(.subheadline).foregroundStyle(.secondary)
                                Spacer()
                                if let next = nextExercise {
                                    Button("Next: \(next.name)") { selectedID = next.id }
                                        .font(.subheadline.weight(.semibold))
                                }
                            }
                            .accessibilityElement(children: .contain)
                            .accessibilityLabel("Routine \(routine.name)")
                            if plan != nil {
                                Button("Reorder or skip for today", systemImage: "arrow.up.arrow.down") { editingPlan = true }
                                    .font(.subheadline)
                            }
                        }
                    }
                } header: {
                    HStack {
                        Text("Exercise")
                        Spacer()
                        Menu {
                            Picker("Routine", selection: routineChoice) {
                                Text("All exercises").tag("")
                                ForEach(routines) { Text($0.name).tag($0.id.uuidString) }
                            }
                            Button("Edit routines", systemImage: "pencil") { editingRoutines = true }
                        } label: {
                            Label(routine?.name ?? "Routine", systemImage: "list.number").textCase(nil)
                        }
                        .font(.subheadline)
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
                        SetTypePicker(type: $type)
                        TextField("Note (optional)", text: $note)
                        Picker("Rest timer", selection: $restSeconds) {
                            Text("Off").tag(0)
                            ForEach([30, 60, 90, 120, 180], id: \.self) { Text(RestTimer.duration($0)).tag($0) }
                        }
                    } header: {
                        Text("New set")
                    } footer: {
                        if let last = ex.prefillSet {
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
            .scrollDismissesKeyboard(.immediately)   // the number pad has no key to close it
            .safeAreaInset(edge: .bottom) { entryButtons }
            .onAppear { if selectedID == nil || !shown.contains(where: { $0.id == selectedID }) { selectedID = shown.first?.id; prefill() } }
            .onChange(of: selectedID) { prefill(); logError = nil }
            .onAppear(perform: endStaleRoutine)
            .onChange(of: scenePhase) { _, phase in
                restPhaseChanged(phase)
                if phase == .active { endStaleRoutine() }
            }
            .sheet(isPresented: $editingPlan) {
                if let p = plan, let routine {
                    RoutinePlanSheet(plan: Binding(get: { plan ?? p }, set: { planText = $0.encoded }),
                                     routineName: routine.name,
                                     setsToday: { id in todaySession?.sets.filter { $0.exercise?.id == id }.count ?? 0 },
                                     onEnd: endRoutine)
                }
            }
            .sensoryFeedback(.success, trigger: restFinished)
            .sensoryFeedback(.success, trigger: bestCount)
            .sheet(isPresented: $editingRoutines) { NavigationStack { RoutinesView().toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { editingRoutines = false } } } } }
        }
    }

    /// Bottom of the screen for one-handed use. Repeat is a single tap.
    @ViewBuilder private var entryButtons: some View {
        if let ex = selected {
          VStack(spacing: 10) {
            if let personalBest {
                Label(personalBest, systemImage: "trophy.fill")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(Theme.energy.opacity(0.2), in: .capsule)
                    .foregroundStyle(Theme.energy)
                    .transition(.scale.combined(with: .opacity))
            }
            if let logError {
                Label(logError, systemImage: "exclamationmark.triangle.fill")
                    .font(.subheadline)
                    .foregroundStyle(Theme.low)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if rest.isRunning {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    let left = rest.secondsLeft(at: ctx.date)
                    HStack {
                        Label("Rest " + RestTimer.clock(left), systemImage: "timer")
                            .font(.headline.monospacedDigit())
                            .accessibilityLabel("Rest, \(left) seconds left")
                        Spacer()
                        Button("+15 s") { rest.extend(by: 15, now: .now); scheduleRestEnd() }
                        Button("Skip") { stopRest() }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                }
            }
            HStack(spacing: 12) {
                if let last = ex.lastSet {
                    Button {
                        add(ex, reps: last.reps, weight: last.weightKg, note: last.note, type: last.type)
                    } label: {
                        let kind = last.type.badge.map { " (\($0.lowercased()))" } ?? ""
                        let text = ex.describe(SetRecord(date: last.createdAt, reps: last.reps, weightKg: last.weightKg))
                        Label("Repeat \(text)\(kind)", systemImage: "arrow.counterclockwise")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
                Button {
                    add(ex, reps: reps, weight: weight, note: note, type: type)
                    if logError == nil { note = ""; type = .normal }
                } label: {
                    Label("Add set", systemImage: "plus").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }
            .controlSize(.large)
            .buttonBorderShape(.capsule)
          }
            .tint(Theme.strength)
            .padding()
            .background(.bar)
            .animation(.snappy, value: personalBest)
        }
    }

    /// A routine picked on an earlier day (or before plans existed) ends, so today starts with the Start buttons.
    private func endStaleRoutine() {
        if routine != nil, plan == nil { endRoutine() }
    }

    /// One tap: today's plan from the routine's order, first exercise selected and pre-filled from its last set.
    private func start(_ r: Routine) {
        let p = RoutinePlan.start(r, active: exercises, on: calendar.dayKey())
        planText = p.encoded
        activeRoutineID = r.id.uuidString
        selectedID = p.next(after: nil, done: doneToday) ?? p.remaining.first
        prefill()
    }

    private func endRoutine() {
        planText = ""
        activeRoutineID = ""
        if selected == nil { selectedID = exercises.first?.id }
    }

    private func updatePlan(_ change: (inout RoutinePlan) -> Void) {
        guard var p = plan else { return }
        change(&p)
        planText = p.encoded
    }

    private func skip(_ id: UUID) {
        updatePlan { $0.skip(id) }
        if selectedID == id { selectedID = shown.first { !doneToday.contains($0.id) }?.id ?? shown.first?.id }
    }

    /// With a plan: the next exercise with no sets yet. Without: the one after the selected one.
    private var nextExercise: Exercise? {
        if let plan {
            return plan.next(after: selectedID, done: doneToday).flatMap { id in exercises.first { $0.id == id } }
        }
        guard let i = shown.firstIndex(where: { $0.id == selectedID }), i + 1 < shown.count else { return nil }
        return shown[i + 1]
    }

    /// Buzzes when rest is over. There are no notifications, so it only buzzes if you're still here.
    private func scheduleRestEnd() {
        restTask?.cancel()
        guard let end = rest.end else { return }
        restTask = Task {
            try? await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow)))
            guard !Task.isCancelled, rest.end == end else { return }
            rest.stop()
            restFinished += 1
            AccessibilityNotification.Announcement("Rest over").post()
        }
    }
    private func stopRest() { restTask?.cancel(); rest.stop() }

    /// Leaving the app pauses the buzz, not the countdown. Coming back, rest that ran out while you
    /// were away is cleared quietly (a late buzz would be confusing); rest still running carries on.
    private func restPhaseChanged(_ phase: ScenePhase) {
        switch phase {
        case .background: restTask?.cancel()
        case .active: if rest.clearIfEnded(at: .now) { restTask?.cancel() } else { scheduleRestEnd() }
        default: break
        }
    }

    private func prefill() {
        type = .normal
        let last = selected?.prefillSet
        reps = last?.reps ?? 10   // never logged: start fresh, not from the exercise before it
        weight = last?.weightKg ?? 0
    }

    private func add(_ exercise: Exercise, reps: Int, weight: Double, note: String, type: SetType) {
        do {
            let logged = try SetLogger.log(exercise, reps: reps, weightKg: weight, note: note, type: type, in: context, calendar: calendar)
            logError = nil
            if let text = logged.personalBest {
                personalBest = text
                bestCount += 1
                AccessibilityNotification.Announcement(text).post()
                Task { try? await Task.sleep(for: .seconds(5)); if personalBest == text { personalBest = nil } }
            }
            if restSeconds > 0 { rest.start(seconds: restSeconds, now: .now); scheduleRestEnd() }
        } catch let problem as SetRules.Problem {
            logError = problem.message
            AccessibilityNotification.Announcement(problem.message).post()
        } catch {
            logError = "Couldn't save the set: \(error.localizedDescription)"
        }
    }
}

struct SetTypePicker: View {
    @Binding var type: SetType

    var body: some View {
        Picker("Set type", selection: $type) {
            ForEach(SetType.allCases, id: \.self) { Text($0.label).tag($0) }
        }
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
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        HStack {
            Text("Duration")
            Spacer()
            TextField("minutes", value: Binding(get: { session.durationMinutes },
                                                set: { session.durationMinutes = $0.map { min(max($0, 0), 600) } }), format: .number)
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: 90)
            Text("min").foregroundStyle(.secondary)
        }
        Picker("Effort (1–10)", selection: $session.effort) {
            Text("Not set").tag(Int?.none)
            ForEach(1...10, id: \.self) { Text("\($0)").tag(Optional($0)) }
        }
        if !session.countsTowardLoad {
            Text("Only warm-ups so far, and they don't count toward strength load.")
                .font(.footnote).foregroundStyle(.secondary)
        } else if session.load == nil {
            Text("Enter duration and effort so this session counts toward strength load.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        ForEach(session.sets.sorted { $0.createdAt < $1.createdAt }) { set in
            EditableSetRow(set: set)
                .swipeActions {
                    Button("Delete", systemImage: "trash", role: .destructive) { set.deleteWithUndo(context, undo) }
                }
                .accessibilityAction(named: "Delete") { set.deleteWithUndo(context, undo) }
        }
    }
}

/// Each row owns its edit sheet. One sheet on the ForEach is attached to every row at once,
/// and with two or more sets the copies close each other.
private struct EditableSetRow: View {
    let set: ExerciseSet
    @State private var editing = false

    var body: some View {
        Button { editing = true } label: { SetRow(set: set) }
            .tint(.primary)
            .sheet(isPresented: $editing) { SetEditor(set: set) }
    }
}

struct SetRow: View {
    let set: ExerciseSet
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(set.exercise?.name ?? "Unknown") · \(set.reps) reps").font(.body)
            Text([set.type.badge ?? "", set.weightText, set.note].filter { !$0.isEmpty }.joined(separator: " · "))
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
                WeightField(title: set.exercise?.kind == .bodyweight ? "Added weight" : "Weight",
                            weightKg: Binding(get: { set.weightKg }, set: { set.weightKg = min(max($0, 0), 1000) }))
                SetTypePicker(type: $set.type)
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
                        Text("\(s.sets.count) \(s.sets.count == 1 ? "set" : "sets") · \(s.durationMinutes.map { "\(Int($0)) min" } ?? "no duration") · effort \(s.effort.map(String.init) ?? "not set")")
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
            DatePicker("Date", selection: Binding(get: { session.date }, set: { session.move(to: $0) }), displayedComponents: [.date, .hourAndMinute])
            SessionDetails(session: session)
            Button("Delete session", role: .destructive) { confirmDelete = true }
        }
        .navigationTitle("Session")
        .onDisappear { try? context.save() }
        .confirmationDialog("Delete this session?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete session and its \(session.sets.count) \(session.sets.count == 1 ? "set" : "sets")", role: .destructive) {
                context.delete(session)
                try? context.save()
                dismiss()
            }
        } message: { Text("This can't be undone.") }
    }
}
