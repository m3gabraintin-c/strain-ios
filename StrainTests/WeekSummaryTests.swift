import Foundation
import SwiftData
import StrainCore
import Testing
@testable import Strain

// All data here is made up.
@MainActor
struct WeekSummaryAppTests {
    private var cal: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Australia/Melbourne")!
        return c
    }

    @Test func summarisesTheLogAndCheckInsLikeToday() throws {
        let cal = cal
        let sunday = cal.date(from: DateComponents(year: 2026, month: 3, day: 1))!
        // Keep the container alive: a context whose container was released crashes on use.
        let container = try Store.container(inMemory: true)
        let ctx = container.mainContext
        let ex = Exercise(name: "Test squat", kind: .weighted)
        ctx.insert(ex)
        var sessions: [TrainingSession] = []
        for (offset, sets) in [(-8, 5), (-5, 3), (-2, 4), (-1, 0)] {
            let s = TrainingSession(date: cal.date(byAdding: .hour, value: offset * 24 + 9, to: sunday)!)
            ctx.insert(s)
            for _ in 0..<sets { ctx.insert(ExerciseSet(reps: 5, weightKg: 60, exercise: ex, session: s)) }
            sessions.append(s)
        }
        // Great check-ins with typed sleep every day this week: sleep + feel give a call without a watch.
        var checkIns: [CheckIn] = []
        for offset in -6...0 {
            let key = cal.dayKey(cal.date(byAdding: .day, value: offset, to: sunday)!)
            let c = CheckIn(day: key, sleepQuality: 5, energy: 5, soreness: 1, sleepHours: 8)
            ctx.insert(c)
            checkIns.append(c)
        }
        try ctx.save()

        let s = WeeklySummaryMath.summarize(lastDay: sunday, now: cal.date(byAdding: .hour, value: 18, to: sunday)!,
                                            sessions: sessions, checkIns: checkIns, health: nil,
                                            sickDayKey: cal.dayKey(sunday), sleepTarget: 8, calendar: cal)
        #expect(s.sessions == 2)
        #expect(s.sets == 7)
        #expect(s.averageSleepHours == 8)
        #expect(s.days(.doMore) == 6)
        #expect(s.days(.rest) == 1)   // marked sick today
        withExtendedLifetime(container) {}
        #expect(s.line == "2 sessions, 7 sets, 8.0 h average sleep. Do more 6 days, rest 1.")
    }
}
