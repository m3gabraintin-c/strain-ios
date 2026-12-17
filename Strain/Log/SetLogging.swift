import Foundation
import SwiftData
import StrainCore

/// What counts as a valid set. The Log screen and the Siri/Shortcuts actions both check these.
enum SetRules {
    static let reps = 0...1000
    static let maxWeightKg = 1000.0

    enum Problem: Error, Equatable, CustomLocalizedStringResourceConvertible {
        case reps(Int)
        case weight
        case archived(String)

        var message: String {
            switch self {
            case .reps(let n): "\(n) reps isn't possible here. Reps must be between \(SetRules.reps.lowerBound) and \(SetRules.reps.upperBound)."
            case .weight: "The weight must be between 0 and \(WeightUnit.current.text(SetRules.maxWeightKg))."
            case .archived(let name): "\(name) is archived. Bring it back in Settings > Exercises first."
            }
        }
        var localizedStringResource: LocalizedStringResource { "\(message)" }
    }

    static func check(reps: Int, weightKg: Double, exercise: Exercise) -> Problem? {
        if exercise.isArchived { return .archived(exercise.name) }
        if !Self.reps.contains(reps) { return .reps(reps) }
        if !weightKg.isFinite || weightKg < 0 || weightKg > maxWeightKg + 0.001 { return .weight }
        return nil
    }
}

/// Adds sets and starts sessions. Shared by the Log screen and the App Intents, so both behave the same.
@MainActor
enum SetLogger {
    struct Logged {
        let set: ExerciseSet
        let session: TrainingSession
        /// "New personal best: 12.5 kg per arm × 10", or nil.
        let personalBest: String?
    }

    /// The latest session dated today, if any.
    static func todaySession(_ context: ModelContext, calendar: Calendar = .autoupdatingCurrent, now: Date = .now) -> TrainingSession? {
        let start = calendar.startOfDay(for: now)
        guard let end = calendar.date(byAdding: .day, value: 1, to: start) else { return nil }
        var fetch = FetchDescriptor<TrainingSession>(predicate: #Predicate { $0.date >= start && $0.date < end },
                                                     sortBy: [SortDescriptor(\.date, order: .reverse)])
        fetch.fetchLimit = 1
        return try? context.fetch(fetch).first
    }

    /// Today's session, created if there isn't one yet.
    static func startSession(_ context: ModelContext, calendar: Calendar = .autoupdatingCurrent,
                             now: Date = .now) throws -> (session: TrainingSession, created: Bool) {
        if let s = todaySession(context, calendar: calendar, now: now) { return (s, false) }
        let s = TrainingSession(date: now)
        context.insert(s)
        try context.save()
        return (s, true)
    }

    static func log(_ exercise: Exercise, reps: Int, weightKg: Double, note: String = "", in context: ModelContext,
                    calendar: Calendar = .autoupdatingCurrent, now: Date = .now) throws -> Logged {
        if let problem = SetRules.check(reps: reps, weightKg: weightKg, exercise: exercise) { throw problem }
        let session = todaySession(context, calendar: calendar, now: now) ?? {
            let s = TrainingSession(date: now)
            context.insert(s)
            return s
        }()
        // A personal best beats every earlier set of this exercise; the very first set doesn't count as one.
        let repsFirst = exercise.kind == .bodyweight
        let new = SetRecord(date: now, reps: reps, weightKg: weightKg)
        let earlier = exercise.sets.map { SetRecord(date: $0.createdAt, reps: $0.reps, weightKg: $0.weightKg) }
        var best: String?
        if let top = ProgressMath.best(earlier, repsFirst: repsFirst), ProgressMath.isBetter(new, than: top, repsFirst: repsFirst) {
            best = "New personal best: \(exercise.describe(new))"
        }
        let set = ExerciseSet(reps: reps, weightKg: weightKg, note: note, createdAt: now, exercise: exercise, session: session)
        context.insert(set)
        try context.save()
        return Logged(set: set, session: session, personalBest: best)
    }
}
