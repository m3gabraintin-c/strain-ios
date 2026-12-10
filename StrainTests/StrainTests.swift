import Foundation
import SwiftData
import StrainCore
import Testing
@testable import Strain

// All data here is made up.
@MainActor
struct LogStoreTests {
    private func populate(_ ctx: ModelContext) -> (Exercise, TrainingSession, ExerciseSet) {
        let curls = Exercise(name: "Test curls", kind: .weighted, perArm: true)
        let pushups = Exercise(name: "Test push-ups", kind: .bodyweight)
        let session = TrainingSession(date: Date(timeIntervalSince1970: 1_700_000_000), durationMinutes: 40, effort: 7)
        ctx.insert(curls); ctx.insert(pushups); ctx.insert(session)
        let set = ExerciseSet(reps: 10, weightKg: 12.5, note: "felt \"easy\", next time 14", exercise: curls, session: session)
        ctx.insert(set)
        ctx.insert(ExerciseSet(reps: 20, weightKg: 0, exercise: pushups, session: session))
        try! ctx.save()
        return (curls, session, set)
    }

    @Test func loggedSetSurvivesRestartAndCanBeEditedAndDeleted() throws {
        let url = URL.temporaryDirectory.appending(path: "strain-test-\(UUID()).store")
        var container: ModelContainer? = try Store.container(url: url)
        let (_, _, set) = populate(container!.mainContext)
        let id = set.id
        container = nil  // "restart"

        container = try Store.container(url: url)
        var ctx = container!.mainContext
        let loaded = try #require(try ctx.fetch(FetchDescriptor<ExerciseSet>(predicate: #Predicate { $0.id == id })).first)
        #expect(loaded.reps == 10 && loaded.weightKg == 12.5 && loaded.exercise?.name == "Test curls")
        loaded.reps = 12
        try ctx.save()
        container = nil

        container = try Store.container(url: url)
        ctx = container!.mainContext
        let edited = try #require(try ctx.fetch(FetchDescriptor<ExerciseSet>(predicate: #Predicate { $0.id == id })).first)
        #expect(edited.reps == 12)
        ctx.delete(edited)
        try ctx.save()
        container = nil

        container = try Store.container(url: url)
        #expect(try container!.mainContext.fetchCount(FetchDescriptor<ExerciseSet>(predicate: #Predicate { $0.id == id })) == 0)
        #expect(try container!.mainContext.fetchCount(FetchDescriptor<ExerciseSet>()) == 1)
    }

    @Test func backupRestoresSameDataWithoutDuplicates() throws {
        let source = try Store.container(inMemory: true)
        _ = populate(source.mainContext)
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let original = try Backup.make(from: source.mainContext, sleepTargetHours: 7.75, now: now)
        let data = try original.encoded()

        let target = try Store.container(inMemory: true)
        let decoded = try Backup.decode(data)
        #expect(try decoded.restore(into: target.mainContext) == 5)    // 2 exercises, 1 session, 2 sets
        #expect(try Backup.make(from: target.mainContext, sleepTargetHours: decoded.sleepTargetHours, now: now) == original)

        // Restoring again, into the copy or the original, adds nothing.
        #expect(try decoded.restore(into: target.mainContext) == 0)
        #expect(try decoded.restore(into: source.mainContext) == 0)
        #expect(try target.mainContext.fetchCount(FetchDescriptor<ExerciseSet>()) == 2)
        #expect(try target.mainContext.fetchCount(FetchDescriptor<Exercise>()) == 2)
        #expect(try target.mainContext.fetchCount(FetchDescriptor<TrainingSession>()) == 1)
    }

