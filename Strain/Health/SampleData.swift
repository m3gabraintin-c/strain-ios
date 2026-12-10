#if DEBUG && targetEnvironment(simulator)
import Foundation
import StrainCore

/// Invented data for the simulator only. Every screen shows a "Sample data" banner while it is on.
/// Not compiled into device or Release builds.
enum SampleData {
    static func snapshot(calendar cal: Calendar, days count: Int) -> HealthSnapshot {
        var rng = SplitMix(seed: 42)
        let today = cal.startOfDay(for: Date())
        var days: [Date: DayMetrics] = [:]
        var workouts: [WorkoutSummary] = []
        for i in 0..<count {
            let d = cal.date(byAdding: .day, value: -i, to: today)!
            days[d] = DayMetrics(day: d,
                                 hrvMs: 55 + rng.normal() * 8,
                                 restingHR: 56 + rng.normal() * 2,
                                 sleepHours: 7.4 + rng.normal() * 0.8,
                                 activeEnergyKcal: (i == 0 ? 0.4 : 1) * (550 + rng.normal() * 120),
                                 heartRate: 72 + rng.normal() * 4)
            if i % 3 == 1 {
                workouts.append(WorkoutSummary(id: UUID(), name: i % 2 == 0 ? "Running" : "Walking",
                                               start: d.addingTimeInterval(18 * 3600),
                                               duration: 1800 + rng.unit() * 1800, energyKcal: 200 + rng.unit() * 200))
            }
        }
        return HealthSnapshot(days: days, workouts: workouts, loadedAt: Date(), isSample: true)
    }
}

private struct SplitMix {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
    mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
    mutating func normal() -> Double { (-2 * log(max(unit(), 1e-12))).squareRoot() * cos(2 * .pi * unit()) }
}
#endif
