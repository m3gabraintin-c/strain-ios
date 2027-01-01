import Foundation
import StrainCore
import SwiftData

enum ExerciseKind: String, Codable, CaseIterable, Identifiable {
    case weighted, bodyweight
    var id: String { rawValue }
    var label: String { self == .weighted ? "Weighted" : "Bodyweight" }
}

@Model
final class Exercise {
    @Attribute(.unique) var id: UUID
    var name: String
    var kindRaw: String
    var perArm: Bool
    var isArchived: Bool
    var createdAt: Date
    @Relationship(deleteRule: .cascade, inverse: \ExerciseSet.exercise) var sets: [ExerciseSet] = []

    init(id: UUID = UUID(), name: String, kind: ExerciseKind, perArm: Bool = false,
         isArchived: Bool = false, createdAt: Date = .now) {
        self.id = id
        self.name = name
        self.kindRaw = kind.rawValue
        self.perArm = perArm
        self.isArchived = isArchived
        self.createdAt = createdAt
    }

    var kind: ExerciseKind {
        get { ExerciseKind(rawValue: kindRaw) ?? .weighted }
        set { kindRaw = newValue.rawValue }
    }

    var lastSet: ExerciseSet? { sets.max { $0.createdAt < $1.createdAt } }

    /// What the Log screen and Siri pre-fill from: the last set that wasn't a warm-up, or the last warm-up if that's all there is.
    var prefillSet: ExerciseSet? { sets.filter(\.type.counts).max { $0.createdAt < $1.createdAt } ?? lastSet }
}

extension SetType {
    var label: String {
        switch self {
        case .normal: "Normal"
        case .warmUp: "Warm-up"
        case .dropSet: "Drop set"
        case .failure: "To failure"
        }
    }
    /// The label, or nil for a normal set, which needs no mark in lists.
    var badge: String? { self == .normal ? nil : label }
}

/// One training day. Duration and effort stay nil until entered, so no load is invented.
@Model
final class TrainingSession {
    @Attribute(.unique) var id: UUID
    var date: Date
    var durationMinutes: Double?
    var effort: Int?
    @Relationship(deleteRule: .cascade, inverse: \ExerciseSet.session) var sets: [ExerciseSet] = []

    init(id: UUID = UUID(), date: Date = .now, durationMinutes: Double? = nil, effort: Int? = nil) {
        self.id = id
        self.date = date
        self.durationMinutes = durationMinutes
        self.effort = effort
    }

    /// Changes when the session happened. Its sets move with it: Progress goes by each set's own time.
    func move(to newDate: Date) {
        let by = newDate.timeIntervalSince(date)
        guard by != 0 else { return }
        date = newDate
        for s in sets { s.createdAt += by }
    }

    /// False when every set was a warm-up, so the session adds no strength load.
    var countsTowardLoad: Bool { SetType.sessionCounts(sets.map(\.type)) }

    /// minutes x effort, or nil until both are entered or while there are only warm-ups.
    var load: Double? {
        guard let m = durationMinutes, let e = effort, countsTowardLoad else { return nil }
        return m * Double(e)
    }
}

@Model
final class ExerciseSet {
    @Attribute(.unique) var id: UUID
    var reps: Int
    /// Weighted: kg per set (per arm if the exercise is per-arm). Bodyweight: added kg, 0 for none.
    var weightKg: Double
    var note: String
    var createdAt: Date
    /// A `SetType`. Optional so SwiftData can add it to an existing log by itself: sets from before types have nil, meaning normal.
    var typeRaw: String?
    var exercise: Exercise?
    var session: TrainingSession?

    init(id: UUID = UUID(), reps: Int, weightKg: Double, note: String = "", type: SetType = .normal, createdAt: Date = .now,
         exercise: Exercise?, session: TrainingSession?) {
        self.id = id
        self.reps = reps
        self.weightKg = weightKg
        self.note = note
        self.typeRaw = type.rawValue
        self.createdAt = createdAt
        self.exercise = exercise
        self.session = session
    }

    var type: SetType {
        get { typeRaw.flatMap(SetType.init(rawValue:)) ?? .normal }
        set { typeRaw = newValue.rawValue }
    }

