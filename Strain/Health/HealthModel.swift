import Foundation
import HealthKit
import Observation
import StrainCore

struct WorkoutSummary: Identifiable, Hashable {
    let id: UUID
    let name: String
    let start: Date
    let duration: TimeInterval
    let energyKcal: Double?
    var averageHeartRate: Double? = nil
    var maxHeartRate: Double? = nil
    var distanceKm: Double? = nil
}

struct HealthSnapshot {
    var days: [Date: DayMetrics]   // keyed by start of day, phone's current time zone
    var workouts: [WorkoutSummary]
    var loadedAt: Date
    var isSample: Bool
    /// Time in each sleep stage per wake day. Empty when Apple Health has no sleep.
    var sleepNights: [Date: SleepNight] = [:]

    static let empty = HealthSnapshot(days: [:], workouts: [], loadedAt: .now, isSample: false)

    func hasAny(_ kp: KeyPath<DayMetrics, Double?>) -> Bool {
        days.values.contains { $0[keyPath: kp] != nil }
    }
}

/// Reads Apple Health. Read-only: it never requests share (write) access.
@MainActor @Observable
final class HealthModel {
    static let historyDays = 120

    private(set) var snapshot: HealthSnapshot?
    private(set) var isLoading = false
    private(set) var errorMessage: String?

    private let store = HKHealthStore()
    var calendar: Calendar { .autoupdatingCurrent }

    static let readTypes: Set<HKObjectType> = [
        HKCategoryType(.sleepAnalysis),
        HKQuantityType(.heartRate),
        HKQuantityType(.restingHeartRate),
        HKQuantityType(.heartRateVariabilitySDNN),
        HKQuantityType(.activeEnergyBurned),
        HKObjectType.workoutType(),
        // Distances only fill in a workout's detail screen.
        HKQuantityType(.distanceWalkingRunning),
        HKQuantityType(.distanceCycling),
        HKQuantityType(.distanceSwimming),
    ]

    func refresh(useSampleData: Bool) async {
        guard !isLoading else { return }
        isLoading = true
        defer { isLoading = false }

        #if DEBUG && targetEnvironment(simulator)
        if useSampleData {
            snapshot = SampleData.snapshot(calendar: calendar, days: Self.historyDays)
            errorMessage = nil
            return
        }
        #endif

        guard HKHealthStore.isHealthDataAvailable() else {
            errorMessage = "Apple Health isn't available on this device."
            return
        }
        do {
            try await store.requestAuthorization(toShare: [], read: Self.readTypes)
            snapshot = try await load()
            errorMessage = nil
        } catch {
            errorMessage = "Couldn't read Apple Health: \(error.localizedDescription)"
        }
    }

    private func load() async throws -> HealthSnapshot {
        let cal = calendar
        let now = Date()
        let start = cal.date(byAdding: .day, value: -(Self.historyDays - 1), to: cal.startOfDay(for: now))!
        let bpm = HKUnit.count().unitDivided(by: .minute())

        // Statistics queries merge iPhone and Watch samples so nothing is double-counted.
        async let energy = daily(.activeEnergyBurned, .cumulativeSum, .kilocalorie(), start, now, cal)
        async let resting = daily(.restingHeartRate, .discreteAverage, bpm, start, now, cal)
        async let hrv = daily(.heartRateVariabilitySDNN, .discreteAverage, .secondUnit(with: .milli), start, now, cal)
        async let heart = daily(.heartRate, .discreteAverage, bpm, start, now, cal)
        async let sleep = sleep(start, now, cal)
        async let workouts = workouts(start, now)

        let (e, r, v, h, s, w) = try await (energy, resting, hrv, heart, sleep, workouts)

        var days: [Date: DayMetrics] = [:]
        var d = start
        while d <= now {
            days[d] = DayMetrics(day: d, hrvMs: v[d], restingHR: r[d], sleepHours: s.hours[d],
                                 activeEnergyKcal: e[d], heartRate: h[d])
            d = cal.date(byAdding: .day, value: 1, to: d)!
        }
        return HealthSnapshot(days: days, workouts: w, loadedAt: now, isSample: false, sleepNights: s.nights)
    }

