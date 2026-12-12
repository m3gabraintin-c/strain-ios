import Charts
import SwiftData
import SwiftUI
import StrainCore

/// Per-exercise progress cards. Shown on the Workouts tab, inside its navigation stack.
struct ProgressList: View {
    @Query(sort: \Exercise.createdAt) private var exercises: [Exercise]
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        let used = exercises.filter { !$0.sets.isEmpty }
        if used.isEmpty {
            Card {
                CardHeader(title: "No progress yet", symbol: "chart.bar.fill", color: Theme.strength)
                Caption("Log some sets and your progress shows up here.")
            }
        }
        ForEach(used) { ex in
            NavigationLink { ExerciseProgressView(exercise: ex) } label: { summary(ex) }
                .buttonStyle(CardButtonStyle())
        }
    }

    private func summary(_ ex: Exercise) -> some View {
        let records = ex.records
        let best = ProgressMath.best(records, repsFirst: ex.kind == .bodyweight)
        let weeks = ex.weeklyPoints(8)
        return Card {
            HStack {
                CardHeader(title: ex.name + (ex.isArchived ? " (archived)" : ""), symbol: ex.symbol, color: Theme.strength)
                Image(systemName: "chevron.right").foregroundStyle(.tertiary)
            }
            WeekBars(points: weeks, highlightLast: true)
                .frame(height: 50)
                .accessibilityHidden(true)
            HStack {
                if let best {
                    Label(ex.describe(best), systemImage: "trophy.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Theme.energy)
                }
                Spacer()
                Caption("\(records.reduce(0) { $0 + $1.reps }) reps total")
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Shows details")
    }
}

/// Weekly bars; the current week is brighter.
struct WeekBars: View {
    let points: [(week: Date, value: Double)]
    var highlightLast = false
    var showAxes = false
    /// Non-nil makes weeks tappable: the tapped week shows a callout with this text.
    var format: ((Double) -> String)? = nil
    @State private var selected: Date?

    var body: some View {
        Chart {
            ForEach(Array(points.enumerated()), id: \.offset) { i, p in
                BarMark(x: .value("Week", p.week, unit: .weekOfYear), y: .value("Value", p.value))
                    .foregroundStyle(LinearGradient(colors: [Theme.strength, Theme.load.opacity(0.6)], startPoint: .top, endPoint: .bottom))
                    .opacity(selected.map { $0 == p.week ? 1 : 0.35 } ?? (highlightLast && i < points.count - 1 ? 0.55 : 1))
                    .clipShape(.rect(cornerRadius: 4))
            }
            if let format, let sel = points.first(where: { $0.week == selected }) {
                SelectionMarks(date: sel.week, value: sel.value, unit: .weekOfYear, color: Theme.strength, showPoint: false,
                               title: "Week of " + sel.week.formatted(.dateTime.day().month()), text: format(sel.value))
            }
        }
        .tapToSelect(points.map(\.week), $selected, enabled: format != nil)
        .chartXAxis(showAxes ? .automatic : .hidden)
        .chartYAxis(showAxes ? .automatic : .hidden)
    }
}

struct ExerciseProgressView: View {
    let exercise: Exercise
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue

    var body: some View {
        let records = exercise.records
        let repsFirst = exercise.kind == .bodyweight
        let pbs = ProgressMath.personalBests(records, repsFirst: repsFirst)
        let best = ProgressMath.best(records, repsFirst: repsFirst)
        CardPage {
            Card(padding: 20) {
                VStack(spacing: 8) {
                    Image(systemName: "trophy.fill")
                        .font(.system(size: 44))
                        .foregroundStyle(LinearGradient(colors: [Theme.energy, Theme.load], startPoint: .top, endPoint: .bottom))
                        .accessibilityHidden(true)
                    Text(best.map { exercise.describe($0) } ?? "—").font(.title2.bold())
                    Caption("Best set")
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
            }
            let tiles = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 16)) : AnyLayout(HStackLayout(spacing: 16))
            tiles {
                stat("Total reps", "\(records.reduce(0) { $0 + $1.reps })", "repeat")
                stat("Sets logged", "\(records.count)", "square.stack.3d.up.fill")
            }
            Card {
                CardHeader(title: repsFirst ? "Weekly reps" : "Weekly volume", symbol: "chart.bar.fill", color: Theme.strength,
                           trailing: "last 12 weeks")
                let unit = WeightUnit(rawValue: unitRaw) ?? .kg
                let weeks = exercise.weeklyPoints(12).map { (week: $0.week, value: repsFirst ? $0.value : unit.value($0.value)) }
                let format: (Double) -> String = { v in repsFirst ? "\(Int(v)) reps"
                                                                  : v.formatted(.number.precision(.fractionLength(0))) + " \(unit.rawValue) volume" }
                WeekBars(points: weeks, highlightLast: true, showAxes: true, format: format)
                    .frame(minHeight: 180)
                    .accessibilityLabel("Weekly \(repsFirst ? "reps" : "volume") for the last 12 weeks")
                Caption((repsFirst ? "" : "Volume = reps × \(unit.rawValue)\(exercise.perArm ? " per arm" : ""). ") + "Tap a week for its total.")
                ChartTable(rows: weeks.reversed().map { ("Week of " + $0.week.formatted(.dateTime.day().month()), format($0.value)) })
            }
            recordsCard(records)
            if !repsFirst { oneRepMax(records) }
            Card {
                CardHeader(title: "Best set history", symbol: "trophy.fill", color: Theme.energy)
                ForEach(Array(pbs.reversed().enumerated()), id: \.offset) { index, pb in
                    HStack(spacing: 12) {
                        Image(systemName: index == 0 ? "trophy.fill" : "trophy")
                            .foregroundStyle(index == 0 ? Theme.energy : .secondary)
                            .frame(width: 24)
                        Text(exercise.describe(pb)).font(index == 0 ? .body.weight(.semibold) : .body)
                        Spacer()
                        Caption(pb.date.formatted(date: .abbreviated, time: .omitted))
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel((index == 0 ? "Current best: " : "Earlier best: ") + exercise.describe(pb))
                }
            }
        }
        .navigationTitle(exercise.name)
    }

    /// Every record kind for this exercise. Bodyweight exercises use reps only.
    @ViewBuilder private func recordsCard(_ records: [SetRecord]) -> some View {
        let bodyweight = exercise.kind == .bodyweight
        let r = ProgressMath.records(records, bodyweight: bodyweight)
        let unit = WeightUnit(rawValue: unitRaw) ?? .kg
        let per = exercise.perArm ? " per arm" : ""
        let day = { (d: Date) in d.formatted(date: .abbreviated, time: .omitted) }
        Card {
            CardHeader(title: "Records", symbol: "medal.fill", color: Theme.energy)
            if let top = r.top {
                recordRow(bodyweight ? "Most reps" : "Heaviest", bodyweight ? "\(top.reps) reps" : exercise.describe(top), day(top.date))
            }
            if let b = r.bestSession {
                recordRow("Best session", bodyweight ? "\(Int(b.total)) reps" : unit.value(b.total).formatted(.number.precision(.fractionLength(0))) + " \(unit.rawValue)\(per) volume", day(b.date))
            }
            if let e = r.oneRepMax {
                recordRow("Estimated 1RM", unit.text(e.kg) + per, day(e.set.date))
                Caption("An estimate (Epley) from \(exercise.describe(e.set)), not a lift you've done.")
            }
            if !r.repsAtWeight.isEmpty {
                Text("Most reps at each weight").font(.subheadline.weight(.semibold)).padding(.top, 4)
                ForEach(Array(r.repsAtWeight.enumerated()), id: \.offset) { _, set in
                    recordRow(unit.text(set.weightKg) + per, "\(set.reps) reps", day(set.date))
                }
            }
        }
    }

    private func recordRow(_ title: String, _ value: String, _ date: String) -> some View {
        HStack {
            Text(title)
            Spacer()
            VStack(alignment: .trailing, spacing: 0) {
                Text(value).font(.body.weight(.semibold)).monospacedDigit()
                Caption(date)
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// Best estimated one-rep max overall and per week, so progress shows even when reps and weight both change.
    @ViewBuilder private func oneRepMax(_ records: [SetRecord]) -> some View {
        let unit = WeightUnit(rawValue: unitRaw) ?? .kg
        let cal = Calendar.autoupdatingCurrent
        let estimates = records.compactMap { r in ProgressMath.estimatedOneRepMax(weightKg: r.weightKg, reps: r.reps).map { (r, $0) } }
        if let top = estimates.max(by: { $0.1 < $1.1 }) {
            let weeks = exercise.weeklyPoints(12).map { w in
                (week: w.week, value: unit.value(estimates.filter { cal.isDate($0.0.date, equalTo: w.week, toGranularity: .weekOfYear) }
                    .map(\.1).max() ?? 0))
            }
            let format: (Double) -> String = { v in v == 0 ? "no sets" : unit.text(unit.kg(v)) }
            Card {
                CardHeader(title: "Estimated one-rep max", symbol: "scalemass.fill", color: Theme.strength,
                           trailing: unit.text(top.1) + (exercise.perArm ? " per arm" : ""))
                WeekBars(points: weeks, highlightLast: true, showAxes: true, format: format)
                    .frame(minHeight: 160)
                    .accessibilityLabel("Best estimated one-rep max each week, last 12 weeks")
                Caption("The most you could likely lift once, worked out from your sets of 1–12 reps (weight × (1 + reps ÷ 30)). Best: \(exercise.describe(top.0)) on \(top.0.date.formatted(date: .abbreviated, time: .omitted)). An estimate, not a target: don't test it without a spotter.")
                ChartTable(rows: weeks.reversed().map { ("Week of " + $0.week.formatted(.dateTime.day().month()), format($0.value)) })
            }
        }
    }

    private func stat(_ title: String, _ value: String, _ symbol: String) -> some View {
        Card {
            IconChip(symbol: symbol, color: Theme.strength)
            Text(value).font(.title3.bold()).monospacedDigit()
            Caption(title)
        }
        .accessibilityElement(children: .combine)
    }
}

extension ExerciseSet {
    var record: SetRecord { SetRecord(date: createdAt, reps: reps, weightKg: weightKg, session: session?.id.uuidString) }
}

extension RecordKind {
    var label: String {
        switch self {
        case .weight: "heaviest weight"
        case .reps: "most reps"
        case .repsAtWeight: "most reps at this weight"
        case .sessionVolume: "best session"
        case .oneRepMax: "estimated one-rep max"
        }
    }
}

extension Exercise {
    var symbol: String { kind == .bodyweight ? "figure.strengthtraining.functional" : "dumbbell.fill" }

    /// Weekly totals (reps for bodyweight, reps × kg for weighted) for the last `count` weeks.
    func weeklyPoints(_ count: Int, calendar: Calendar = .autoupdatingCurrent) -> [(week: Date, value: Double)] {
        let totals = ProgressMath.weeklyVolume(records, repsOnly: kind == .bodyweight, calendar: calendar)
        guard let thisWeek = calendar.dateInterval(of: .weekOfYear, for: .now)?.start else { return [] }
        return (0..<count).reversed().map { i in
            let w = calendar.date(byAdding: .weekOfYear, value: -i, to: thisWeek)!
            return (w, totals[w] ?? 0)
        }
    }

    var records: [SetRecord] {
        sets.map(\.record)
    }

    /// Records `set` beats, against this exercise's sets logged before it.
    func newRecords(_ set: SetRecord) -> [RecordKind] {
        ProgressMath.newRecords(set, earlier: records.filter { $0.date < set.date }, bodyweight: kind == .bodyweight)
    }

    func describe(_ r: SetRecord) -> String {
        let w = WeightUnit.current.text(r.weightKg)
        switch kind {
        case .bodyweight: return "\(r.reps) reps" + (r.weightKg > 0 ? " +\(w)" : "")
        case .weighted: return "\(w)\(perArm ? " per arm" : "") × \(r.reps)"
        }
    }
}
