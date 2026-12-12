import Foundation
import SwiftData
import Testing
@testable import Strain

// Stores written by older app versions must open in this one with every row kept. All data here is made up.
@MainActor
struct MigrationTests {
    private let t0 = Date(timeIntervalSince1970: 1_700_000_000)

    private func tempStore() -> URL { URL.temporaryDirectory.appending(path: "strain-migration-\(UUID()).store") }

    /// What the v1.0 app did: a plain container over the frozen v1.0 models, no migration plan.
    private func makeOldStore(_ version: any VersionedSchema.Type, at url: URL, fill: (ModelContext) throws -> Void) throws {
        let schema = Schema(versionedSchema: version)
        let container = try ModelContainer(for: schema, configurations: ModelConfiguration(schema: schema, url: url))
        try fill(container.mainContext)
        try container.mainContext.save()
    }

    private func fillV1(_ ctx: ModelContext) {
        let curls = SchemaV1.Exercise(name: "Test curls", kindRaw: "weighted", perArm: true, createdAt: t0)
        let pushups = SchemaV1.Exercise(name: "Test push-ups", kindRaw: "bodyweight", isArchived: true, createdAt: t0)
        let s1 = SchemaV1.TrainingSession(date: t0, durationMinutes: 40, effort: 7)
        let s2 = SchemaV1.TrainingSession(date: t0.addingTimeInterval(86_400))   // duration and effort not entered
        [curls, pushups].forEach { ctx.insert($0) }
        [s1, s2].forEach { ctx.insert($0) }
        ctx.insert(SchemaV1.ExerciseSet(reps: 10, weightKg: 12.5, note: "felt \"easy\"", createdAt: t0, exercise: curls, session: s1))
        ctx.insert(SchemaV1.ExerciseSet(reps: 8, weightKg: 14, createdAt: t0.addingTimeInterval(60), exercise: curls, session: s1))
        ctx.insert(SchemaV1.ExerciseSet(reps: 20, weightKg: 0, createdAt: t0.addingTimeInterval(86_400), exercise: pushups, session: s2))
    }

    /// Everything fillV1 wrote, read back through the current models.
    private func expectV1Data(_ ctx: ModelContext) throws {
        let exercises = try ctx.fetch(FetchDescriptor<Exercise>(sortBy: [SortDescriptor(\.name)]))
        #expect(exercises.map(\.name) == ["Test curls", "Test push-ups"])
        #expect(exercises.map(\.kind) == [.weighted, .bodyweight])
        #expect(exercises.map(\.perArm) == [true, false] && exercises.map(\.isArchived) == [false, true])
        #expect(exercises.allSatisfy { $0.createdAt == t0 })

        let sessions = try ctx.fetch(FetchDescriptor<TrainingSession>(sortBy: [SortDescriptor(\.date)]))
        #expect(sessions.count == 2)
        #expect(sessions[0].durationMinutes == 40 && sessions[0].effort == 7 && sessions[0].load == 280)
        #expect(sessions[1].durationMinutes == nil && sessions[1].effort == nil)
        #expect(sessions.map(\.sets.count) == [2, 1])

        let sets = try ctx.fetch(FetchDescriptor<ExerciseSet>(sortBy: [SortDescriptor(\.createdAt)]))
        #expect(sets.map(\.reps) == [10, 8, 20] && sets.map(\.weightKg) == [12.5, 14, 0])
        #expect(sets[0].note == "felt \"easy\"" && sets[1].note == "")
        #expect(sets.map { $0.exercise?.name } == ["Test curls", "Test curls", "Test push-ups"])
        #expect(sets[2].session?.id == sessions[1].id)
        #expect(exercises[0].lastSet?.id == sets[1].id)
    }

    private func fillNewModels(_ ctx: ModelContext) {
        ctx.insert(CheckIn(day: "2026-03-01", sleepQuality: 4, energy: 2, soreness: 3, sleepHours: 6.5, updatedAt: t0))
        ctx.insert(Routine(name: "Arms", exerciseIDs: [UUID(), UUID()], createdAt: t0))
        ctx.insert(SavedFood(name: "Test bar", unit: "g", per100: Per100(kcal: 400, proteinG: 20, carbsG: nil, fatG: 15),
                             servingAmount: 45, servingName: "bar", barcode: "0000000000000"))
        let e = FoodEntry(day: "2026-03-01", meal: .lunch, name: "Test bar", kcal: 180, createdAt: t0)
        e.per100 = Per100(kcal: 400, proteinG: 20, carbsG: nil, fatG: 15)
        (e.unit, e.qty, e.portion, e.portionAmount, e.source, e.proteinG, e.fatG) = ("g", 1, "1 bar", 45, "food:test", 9, 6.75)
        ctx.insert(e)
        ctx.insert(FoodEntry(day: "2026-03-01", meal: .snacks, name: "Quick add", kcal: 120))
        ctx.insert(BurnEntry(day: "2026-03-01", name: "Walk", kcal: 150, minutes: 30))
        ctx.insert(WeighIn(day: "2026-03-01", kg: 72.4))
    }

