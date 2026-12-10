import SwiftData
import SwiftUI
import StrainCore

/// Every workout in one place: Apple Health workouts and the strength sessions logged here, newest first.
/// The Progress view (per-exercise bests and weekly volume) is the second half of this tab.
struct WorkoutsScreen: View {
    @Environment(HealthModel.self) private var health
    @Query(sort: \TrainingSession.date, order: .reverse) private var sessions: [TrainingSession]
    @AppStorage("workoutsTab") private var tab = "history"
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue   // redraws when the unit changes
    @State private var openWorkout: WorkoutSummary?
    @State private var openSession: TrainingSession?

    private enum Entry: Identifiable {
        case health(WorkoutSummary), strength(TrainingSession)
        var id: String { switch self { case .health(let w): "h\(w.id)"; case .strength(let s): "s\(s.id)" } }
        var date: Date { switch self { case .health(let w): w.start; case .strength(let s): s.date } }
    }

    var body: some View {
        NavigationStack {
            CardPage {
                if health.snapshot?.isSample == true { SampleBanner() }
                Picker("Show", selection: $tab) {
                    Text("History").tag("history")
                    Text("Progress").tag("progress")
                }
                .pickerStyle(.segmented)
                if tab == "progress" { ProgressList() } else { history }
            }
            .navigationTitle("Workouts")
            .sheet(item: $openWorkout) { w in
                WorkoutDetailView(workout: w, longest: health.snapshot?.workouts.map(\.duration).max() ?? w.duration)
            }
            .sheet(item: $openSession) { StrengthSessionDetailView(session: $0) }
        }
    }

    @ViewBuilder private var history: some View {
        let entries = ((health.snapshot?.workouts ?? []).map(Entry.health) + sessions.filter { !$0.sets.isEmpty }.map(Entry.strength))
            .sorted { $0.date > $1.date }
        if entries.isEmpty {
            Card {
                CardHeader(title: "No workouts yet", symbol: "figure.mixed.cardio", color: Theme.recovery)
                Caption("Workouts you record in Apple Health (for example with an Apple Watch or the Fitness app) and strength sessions you log here show up in this list.")
            }
        }
        if !entries.isEmpty {
            WeeklySummaryCard(items: entries.map { e in
                switch e {
                case .health(let w): (w.start, w.name, w.duration / 60)
                case .strength(let s): (s.date, "Strength", s.durationMinutes)
                }
            })
        }
        let months = Dictionary(grouping: entries) { Calendar.autoupdatingCurrent.dateInterval(of: .month, for: $0.date)!.start }
        ForEach(months.keys.sorted(by: >), id: \.self) { month in
            let items = months[month]!
            Text(month.formatted(.dateTime.month(.wide).year()) + " · \(items.count) workout\(items.count == 1 ? "" : "s")")
                .font(.headline)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 4)
                .accessibilityAddTraits(.isHeader)
            ForEach(items) { row($0) }
        }
        if health.snapshot?.isSample != true, health.snapshot != nil {
            Caption("Apple Health workouts from the last \(HealthModel.historyDays) days.")
        }
    }

    private func row(_ e: Entry) -> some View {
        let (symbol, color, title, detail): (String, Color, String, [String?]) = switch e {
        case .health(let w):
            (workoutSymbol(w.name), Theme.recovery, w.name,
             [durationText(w.duration), w.energyKcal.map { formatted($0, 0, "kcal") }, w.averageHeartRate.map { "avg \(formatted($0, 0, "bpm"))" }])
        case .strength(let s):
            ("dumbbell.fill", Theme.strength, "Strength session",
             [s.durationMinutes.map { durationText($0 * 60) }, "\(s.sets.count) set\(s.sets.count == 1 ? "" : "s")",
              Set(s.sets.compactMap { $0.exercise?.name }).sorted().prefix(3).joined(separator: ", ")])
        }
        return Button {
            switch e { case .health(let w): openWorkout = w; case .strength(let s): openSession = s }
        } label: {
            Card {
                HStack(spacing: 12) {
                    IconChip(symbol: symbol, color: color, size: 40)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(title).font(.subheadline.weight(.semibold))
                        Caption(e.date.formatted(.dateTime.weekday(.abbreviated).day().month().hour().minute()))
                        Caption(detail.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                }
            }
        }
        .buttonStyle(CardButtonStyle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Shows details")
    }
}

/// A logged strength session: totals, then the sets grouped by exercise.
struct StrengthSessionDetailView: View {
    let session: TrainingSession
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        let sets = session.sets.sorted { $0.createdAt < $1.createdAt }
        let byExercise = Dictionary(grouping: sets) { $0.exercise?.name ?? "Deleted exercise" }
        let order = byExercise.keys.sorted { (byExercise[$0]!.first!.createdAt) < (byExercise[$1]!.first!.createdAt) }
        DetailSheet(title: "Strength session") {
            Card(padding: 20) {
                VStack(spacing: 8) {
                    IconChip(symbol: "dumbbell.fill", color: Theme.strength, size: 64)
                    Text("Strength session").font(.title2.bold())
                    Caption(session.date.formatted(date: .complete, time: .shortened))
                }
                .frame(maxWidth: .infinity)
            }
            Card {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                    StatTile(title: "Duration", value: session.durationMinutes.map { durationText($0 * 60) } ?? "Not entered")
                    StatTile(title: "Effort", value: session.effort.map { "\($0) of 10" } ?? "Not entered")
                    StatTile(title: "Sets", value: "\(sets.count)", detail: "\(order.count) exercise\(order.count == 1 ? "" : "s")")
                    StatTile(title: "Reps", value: "\(sets.reduce(0) { $0 + $1.reps })")
                    StatTile(title: "Strength load", value: session.load.map { $0.formatted(.number.precision(.fractionLength(0))) } ?? "Not available",
                             detail: "minutes × effort")
                }
                if session.load == nil {
                    Caption("Add duration and effort in Log → History so this session counts toward training load.")
                }
            }
            ForEach(order, id: \.self) { name in
                let exSets = byExercise[name]!
                Card {
                    CardHeader(title: name, symbol: exSets.first?.exercise?.symbol ?? "dumbbell.fill", color: Theme.strength,
                               trailing: "\(exSets.count) set\(exSets.count == 1 ? "" : "s")")
                    ForEach(Array(exSets.enumerated()), id: \.element.id) { i, set in
                        HStack {
                            Text("Set \(i + 1)").foregroundStyle(.secondary)
                            Spacer()
                            Text("\(set.reps) reps · \(set.weightText)").monospacedDigit()
                        }
                        .font(.subheadline)
                        .accessibilityElement(children: .combine)
                        if !set.note.isEmpty { Caption(set.note) }
                    }
                }
            }
        }
    }
}