    /// The exact shape docs/app.js exports: lowercase UUIDs, dates in seconds since 2001, a preset with a foreign id.
    @Test func webBackupJoinsExistingPresetsByName() throws {
        let json = """
        {"format":"strain-backup","version":1,"exportedAt":800000000.5,"sleepTargetHours":8.5,
         "exercises":[{"id":"6f1c1b8e-0000-4000-8000-000000000001","name":"push-ups ","kind":"bodyweight","perArm":false,"isArchived":false,"createdAt":800000000},
                      {"id":"6f1c1b8e-0000-4000-8000-000000000002","name":"Rows","kind":"weighted","perArm":false,"isArchived":false,"createdAt":800000000}],
         "sessions":[{"id":"6f1c1b8e-0000-4000-8000-000000000003","date":800000100,"durationMinutes":30,"effort":6,
                      "sets":[{"id":"6f1c1b8e-0000-4000-8000-000000000004","exerciseID":"6f1c1b8e-0000-4000-8000-000000000001","reps":20,"weightKg":0,"note":"","createdAt":800000100},
                              {"id":"6f1c1b8e-0000-4000-8000-000000000005","exerciseID":"6f1c1b8e-0000-4000-8000-000000000002","reps":8,"weightKg":40,"note":"web","createdAt":800000200}]}]}
        """
        let c = try Store.container(inMemory: true)
        let ctx = c.mainContext
        let defaults = UserDefaults(suiteName: UUID().uuidString)!
        Store.seedPresetsIfNeeded(ctx, defaults: defaults)    // Push-ups, Pull-ups, Bicep curls with their own ids
        let backup = try Backup.decode(Data(json.utf8))
        #expect(try backup.restore(into: ctx) == 4)            // Rows, 1 session, 2 sets; Push-ups is joined
        #expect(try backup.restore(into: ctx) == 0)
        let exercises = try ctx.fetch(FetchDescriptor<Exercise>())
        #expect(exercises.count == 4)
        #expect(exercises.first { $0.name == "Push-ups" }?.sets.map(\.reps) == [20])
        let session = try #require(try ctx.fetch(FetchDescriptor<TrainingSession>()).first)
        #expect(session.load == 180)
        #expect(session.date == Date(timeIntervalSinceReferenceDate: 800000100))
    }

    @Test func restoreRejectsBrokenFiles() throws {
        #expect(throws: (any Error).self) { try Backup.decode(Data("{\"hello\":1}".utf8)) }
        let empty = try Store.container(inMemory: true)  // keep alive while its context is used
        var bad = try Backup.make(from: empty.mainContext, sleepTargetHours: 8.5)
        bad.sessions = [.init(id: UUID(), date: .now, durationMinutes: nil, effort: nil,
                              sets: [.init(id: UUID(), exerciseID: UUID(), reps: 5, weightKg: 0, note: "", createdAt: .now)])]
        #expect(throws: Backup.RestoreError.self) { try Backup.decode(bad.encoded()) }
    }

    @Test func csvHasOneEscapedRowPerSet() throws {
        let c = try Store.container(inMemory: true)
        _ = populate(c.mainContext)
        let lines = try Backup.csv(from: c.mainContext).split(separator: "\n")
        #expect(lines.count == 3)
        #expect(lines.contains { $0.contains("\"felt \"\"easy\"\", next time 14\"") })
    }

    @Test func strengthLoadIsMinutesTimesEffortAndSkipsIncompleteSessions() throws {
        let c = try Store.container(inMemory: true)
        let (_, session, _) = populate(c.mainContext)
        let incomplete = TrainingSession(date: session.date, durationMinutes: 30, effort: nil)
        c.mainContext.insert(incomplete)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let input = StrengthInput(sessions: [session, incomplete], calendar: cal)
        #expect(input.loadByDay[cal.startOfDay(for: session.date)] == 280)
        #expect(input.firstLogDay == cal.startOfDay(for: session.date))
    }

    /// Phones that already have a log open it after the update, which adds the CheckIn model.
    @Test func storeFromBeforeCheckInsStillOpens() throws {
        let url = URL.temporaryDirectory.appending(path: "strain-old-\(UUID()).store")
        let old = Schema([Exercise.self, TrainingSession.self, ExerciseSet.self])
        var container: ModelContainer? = try ModelContainer(for: old, configurations: ModelConfiguration(schema: old, url: url))
        _ = populate(container!.mainContext)
        container = nil

        container = try Store.container(url: url)
        let ctx = container!.mainContext
        #expect(try ctx.fetchCount(FetchDescriptor<ExerciseSet>()) == 2)
        ctx.insert(CheckIn(day: "2026-03-01", sleepQuality: 4, energy: 4, soreness: 2))
        try ctx.save()
        #expect(try ctx.fetchCount(FetchDescriptor<CheckIn>()) == 1)
    }

