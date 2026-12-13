import Foundation
import SwiftData
import StrainCore
import Testing
@testable import Strain

// Siri and Shortcuts actions. All data here is made up.
@MainActor
struct IntentTests {
    private let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()
    private let morning = Date(timeIntervalSince1970: 1_800_000_000)   // 2027-01-15 08:00 UTC

    // A context doesn't keep its container alive, so each test (a fresh struct) holds it here.
    private let container: ModelContainer

    init() throws { container = try Store.container(inMemory: true) }

    private func store() throws -> (ModelContext, Exercise, Exercise) {
        let ctx = container.mainContext
        let curls = Exercise(name: "Bicep curls", kind: .weighted, perArm: true)
        let pushups = Exercise(name: "Push-ups", kind: .bodyweight)
        ctx.insert(curls); ctx.insert(pushups)
        try ctx.save()
        return (ctx, curls, pushups)
    }

    @Test func rulesMatchTheLogScreen() throws {
        let (_, curls, _) = try store()
        #expect(SetRules.check(reps: 0, weightKg: 0, exercise: curls) == nil)
        #expect(SetRules.check(reps: 1000, weightKg: 1000, exercise: curls) == nil)
        #expect(SetRules.check(reps: -1, weightKg: 10, exercise: curls) == .reps(-1))
        #expect(SetRules.check(reps: 1001, weightKg: 10, exercise: curls) == .reps(1001))
        #expect(SetRules.check(reps: 10, weightKg: -0.5, exercise: curls) == .weight)
        #expect(SetRules.check(reps: 10, weightKg: 1000.5, exercise: curls) == .weight)
        #expect(SetRules.check(reps: 10, weightKg: .nan, exercise: curls) == .weight)
        curls.isArchived = true
        #expect(SetRules.check(reps: 10, weightKg: 10, exercise: curls) == .archived("Bicep curls"))
    }

    @Test func loggingJoinsTodaysSessionAndRejectsBadSets() throws {
        let (ctx, curls, pushups) = try store()
        let first = try SetLogger.log(curls, reps: 10, weightKg: 12.5, in: ctx, calendar: calendar, now: morning)
        let second = try SetLogger.log(pushups, reps: 20, weightKg: 0, in: ctx, calendar: calendar,
                                       now: morning.addingTimeInterval(3600))
        #expect(first.session.id == second.session.id)
        #expect(first.personalBest == nil)   // the very first set isn't a personal best

        #expect(throws: SetRules.Problem.reps(5000)) {
            try SetLogger.log(curls, reps: 5000, weightKg: 10, in: ctx, calendar: self.calendar, now: self.morning)
        }
        #expect(try ctx.fetchCount(FetchDescriptor<ExerciseSet>()) == 2)

        let tomorrow = try SetLogger.log(curls, reps: 10, weightKg: 12.5, in: ctx, calendar: calendar,
                                         now: morning.addingTimeInterval(86_400))
        #expect(tomorrow.session.id != first.session.id)
        #expect(try ctx.fetchCount(FetchDescriptor<TrainingSession>()) == 2)
    }

    @Test func personalBestIsReported() throws {
        let (ctx, curls, _) = try store()
        _ = try SetLogger.log(curls, reps: 10, weightKg: 12.5, in: ctx, calendar: calendar, now: morning)
        let heavier = try SetLogger.log(curls, reps: 10, weightKg: 15, in: ctx, calendar: calendar,
                                        now: morning.addingTimeInterval(60))
        #expect(heavier.personalBest != nil)
        #expect(LogSetIntent.confirmation(heavier).hasSuffix("New personal best!"))
        let lighter = try SetLogger.log(curls, reps: 10, weightKg: 5, in: ctx, calendar: calendar,
                                        now: morning.addingTimeInterval(120))
        #expect(lighter.personalBest == nil)
    }

    @Test func startSessionReusesToday() throws {
        let (ctx, curls, _) = try store()
        let a = try SetLogger.startSession(ctx, calendar: calendar, now: morning)
        #expect(a.created)
        _ = try SetLogger.log(curls, reps: 8, weightKg: 10, in: ctx, calendar: calendar, now: morning.addingTimeInterval(60))
        let b = try SetLogger.startSession(ctx, calendar: calendar, now: morning.addingTimeInterval(120))
        #expect(!b.created && b.session.id == a.session.id && b.session.sets.count == 1)
    }

    @Test func weightUsesTheChosenUnitOrTheLastSet() throws {
        let (ctx, curls, pushups) = try store()
        #expect(LogSetIntent.weightKg(nil, for: curls, unit: .kg) == 0)
        _ = try SetLogger.log(curls, reps: 10, weightKg: 12.5, in: ctx, calendar: calendar, now: morning)
        #expect(LogSetIntent.weightKg(nil, for: curls, unit: .kg) == 12.5)
        #expect(LogSetIntent.weightKg(20, for: curls, unit: .kg) == 20)
        #expect(abs(LogSetIntent.weightKg(22.046226218, for: pushups, unit: .lb) - 10) < 0.0001)
    }

    @Test func exerciseNamesMatchLooselyButExactWins() throws {
        let (_, curls, pushups) = try store()
        let hammer = Exercise(name: "Hammer curls", kind: .weighted)
        let all = [curls, pushups, hammer]
        #expect(ExerciseQuery.match("bicep curl", in: all).map(\.name) == ["Bicep curls"])
        #expect(ExerciseQuery.match("curls", in: all).map(\.name) == ["Bicep curls", "Hammer curls"])
        #expect(ExerciseQuery.match("push ups", in: all).map(\.name) == ["Push-ups"])
        #expect(ExerciseQuery.match("PUSH-UPS", in: all).map(\.name) == ["Push-ups"])
        #expect(ExerciseQuery.match("squats", in: all).isEmpty)
    }

    @Test func todaysCallReadsLikeTheTodayScreen() {
        let sick = TodayCall.assess(applied: .empty, strength: .none, sleepTarget: 8.5, sick: true, calendar: calendar, now: morning)
        #expect(TodayCall.summary(sick) == "Rest today. You marked yourself sick, sore or injured.")

        let nothing = TodayCall.assess(applied: .empty, strength: .none, sleepTarget: 8.5, sick: false, calendar: calendar, now: morning)
        let text = TodayCall.summary(nothing)
        #expect(text.hasPrefix("Still building your baseline") || text.hasPrefix("Not enough data today"))
    }
}