    private func daily(_ id: HKQuantityTypeIdentifier, _ option: HKStatisticsOptions, _ unit: HKUnit,
                       _ start: Date, _ end: Date, _ cal: Calendar) async throws -> [Date: Double] {
        let type = HKQuantityType(id)
        let query = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: HKQuery.predicateForSamples(withStart: start, end: end)),
            options: option,
            anchorDate: start,
            intervalComponents: DateComponents(day: 1))
        let collection = try await query.result(for: store)
        var out: [Date: Double] = [:]
        collection.enumerateStatistics(from: start, to: end) { stats, _ in
            let q = option == .cumulativeSum ? stats.sumQuantity() : stats.averageQuantity()
            if let q { out[cal.startOfDay(for: stats.startDate)] = q.doubleValue(for: unit) }
        }
        return out
    }

    private func sleep(_ start: Date, _ end: Date, _ cal: Calendar) async throws -> (hours: [Date: Double], nights: [Date: SleepNight]) {
        // Start a day early so the night ending on the first day is complete.
        let from = cal.date(byAdding: .day, value: -1, to: start)!
        let query = HKSampleQueryDescriptor(
            predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis),
                                         predicate: HKQuery.predicateForSamples(withStart: from, end: end))],
            sortDescriptors: [SortDescriptor(\.startDate)])
        let samples = try await query.result(for: store)
        let asleep = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue))
        let intervals = samples.filter { asleep.contains($0.value) }.map { DateInterval(start: $0.startDate, end: $0.endDate) }
        // "In bed" is left out: it says nothing about sleep itself.
        let staged = samples.compactMap { s -> (stage: SleepStage, interval: DateInterval)? in
            let stage: SleepStage? = switch HKCategoryValueSleepAnalysis(rawValue: s.value) {
            case .asleepDeep: .deep
            case .asleepREM: .rem
            case .asleepCore: .core
            case .asleepUnspecified: .unspecified
            case .awake: .awake
            default: nil
            }
            return stage.map { ($0, DateInterval(start: s.startDate, end: s.endDate)) }
        }
        return (SleepMath.hoursByWakeDay(intervals, calendar: cal).filter { $0.key >= start },
                SleepMath.nightsByWakeDay(staged, calendar: cal).filter { $0.key >= start })
    }

    private func workouts(_ start: Date, _ end: Date) async throws -> [WorkoutSummary] {
        let query = HKSampleQueryDescriptor(
            predicates: [.workout(HKQuery.predicateForSamples(withStart: start, end: end))],
            sortDescriptors: [SortDescriptor(\.startDate, order: .reverse)])
        let bpm = HKUnit.count().unitDivided(by: .minute())
        let distances: [HKQuantityTypeIdentifier] = [.distanceWalkingRunning, .distanceCycling, .distanceSwimming]
        return try await query.result(for: store).map { w in
            let hr = w.statistics(for: HKQuantityType(.heartRate))
            return WorkoutSummary(id: w.uuid, name: w.workoutActivityType.displayName, start: w.startDate,
                                  duration: w.duration,
                                  energyKcal: w.statistics(for: HKQuantityType(.activeEnergyBurned))?
                                      .sumQuantity()?.doubleValue(for: .kilocalorie()),
                                  averageHeartRate: hr?.averageQuantity()?.doubleValue(for: bpm),
                                  maxHeartRate: hr?.maximumQuantity()?.doubleValue(for: bpm),
                                  distanceKm: distances.lazy.compactMap { w.statistics(for: HKQuantityType($0))?.sumQuantity() }
                                      .first?.doubleValue(for: .meterUnit(with: .kilo)))
        }
    }
}

extension HKWorkoutActivityType {
    // shortcut: names only the common types; others show "Workout". Add cases if you use other activities.
    var displayName: String {
        switch self {
        case .running: "Running"
        case .walking: "Walking"
        case .cycling: "Cycling"
        case .swimming: "Swimming"
        case .hiking: "Hiking"
        case .yoga: "Yoga"
        case .traditionalStrengthTraining: "Strength training"
        case .functionalStrengthTraining: "Functional strength"
        case .highIntensityIntervalTraining: "HIIT"
        case .coreTraining: "Core training"
        case .rowing: "Rowing"
        case .elliptical: "Elliptical"
        case .stairClimbing: "Stair climbing"
        case .pilates: "Pilates"
        case .dance: "Dance"
        case .crossTraining: "Cross training"
        case .mixedCardio: "Mixed cardio"
        case .cooldown: "Cooldown"
        case .flexibility: "Flexibility"
        case .tennis: "Tennis"
        case .soccer: "Football"
        case .basketball: "Basketball"
        case .climbing: "Climbing"
        case .boxing: "Boxing"
        case .kickboxing: "Kickboxing"
        case .martialArts: "Martial arts"
        case .paddleSports: "Paddling"
        case .downhillSkiing: "Skiing"
        case .snowboarding: "Snowboarding"
        case .jumpRope: "Jump rope"
        case .mindAndBody: "Mind and body"
        case .stepTraining: "Step training"
        case .cardioDance, .socialDance: "Dance"
        default: "Workout"
        }
    }
}