    /// Phones with a log from before routines open it after the update.
    @Test func storeFromBeforeRoutinesStillOpens() throws {
        let url = URL.temporaryDirectory.appending(path: "strain-old-\(UUID()).store")
        let old = Schema([Exercise.self, TrainingSession.self, ExerciseSet.self, CheckIn.self])
        var container: ModelContainer? = try ModelContainer(for: old, configurations: ModelConfiguration(schema: old, url: url))
        _ = populate(container!.mainContext)
        container = nil
        container = try Store.container(url: url)
        let ctx = container!.mainContext
        #expect(try ctx.fetchCount(FetchDescriptor<ExerciseSet>()) == 2)
        ctx.insert(Routine(name: "Test day"))
        try ctx.save()
        #expect(try ctx.fetchCount(FetchDescriptor<Routine>()) == 1)
    }

    /// A routine follows its exercises when a backup's exercise joins one here by name.
    @Test func routinesRoundTripAndFollowMergedExercises() throws {
        let source = try Store.container(inMemory: true)
        let (curls, _, _) = populate(source.mainContext)
        source.mainContext.insert(Routine(name: "Arms", exerciseIDs: [curls.id]))
        try source.mainContext.save()
        let data = try Backup.make(from: source.mainContext, sleepTargetHours: 8).encoded()

        let target = try Store.container(inMemory: true)
        let local = Exercise(name: "Test curls", kind: .weighted)   // same name and type, different id
        target.mainContext.insert(local)
        try target.mainContext.save()
        _ = try Backup.decode(data).restore(into: target.mainContext)
        let r = try #require(try target.mainContext.fetch(FetchDescriptor<Routine>()).first)
        #expect(r.name == "Arms" && r.exerciseIDs == [local.id])
        _ = try Backup.decode(data).restore(into: target.mainContext)
        #expect(try target.mainContext.fetchCount(FetchDescriptor<Routine>()) == 1)
    }

    @Test func checkInsRoundTripThroughBackup() throws {
        let source = try Store.container(inMemory: true)
        source.mainContext.insert(CheckIn(day: "2026-03-01", sleepQuality: 5, energy: 4, soreness: 1, sleepHours: 7.5))
        try source.mainContext.save()
        let data = try Backup.make(from: source.mainContext, sleepTargetHours: 8).encoded()
        let target = try Store.container(inMemory: true)
        #expect(try Backup.decode(data).restore(into: target.mainContext) == 1)
        #expect(try Backup.decode(data).restore(into: target.mainContext) == 0)
        let c = try #require(try target.mainContext.fetch(FetchDescriptor<CheckIn>()).first)
        #expect(c.sleepHours == 7.5 && c.feel > 90)

        var bad = try Backup.decode(data)
        bad.checkIns = [.init(day: "2026-03-01", sleepQuality: 9, energy: 1, soreness: 1, sleepHours: nil)]
        #expect(throws: Backup.RestoreError.self) { try Backup.decode(bad.encoded()) }
    }

    @Test func checkInsFeedTheEngineAndTypedSleepOnlyFillsGaps() throws {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let day = try #require(cal.date(fromKey: "2026-03-01"))
        let input = StrengthInput(sessions: [], checkIns: [CheckIn(day: "2026-03-01", sleepQuality: 5, energy: 5, soreness: 1, sleepHours: 6)],
                                  calendar: cal)
        #expect(input.applied(to: [:])[day]?.sleepHours == 6)
        #expect(input.applied(to: [day: DayMetrics(day: day, sleepHours: 8)])[day]?.sleepHours == 8)
        #expect(input.applied(to: [:])[day]?.feel == 100)
    }

    @Test func weightUnitsConvertBothWays() {
        #expect(WeightUnit.lb.text(20) == "44.1 lb")
        #expect(abs(WeightUnit.lb.kg(WeightUnit.lb.value(12.5)) - 12.5) < 1e-9)
        #expect(WeightUnit.kg.text(12.5) == "12.5 kg")
    }
}
