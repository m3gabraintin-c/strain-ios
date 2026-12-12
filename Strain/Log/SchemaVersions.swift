import Foundation
import SwiftData

// Every store shape that has been on a phone, oldest first. Older versions hold frozen copies of their
// models (stored properties only) so later edits to the live classes can't change them. The newest version
// lists the live classes. See "Changing the data model" in the README before touching any @Model.

/// The v1.0 tag: the exercise log.
enum SchemaV1: VersionedSchema {
    static let versionIdentifier = Schema.Version(1, 0, 0)
    static var models: [any PersistentModel.Type] { [Exercise.self, TrainingSession.self, ExerciseSet.self] }

    @Model final class Exercise {
        @Attribute(.unique) var id: UUID
        var name: String
        var kindRaw: String
        var perArm: Bool
        var isArchived: Bool
        var createdAt: Date
        @Relationship(deleteRule: .cascade, inverse: \ExerciseSet.exercise) var sets: [ExerciseSet] = []

        init(id: UUID = UUID(), name: String, kindRaw: String, perArm: Bool = false, isArchived: Bool = false, createdAt: Date = .now) {
            (self.id, self.name, self.kindRaw, self.perArm, self.isArchived, self.createdAt) = (id, name, kindRaw, perArm, isArchived, createdAt)
        }
    }

    @Model final class TrainingSession {
        @Attribute(.unique) var id: UUID
        var date: Date
        var durationMinutes: Double?
        var effort: Int?
        @Relationship(deleteRule: .cascade, inverse: \ExerciseSet.session) var sets: [ExerciseSet] = []

        init(id: UUID = UUID(), date: Date, durationMinutes: Double? = nil, effort: Int? = nil) {
            (self.id, self.date, self.durationMinutes, self.effort) = (id, date, durationMinutes, effort)
        }
    }

    @Model final class ExerciseSet {
        @Attribute(.unique) var id: UUID
        var reps: Int
        var weightKg: Double
        var note: String
        var createdAt: Date
        var exercise: Exercise?
        var session: TrainingSession?

        init(id: UUID = UUID(), reps: Int, weightKg: Double, note: String = "", createdAt: Date = .now,
             exercise: Exercise?, session: TrainingSession?) {
            (self.id, self.reps, self.weightKg, self.note, self.createdAt) = (id, reps, weightKg, note, createdAt)
            (self.exercise, self.session) = (exercise, session)
        }
    }
}

/// Between v1.0 and v1.1 (main branch builds): adds check-ins.
enum SchemaV2: VersionedSchema {
    static let versionIdentifier = Schema.Version(2, 0, 0)
    static var models: [any PersistentModel.Type] { SchemaV1.models + [CheckIn.self] }

    @Model final class CheckIn {
        @Attribute(.unique) var day: String
        var sleepQuality: Int
        var energy: Int
        var soreness: Int
        var sleepHours: Double?
        var updatedAt: Date

        init(day: String, sleepQuality: Int, energy: Int, soreness: Int, sleepHours: Double? = nil, updatedAt: Date = .now) {
            (self.day, self.sleepQuality, self.energy, self.soreness, self.sleepHours, self.updatedAt) =
                (day, sleepQuality, energy, soreness, sleepHours, updatedAt)
        }
    }
}

/// Between v1.0 and v1.1 (main branch builds): adds routines.
enum SchemaV3: VersionedSchema {
    static let versionIdentifier = Schema.Version(3, 0, 0)
    static var models: [any PersistentModel.Type] { SchemaV2.models + [Routine.self] }

    @Model final class Routine {
        @Attribute(.unique) var id: UUID
        var name: String
        var exerciseIDs: [UUID]
        var createdAt: Date

        init(id: UUID = UUID(), name: String, exerciseIDs: [UUID] = [], createdAt: Date = .now) {
            (self.id, self.name, self.exerciseIDs, self.createdAt) = (id, name, exerciseIDs, createdAt)
        }
    }
}

/// The v1.1 tag and current: adds the Food tab. Lists the live classes.
enum SchemaV4: VersionedSchema {
    static let versionIdentifier = Schema.Version(4, 0, 0)
    static var models: [any PersistentModel.Type] {
        [Exercise.self, TrainingSession.self, ExerciseSet.self, CheckIn.self, Routine.self,
         SavedFood.self, FoodEntry.self, BurnEntry.self, WeighIn.self]
    }
}

enum StrainMigrationPlan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SchemaV1.self, SchemaV2.self, SchemaV3.self, SchemaV4.self] }
    // Each step only adds models, so lightweight migration keeps every row.
    static var stages: [MigrationStage] {
        [.lightweight(fromVersion: SchemaV1.self, toVersion: SchemaV2.self),
         .lightweight(fromVersion: SchemaV2.self, toVersion: SchemaV3.self),
         .lightweight(fromVersion: SchemaV3.self, toVersion: SchemaV4.self)]
    }
}
