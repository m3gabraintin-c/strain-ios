import Testing
@testable import StrainCore

// web-tests/engine.test.js checks the same numbers against engine.js.

@Test func profileChecksRanges() {
    #expect(FoodMath.check(weightKg: 70, heightCm: 175) == nil)
    #expect(FoodMath.check(weightKg: nil, heightCm: 175) == .weight)
    #expect(FoodMath.check(weightKg: 0, heightCm: 175) == .weight)
    #expect(FoodMath.check(weightKg: 500, heightCm: 175) == .weight)
    #expect(FoodMath.check(weightKg: 70, heightCm: 5.9) == .height)
    #expect(FoodMath.check(weightKg: 70, heightCm: .nan) == .height)
    #expect(abs(FoodMath.bmi(weightKg: 70, heightCm: 175) - 22.857) < 0.001)
}

@Test func budgetAndPortions() {
    #expect(abs(FoodMath.scaled(95.4, amount: 127.4) - 121.54) < 0.01)
    #expect(FoodMath.remaining(targetKcal: 2000, eatenKcal: 121, exerciseKcal: 300, exerciseInBudget: false) == 1879)
    #expect(FoodMath.remaining(targetKcal: 2000, eatenKcal: 121, exerciseKcal: 300, exerciseInBudget: true) == 2179)
}

@Test func daySummaryForToday() {
    let entries: [(kcal: Double, proteinG: Double?)] = [(500, 30), (300, nil), (200, 12.5)]
    let s = FoodMath.daySummary(entries: entries, exerciseKcal: 300, targetKcal: 2000, targetProteinG: 120, exerciseInBudget: true)
    #expect(s.proteinG == 42.5)          // entries without protein count as 0
    #expect(s.proteinTargetG == 120)
    #expect(abs(s.proteinShare! - 42.5 / 120) < 1e-9)
    #expect(s.kcalLeft == 1300)
    let unset = FoodMath.daySummary(entries: [], exerciseKcal: 0, targetKcal: 2000, targetProteinG: 0, exerciseInBudget: false)
    #expect(unset.proteinTargetG == nil && unset.proteinShare == nil && unset.kcalLeft == 2000)
    #expect(FoodMath.daySummary(entries: [], exerciseKcal: 0, targetKcal: 2000, targetProteinG: nil, exerciseInBudget: false).proteinTargetG == nil)
    let over = FoodMath.daySummary(entries: [(2500, 150)], exerciseKcal: 300, targetKcal: 2000, targetProteinG: 120, exerciseInBudget: false)
    #expect(over.proteinShare == 1 && over.kcalLeft == -500)
}

@Test func weightTrendSmoothsAndGivesWeeklyChange() {
    let trend = FoodMath.weightTrend([80, 79, 81])
    #expect(trend[0] == 80)
    #expect(abs(trend[1] - 79.9) < 1e-9)
    #expect(abs(trend[2] - 80.01) < 1e-9)
    #expect(FoodMath.trendPerWeek([("2026-03-01", 80), ("2026-03-05", 79)]) == nil)   // under a week apart
    let perWeek = FoodMath.trendPerWeek([("2026-03-01", 80), ("2026-03-15", 78), ("2026-01-01", 90)])
    #expect(abs(perWeek! - -0.55) < 1e-9)   // 90 is outside the 28 days but still seeds the trend: 89 → 87.9 over 14 days
}

@Test func quickFoodsRanksFavouritesRecentAndFrequent() {
    // Newest first: a to l once each, then older repeats of l (3 in all), k (2) and a (2).
    let logged = "abcdefghijkl".map(String.init) + ["l", "l", "k", "a"]
    let none = FoodMath.quickFoods(logged: logged, favourites: [])
    #expect(none.favourites.isEmpty)
    #expect(none.recent == "abcdefghij".map(String.init))   // 10, each once
    #expect(none.frequent == ["l", "k"])                    // a repeats too, but is already in recent
    // Stars: last logged first, never logged (z, y) after in the order starred, a double star once.
    let starred = FoodMath.quickFoods(logged: logged, favourites: ["z", "l", "b", "y", "z"])
    #expect(starred.favourites == ["b", "l", "z", "y"])
    #expect(starred.recent == "acdefghijk".map(String.init))
    #expect(starred.frequent.isEmpty)
    // Equal counts keep the newest first, and both limits hold.
    let ties = FoodMath.quickFoods(logged: ["a", "b", "c", "d", "d", "c", "b"], favourites: [], recentLimit: 1, frequentLimit: 2)
    #expect(ties == FoodMath.QuickFoods(favourites: [], recent: ["a"], frequent: ["b", "c"]))
    #expect(FoodMath.quickFoods(logged: [], favourites: []) == FoodMath.QuickFoods(favourites: [], recent: [], frequent: []))
}

@Test func copyingAMealStartsFromTheLatestOtherDay() {
    #expect(FoodMath.copySource(["2026-02-27", "2026-03-01", "2026-03-04"], for: "2026-03-03", today: "2026-03-05") == "2026-03-01")   // the latest day before, not a nearer later one
    #expect(FoodMath.copySource(["2026-02-27", "2026-03-03"], for: "2026-03-03", today: "2026-03-05") == "2026-02-27")   // never the day itself
    #expect(FoodMath.copySource(["2026-03-02", "2026-03-04", "2026-03-06"], for: "2026-03-01", today: "2026-03-05") == "2026-03-04")   // nothing before: the latest later day, but none after today
    #expect(FoodMath.copySource(["2026-03-03", "2026-03-09"], for: "2026-03-03", today: "2026-03-05") == nil)   // only the day itself and a day after today
    #expect(FoodMath.copySource([], for: "2026-03-03", today: "2026-03-05") == nil)   // nothing logged
}

@Test func streakCountsBackFromTodayOrYesterday() {
    let days: Set = ["2026-02-27", "2026-02-28", "2026-03-01"]
    #expect(FoodMath.loggingStreak(days, today: "2026-03-01") == 3)
    #expect(FoodMath.loggingStreak(days, today: "2026-03-02") == 3)
    #expect(FoodMath.loggingStreak(days, today: "2026-03-03") == 0)
    #expect(FoodMath.dayKey(FoodMath.dayNumber("2024-02-29")! + 1) == "2024-03-01")
}