    private func expectNewModelData(_ ctx: ModelContext) throws {
        let c = try #require(try ctx.fetch(FetchDescriptor<CheckIn>()).first)
        #expect((c.day, c.sleepQuality, c.energy, c.soreness, c.sleepHours, c.updatedAt) == ("2026-03-01", 4, 2, 3, 6.5, t0))
        let r = try #require(try ctx.fetch(FetchDescriptor<Routine>()).first)
        #expect(r.name == "Arms" && r.exerciseIDs.count == 2)
        let f = try #require(try ctx.fetch(FetchDescriptor<SavedFood>()).first)
        #expect(f.per100 == Per100(kcal: 400, proteinG: 20, carbsG: nil, fatG: 15) && f.servingAmount == 45 && f.barcode == "0000000000000")
        let entries = try ctx.fetch(FetchDescriptor<FoodEntry>(sortBy: [SortDescriptor(\.kcal, order: .reverse)]))
        #expect(entries.map(\.meal) == [.lunch, .snacks])
        #expect(entries[0].portionText == "1 bar (45 g)" && entries[0].source == "food:test" && entries[0].fatG == 6.75)
        #expect(entries[1].per100 == nil && entries[1].portionText == nil)
        let b = try #require(try ctx.fetch(FetchDescriptor<BurnEntry>()).first)
        #expect(b.kcal == 150 && b.minutes == 30)
        #expect(try ctx.fetch(FetchDescriptor<WeighIn>()).map(\.kg) == [72.4])
    }

    @Test func v1_0StoreOpensWithEveryRow() throws {
        let url = tempStore()
        try makeOldStore(SchemaV1.self, at: url, fill: fillV1)

        var container: ModelContainer? = try Store.container(url: url)
        try expectV1Data(container!.mainContext)
        // The migrated store takes the newer models and keeps them.
        fillNewModels(container!.mainContext)
        try container!.mainContext.save()
        container = nil

        container = try Store.container(url: url)
        try expectV1Data(container!.mainContext)
        try expectNewModelData(container!.mainContext)
    }

    /// Main-branch builds between v1.0 and v1.1 wrote these shapes.
    @Test(arguments: [2, 3]) func inBetweenStoreOpensWithEveryRow(version: Int) throws {
        let url = tempStore()
        try makeOldStore(version == 2 ? SchemaV2.self : SchemaV3.self, at: url) { ctx in
            fillV1(ctx)
            ctx.insert(SchemaV2.CheckIn(day: "2026-03-01", sleepQuality: 4, energy: 2, soreness: 3, sleepHours: 6.5, updatedAt: t0))
            if version == 3 { ctx.insert(SchemaV3.Routine(name: "Arms", exerciseIDs: [UUID(), UUID()], createdAt: t0)) }
        }
        let container = try Store.container(url: url)  // keep alive while its context is used
        let ctx = container.mainContext
        try expectV1Data(ctx)
        #expect(try ctx.fetch(FetchDescriptor<CheckIn>()).map(\.sleepHours) == [6.5])
        #expect(try ctx.fetchCount(FetchDescriptor<Routine>()) == (version == 3 ? 1 : 0))
    }

    @Test func currentStoreReopensWithEveryRow() throws {
        let url = tempStore()
        var container: ModelContainer? = try Store.container(url: url)
        let ctx = container!.mainContext
        let curls = Exercise(name: "Test curls", kind: .weighted, perArm: true, createdAt: t0)
        let pushups = Exercise(name: "Test push-ups", kind: .bodyweight, isArchived: true, createdAt: t0)
        let s1 = TrainingSession(date: t0, durationMinutes: 40, effort: 7), s2 = TrainingSession(date: t0.addingTimeInterval(86_400))
        [curls, pushups].forEach { ctx.insert($0) }
        [s1, s2].forEach { ctx.insert($0) }
        ctx.insert(ExerciseSet(reps: 10, weightKg: 12.5, note: "felt \"easy\"", createdAt: t0, exercise: curls, session: s1))
        ctx.insert(ExerciseSet(reps: 8, weightKg: 14, createdAt: t0.addingTimeInterval(60), exercise: curls, session: s1))
        ctx.insert(ExerciseSet(reps: 20, weightKg: 0, createdAt: t0.addingTimeInterval(86_400), exercise: pushups, session: s2))
        fillNewModels(ctx)
        try ctx.save()
        container = nil

        container = try Store.container(url: url)
        try expectV1Data(container!.mainContext)
        try expectNewModelData(container!.mainContext)
    }

    /// The app's store is the newest version in the plan, so a model change can't skip a migration stage.
    @Test func appUsesTheNewestPlannedSchema() {
        let newest = StrainMigrationPlan.schemas.last!
        #expect(ObjectIdentifier(newest) == ObjectIdentifier(SchemaV4.self))
        #expect(Store.schema.entities.map(\.name).sorted() == Schema(versionedSchema: newest).entities.map(\.name).sorted())
        #expect(StrainMigrationPlan.stages.count == StrainMigrationPlan.schemas.count - 1)
    }
}