/// "1 hr 5 min" style, from seconds.
func durationText(_ seconds: TimeInterval) -> String {
    Duration.seconds(seconds).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated))
}

/// This week's minutes by type, a 4-week calendar of training days and the run of weeks with a workout.
struct WeeklySummaryCard: View {
    /// (start, type, minutes if known)
    let items: [(Date, String, Double?)]
    private var cal: Calendar { .autoupdatingCurrent }

    var body: some View {
        let thisWeek = cal.dateInterval(of: .weekOfYear, for: .now)!
        let week = items.filter { thisWeek.contains($0.0) }
        let minutes = week.compactMap(\.2).reduce(0, +)
        let byType = Dictionary(grouping: week.filter { $0.2 != nil }, by: \.1).mapValues { $0.compactMap(\.2).reduce(0, +) }
            .sorted { $0.value > $1.value }
        let trainingDays = Set(items.map { cal.startOfDay(for: $0.0) })
        Card {
            CardHeader(title: "This week", symbol: "calendar", color: Theme.recovery,
                       trailing: streak > 0 ? "\(streak)-week streak" : nil)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 10)], spacing: 10) {
                StatTile(title: "Workouts", value: "\(week.count)")
                StatTile(title: "Time", value: durationText(minutes * 60))
                StatTile(title: "Training days", value: "\(Set(week.map { cal.startOfDay(for: $0.0) }).count) of 7")
            }
            if !byType.isEmpty {
                Caption(byType.prefix(4).map { "\($0.key) \(durationText($0.value * 60))" }.joined(separator: " · "))
            }
            calendarGrid(trainingDays, weekStart: thisWeek.start)
            Caption(streak > 0 ? "Streak: weeks in a row with at least one workout. Rest days are part of training; they don't break it."
                               : "Your streak starts with the first week that has a workout.")
        }
    }

    /// Consecutive weeks with a workout, counting back from this week (or last week, if this one has none yet).
    private var streak: Int {
        let weeks = Set(items.compactMap { cal.dateInterval(of: .weekOfYear, for: $0.0)?.start })
        var w = cal.dateInterval(of: .weekOfYear, for: .now)!.start
        if !weeks.contains(w) { w = cal.date(byAdding: .weekOfYear, value: -1, to: w)! }
        var n = 0
        while weeks.contains(w) { n += 1; w = cal.date(byAdding: .weekOfYear, value: -1, to: w)! }
        return n
    }

    private func calendarGrid(_ days: Set<Date>, weekStart: Date) -> some View {
        let first = cal.date(byAdding: .weekOfYear, value: -3, to: weekStart)!
        let today = cal.startOfDay(for: .now)
        return VStack(spacing: 6) {
            HStack {
                ForEach(0..<7, id: \.self) { i in
                    Text(cal.date(byAdding: .day, value: i, to: weekStart)!.formatted(.dateTime.weekday(.narrow)))
                        .font(.caption2).foregroundStyle(.secondary).frame(maxWidth: .infinity)
                }
            }
            ForEach(0..<4, id: \.self) { row in
                HStack {
                    ForEach(0..<7, id: \.self) { col in
                        let d = cal.date(byAdding: .day, value: row * 7 + col, to: first)!
                        Circle()
                            .fill(days.contains(d) ? Theme.recovery : Color.secondary.opacity(d > today ? 0.06 : 0.18))
                            .overlay { if d == today { Circle().stroke(Color.primary, lineWidth: 1.5) } }
                            .frame(width: 18, height: 18)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Last 4 weeks: \(days.filter { $0 >= first }.count) training days")
    }
}