    var weightText: String {
        let w = WeightUnit.current.text(weightKg)
        switch exercise?.kind ?? .weighted {
        case .bodyweight: return weightKg > 0 ? "bodyweight +\(w)" : "bodyweight"
        case .weighted: return w + (exercise?.perArm == true ? " per arm" : "")
        }
    }

    /// Deletes at once and offers Undo, which puts the same set back.
    @MainActor func deleteWithUndo(_ context: ModelContext, _ center: UndoCenter) {
        let (id, reps, kg, note, type, created, ex, session) = (id, reps, weightKg, note, type, createdAt, exercise, session)
        context.delete(self)
        try? context.save()
        center.offer("Deleted \(ex?.name ?? "set"), \(reps) reps") {
            // The exercise or session may have been deleted since; then there's nothing to put it back into.
            guard ex?.modelContext != nil, session?.modelContext != nil else { return }
            context.insert(ExerciseSet(id: id, reps: reps, weightKg: kg, note: note, type: type, createdAt: created, exercise: ex, session: session))
            try? context.save()
        }
    }
}

/// A saved list of exercises in order, such as "Push day", for logging a whole session quickly.
@Model
final class Routine {
    @Attribute(.unique) var id: UUID
    var name: String
    var exerciseIDs: [UUID]
    var createdAt: Date

    init(id: UUID = UUID(), name: String, exerciseIDs: [UUID] = [], createdAt: Date = .now) {
        self.id = id
        self.name = name
        self.exerciseIDs = exerciseIDs
        self.createdAt = createdAt
    }
}

enum Store {
    static let schema = Schema([Exercise.self, TrainingSession.self, ExerciseSet.self, CheckIn.self, Routine.self,
                                SavedFood.self, FoodEntry.self, BurnEntry.self, WeighIn.self])

    /// The one store on disk, shared by the app and its Siri and Shortcuts actions so both see the same log.
    static let shared: ModelContainer = {
        do {
            #if DEBUG && targetEnvironment(simulator)
            if UITestMode.isOn { return try container(inMemory: true) }
            #endif
            return try container()
        } catch {
            // Never silently replace the store: that would lose the log.
            fatalError("Could not open the workout log: \(error)")
        }
    }()

    static func container(inMemory: Bool = false, url: URL? = nil) throws -> ModelContainer {
        let config = url.map { ModelConfiguration(schema: schema, url: $0) }
            ?? ModelConfiguration(schema: schema, isStoredInMemoryOnly: inMemory)
        return try ModelContainer(for: schema, configurations: config)
    }

    /// Adds the three presets once. Archived or renamed presets are not re-added.
    static func seedPresetsIfNeeded(_ context: ModelContext, defaults: UserDefaults = .standard) {
        guard !defaults.bool(forKey: "seededPresets") else { return }
        if (try? context.fetchCount(FetchDescriptor<Exercise>())) == 0 {
            context.insert(Exercise(name: "Push-ups", kind: .bodyweight))
            context.insert(Exercise(name: "Pull-ups", kind: .bodyweight))
            context.insert(Exercise(name: "Bicep curls", kind: .weighted, perArm: true))
            try? context.save()
        }
        defaults.set(true, forKey: "seededPresets")
    }
}

extension StrengthInput {
    init(sessions: [TrainingSession], checkIns: [CheckIn] = [], calendar: Calendar) {
        var byDay: [Date: Double] = [:]
        for s in sessions {
            if let load = s.load { byDay[calendar.startOfDay(for: s.date), default: 0] += load }
        }
        let first = sessions.filter { !$0.sets.isEmpty && $0.countsTowardLoad }.map(\.date).min().map(calendar.startOfDay)
        var feel: [Date: Double] = [:], sleep: [Date: Double] = [:]
        for c in checkIns {
            guard let d = calendar.date(fromKey: c.day) else { continue }
            feel[d] = c.feel
            if let h = c.sleepHours { sleep[d] = h }
        }
        self.init(loadByDay: byDay, firstLogDay: first, feelByDay: feel, typedSleepByDay: sleep)
    }
}
