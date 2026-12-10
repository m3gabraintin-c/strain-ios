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
        var nights: [Date: SleepNight] = [:]
        var vitals: [Date: NightVitals] = [:]
        for i in 0..<count {
            let d = cal.date(byAdding: .day, value: -i, to: today)!
            let asleep = 7.4 + rng.normal() * 0.8, deep = 0.12 + rng.unit() * 0.1, rem = 0.17 + rng.unit() * 0.08
            // Every 10th night has no stages, like a night without the watch.
            nights[d] = SleepNight(wakeDay: d, start: d.addingTimeInterval(7 * 3600 - asleep * 3600 - 1800), end: d.addingTimeInterval(7 * 3600),
                                   hours: i % 10 == 9 ? [.unspecified: asleep]
                                       : [.deep: asleep * deep, .rem: asleep * rem, .core: asleep * (1 - deep - rem), .awake: 0.1 + rng.unit() * 0.6])
            days[d] = DayMetrics(day: d,
                                 hrvMs: 55 + rng.normal() * 8,
                                 restingHR: 56 + rng.normal() * 2,
                                 sleepHours: asleep,
                                 activeEnergyKcal: (i == 0 ? 0.4 : 1) * (550 + rng.normal() * 120),
                                 heartRate: 72 + rng.normal() * 4,
                                 sleepNight: nights[d])
            vitals[d] = NightVitals(breathsPerMinute: 14 + rng.normal() * 0.6, oxygenPercent: min(100, 96.5 + rng.normal() * 0.8),
                                    wristTempC: i % 4 == 3 ? nil : 35.2 + rng.normal() * 0.25)
            if i % 3 == 1 {
                workouts.append(WorkoutSummary(id: UUID(), name: i % 2 == 0 ? "Running" : "Walking",
                                               start: d.addingTimeInterval(18 * 3600),
                                               duration: 1800 + rng.unit() * 1800, energyKcal: 200 + rng.unit() * 200,
                                               averageHeartRate: 125 + rng.normal() * 8, maxHeartRate: 160 + rng.normal() * 8,
                                               distanceKm: 3 + rng.unit() * 4))
            }
        }
        return HealthSnapshot(days: days, workouts: workouts, loadedAt: Date(), isSample: true, sleepNights: nights, nightVitals: vitals)
    }

    /// Readings every 10 s: a warm-up, a steady middle and a push near the end.
    static func heartRates(_ w: WorkoutSummary) -> [(date: Date, bpm: Double)] {
        var rng = SplitMix(seed: UInt64(abs(w.start.timeIntervalSince1970)))
        return stride(from: 0.0, through: w.duration, by: 10).map { t in
            let f = t / max(w.duration, 1)
            let base = f < 0.15 ? 100 + f / 0.15 * 30 : f > 0.85 ? 150 + (f - 0.85) / 0.15 * 20 : 132
            return (w.start.addingTimeInterval(t), base + rng.normal() * 4)
        }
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
