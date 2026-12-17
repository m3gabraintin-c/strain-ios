import SwiftUI
import StrainCore

/// An Apple Health workout or a logged strength session, as listed on the Workouts tab.
enum WorkoutEntry: Identifiable {
    case health(WorkoutSummary), strength(TrainingSession)
    var id: String { switch self { case .health(let w): "h\(w.id)"; case .strength(let s): "s\(s.id)" } }
    var date: Date { switch self { case .health(let w): w.start; case .strength(let s): s.date } }
    /// Session effort 1–10; Apple Health workouts don't have one.
    var effort: Int? { switch self { case .health: nil; case .strength(let s): s.effort } }
}

/// A day picked on the calendar, for `.sheet(item:)`.
struct PickedDay: Identifiable {
    let date: Date
    var id: Date { date }
}

/// One workout or session in a list; `open` shows its details.
struct WorkoutEntryRow: View {
    let entry: WorkoutEntry
    let open: () -> Void
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        let (symbol, color, title, detail): (String, Color, String, [String?]) = switch entry {
        case .health(let w):
            (workoutSymbol(w.name), Theme.recovery, w.name,
             [durationText(w.duration), w.energyKcal.map { formatted($0, 0, "kcal") }, w.averageHeartRate.map { "avg \(formatted($0, 0, "bpm"))" }])
        case .strength(let s):
            ("dumbbell.fill", Theme.strength, "Strength session",
             [s.durationMinutes.map { durationText($0 * 60) }, "\(s.sets.count) set\(s.sets.count == 1 ? "" : "s")",
              Set(s.sets.compactMap { $0.exercise?.name }).sorted().prefix(3).joined(separator: ", ")])
        }
        return Button(action: open) {
            Card {
                HStack(spacing: 12) {
                    IconChip(symbol: symbol, color: color, size: 40)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(title).font(.subheadline.weight(.semibold))
                        Caption(entry.date.formatted(.dateTime.weekday(.abbreviated).day().month().hour().minute()))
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

/// Month calendar of training days, shaded by the hardest session's effort with the word underneath,
/// so colour is never the only signal. Tapping a marked day calls `pick` with that day.
struct TrainingCalendarCard: View {
    let entries: [WorkoutEntry]
    let pick: (Date) -> Void
    @State private var month = Date.now
    @Environment(\.colorScheme) private var scheme
    private var cal: Calendar { .autoupdatingCurrent }

    var body: some View {
        let days = TrainingCalendar.month(containing: month, entries: entries.map { .init(date: $0.date, effort: $0.effort) }, calendar: cal)
        let shown = days.filter { $0.inMonth && $0.workouts > 0 }
        let total = shown.reduce(0) { $0 + $1.workouts }
        Card {
            HStack {
                Button { step(-1) } label: { Image(systemName: "chevron.left").frame(width: 44, height: 44) }
                    .accessibilityLabel("Previous month")
                Spacer()
                Text(month.formatted(.dateTime.month(.wide).year())).font(.headline).accessibilityAddTraits(.isHeader)
                Spacer()
                Button { step(1) } label: { Image(systemName: "chevron.right").frame(width: 44, height: 44) }
                    .accessibilityLabel("Next month")
            }
            Caption(shown.isEmpty ? "No workouts this month."
                    : "\(shown.count) training day\(shown.count == 1 ? "" : "s"), \(total) workout\(total == 1 ? "" : "s")")
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                ForEach(0..<7, id: \.self) { i in
                    Text(days[i].date.formatted(.dateTime.weekday(.narrow)))
                        .font(.caption2).foregroundStyle(.secondary)
                        .accessibilityHidden(true)
                }
                ForEach(days) { cell($0) }
            }
            Caption("Each day shows its hardest session's effort: Easy 1–3, Mod 4–6, Hard 7–8, Max 9–10. Done means a workout with no effort entered, such as one from Apple Health. Tap a day for its sessions.")
        }
    }

    private func step(_ n: Int) {
        if let d = cal.date(byAdding: .month, value: n, to: month) { month = d }
    }

    @ViewBuilder private func cell(_ day: TrainingDay) -> some View {
        let isToday = cal.isDateInToday(day.date)
        let label = VStack(spacing: 1) {
            Text("\(cal.component(.day, from: day.date))").font(.subheadline.weight(.semibold)).monospacedDigit()
            Text(day.band?.shortLabel ?? " ").font(.caption2.weight(.semibold))
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity, minHeight: 46)
        .foregroundStyle(textColor(day.band))
        .background(fill(day.band), in: .rect(cornerRadius: 9, style: .continuous))
        .overlay {
            if isToday { RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(Color.primary, lineWidth: 2) }
        }
        .opacity(day.inMonth ? 1 : 0.4)
        if let band = day.band {
            Button { pick(day.date) } label: { label }
                .buttonStyle(.plain)
                .accessibilityLabel(accessibilityText(day, band))
                .accessibilityHint("Shows sessions")
        } else {
            label.accessibilityHidden(true)
        }
    }

    private func fill(_ band: EffortBand?) -> Color {
        guard let band else { return Color.secondary.opacity(0.1) }
        return Theme.strength.opacity(band.shade)
    }

    private func textColor(_ band: EffortBand?) -> Color {
        guard let band, band.shade >= 0.75 else { return .primary }
        return scheme == .dark ? .black : .white
    }

    private func accessibilityText(_ day: TrainingDay, _ band: EffortBand) -> String {
        let date = day.date.formatted(date: .complete, time: .omitted)
        let count = "\(day.workouts) workout\(day.workouts == 1 ? "" : "s")"
        return day.effort.map { "\(date): \(count), hardest effort \($0) of 10, \(band.label)" } ?? "\(date): \(count), \(band.label)"
    }
}

/// Everything logged on one calendar day.
struct TrainingDaySheet: View {
    let date: Date
    let entries: [WorkoutEntry]
    let longest: TimeInterval
    @State private var openWorkout: WorkoutSummary?
    @State private var openSession: TrainingSession?

    var body: some View {
        DetailSheet(title: dayText(date)) {
            if entries.isEmpty { Caption("Nothing logged on this day any more.") }
            ForEach(entries) { e in
                WorkoutEntryRow(entry: e) {
                    switch e { case .health(let w): openWorkout = w; case .strength(let s): openSession = s }
                }
            }
        }
        .sheet(item: $openWorkout) { WorkoutDetailView(workout: $0, longest: max(longest, $0.duration)) }
        .sheet(item: $openSession) { StrengthSessionDetailView(session: $0) }
    }
}
