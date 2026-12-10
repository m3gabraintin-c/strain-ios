import Charts
import SwiftData
import SwiftUI
import StrainCore

struct ProgressScreen: View {
    @Query(sort: \Exercise.createdAt) private var exercises: [Exercise]

    var body: some View {
        NavigationStack {
            List {
                let used = exercises.filter { !$0.sets.isEmpty }
                if used.isEmpty {
                    Text("Log some sets and your progress shows up here.").foregroundStyle(.secondary)
                }
                ForEach(used) { ex in
                    NavigationLink { ExerciseProgressView(exercise: ex) } label: { summary(ex) }
                }
            }
            .navigationTitle("Progress")
        }
    }

    private func summary(_ ex: Exercise) -> some View {
        let records = ex.records
        let best = ProgressMath.best(records, repsFirst: ex.kind == .bodyweight)
        return VStack(alignment: .leading, spacing: 2) {
            Text(ex.name + (ex.isArchived ? " (archived)" : "")).font(.headline)
            Text("Best: \(best.map { ex.describe($0) } ?? "—") · \(records.reduce(0) { $0 + $1.reps }) total reps")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

struct ExerciseProgressView: View {
    let exercise: Exercise
    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let records = exercise.records
        let repsFirst = exercise.kind == .bodyweight
        let weeks = weeklyPoints(records, repsOnly: repsFirst)
        let pbs = ProgressMath.personalBests(records, repsFirst: repsFirst)
        List {
            Section("Summary") {
                LabeledContent("Best set", value: ProgressMath.best(records, repsFirst: repsFirst).map { exercise.describe($0) } ?? "—")
                LabeledContent("Total reps", value: "\(records.reduce(0) { $0 + $1.reps })")
                LabeledContent("Sets logged", value: "\(records.count)")
            }
            Section {
                Chart(weeks, id: \.week) { p in
                    BarMark(x: .value("Week", p.week, unit: .weekOfYear), y: .value(repsFirst ? "Reps" : "Volume", p.value))
                        .foregroundStyle(Color.accentColor)
                }
                .frame(minHeight: 180)
                .accessibilityLabel("Weekly \(repsFirst ? "reps" : "volume") for the last 12 weeks")
            } header: {
                Text(repsFirst ? "Weekly reps" : "Weekly volume (reps × kg\(exercise.perArm ? " per arm" : ""))")
            } footer: {
                Text("Last 12 weeks.")
            }
            Section("Personal bests") {
                ForEach(Array(pbs.reversed().enumerated()), id: \.offset) { index, pb in
                    HStack {
                        Label(exercise.describe(pb), systemImage: index == 0 ? "trophy.fill" : "trophy")
                        Spacer()
                        Text(pb.date.formatted(date: .abbreviated, time: .omitted)).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel((index == 0 ? "Current best: " : "Earlier best: ") + exercise.describe(pb))
                }
            }
        }
        .navigationTitle(exercise.name)
    }

    private func weeklyPoints(_ records: [SetRecord], repsOnly: Bool) -> [(week: Date, value: Double)] {
        let totals = ProgressMath.weeklyVolume(records, repsOnly: repsOnly, calendar: calendar)
        guard let thisWeek = calendar.dateInterval(of: .weekOfYear, for: .now)?.start else { return [] }
        return (0..<12).reversed().map { i in
            let w = calendar.date(byAdding: .weekOfYear, value: -i, to: thisWeek)!
            return (w, totals[w] ?? 0)
        }
    }
}

extension Exercise {
    var records: [SetRecord] {
        sets.map { SetRecord(date: $0.createdAt, reps: $0.reps, weightKg: $0.weightKg) }
    }

    func describe(_ r: SetRecord) -> String {
        let kg = r.weightKg.formatted(.number.precision(.fractionLength(0...2)))
        switch kind {
        case .bodyweight: return "\(r.reps) reps" + (r.weightKg > 0 ? " +\(kg) kg" : "")
        case .weighted: return "\(kg) kg\(perArm ? " per arm" : "") × \(r.reps)"
        }
    }
}
