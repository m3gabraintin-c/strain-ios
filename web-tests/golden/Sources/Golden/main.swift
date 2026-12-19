import Foundation
import StrainCore

// Made-up numbers only. Fixed seed so the output never changes unless the engine does.
struct RNG {
    var state: UInt64
    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
    mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
    mutating func range(_ a: Double, _ b: Double) -> Double { a + (b - a) * unit() }
    mutating func chance(_ p: Double) -> Bool { unit() < p }
    mutating func int(_ a: Int, _ b: Int) -> Int { a + Int(next() % UInt64(b - a + 1)) }
}

let cal: Calendar = {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "UTC")!
    c.firstWeekday = 2   // Monday, matched by the JS test
    return c
}()
let keyFormat = Date.ISO8601FormatStyle(timeZone: TimeZone(identifier: "UTC")!).year().month().day()
func key(_ d: Date) -> String { d.formatted(keyFormat) }
let origin = cal.date(from: DateComponents(year: 2026, month: 3, day: 1))!
func shift(_ d: Date, _ n: Int) -> Date { cal.date(byAdding: .day, value: n, to: d)! }
func round6(_ x: Double) -> Double { (x * 1e6).rounded() / 1e6 }
func adviceKey(_ a: Advice) -> String {
    switch a { case .doMore: "doMore"; case .keepSteady: "keepSteady"; case .doLess: "doLess"; case .rest: "rest" }
}
func kindKey(_ k: RecoveryKind) -> String {
    switch k { case .hrv: "hrv"; case .restingHR: "restingHR"; case .sleep: "sleep"; case .feel: "feel" }
}
func opt(_ x: Double?) -> Any { x.map { $0 as Any } ?? NSNull() }
let stageNames = ["deep", "rem", "core", "unspecified", "awake"]

var rng = RNG(state: 20261210)
var nightRng = RNG(state: 7)   // separate, so adding nights left the other cases unchanged
var engineCases: [[String: Any]] = []
for n in 0..<400 {
    let today = shift(origin, rng.int(0, 300))
    let density = [0.95, 0.8, 0.5, 0.2][n % 4]          // how often each value is present
    let constantHRV = n % 17 == 0                        // SD 0 case
    let noWatch = n % 5 == 4                             // phone only: typed sleep and check-ins
    let checkIns = [0.0, 0.3, 0.8][n % 3]
    let hrvMean = rng.range(25, 90), rhrMean = rng.range(45, 70), kcalMean = rng.range(200, 900)
    var days: [DayMetrics] = []
    var jsDays: [String: Any] = [:]
    let firstLog = rng.chance(0.6) ? shift(today, -rng.int(0, 60)) : nil
    for i in 0...40 {
        let d = shift(today, -i)
        if !rng.chance(0.9) { continue }
        let m = DayMetrics(
            day: d,
            hrvMs: !noWatch && rng.chance(density) ? (constantHRV ? 50 : rng.range(hrvMean * 0.6, hrvMean * 1.4)) : nil,
            restingHR: !noWatch && rng.chance(density) ? rng.range(rhrMean - 6, rhrMean + 6) : nil,
            sleepHours: rng.chance(density) ? rng.range(4, 10) : nil,
            activeEnergyKcal: rng.chance(density) ? rng.range(0, kcalMean * (i < 8 && n % 3 == 0 ? 2.2 : 1.2)) : nil,
            strengthLoad: firstLog != nil && d >= firstLog! && rng.chance(0.4) ? Double(rng.int(10, 90) * rng.int(1, 10)) : nil,
            heartRate: nil,
            feel: rng.chance(checkIns) ? RecommendationEngine.feelScore(sleepQuality: rng.int(1, 5), energy: rng.int(1, 5), soreness: rng.int(1, 5)) : nil)
        var m2 = m
        var night: Any = NSNull()
        if n % 2 == 1, let h = m.sleepHours {   // half the cases: a night with stages (or, now and then, without)
            let deep = nightRng.range(0.02, 0.3), rem = nightRng.range(0.05, 0.35), staged = nightRng.chance(0.85)
            let hours: [SleepStage: Double] = staged ? [.deep: h * deep, .rem: h * rem, .core: h * (1 - deep - rem), .awake: nightRng.range(0, 2)]
                                                     : [.unspecified: h]
            let end = d.addingTimeInterval(7 * 3600)
            m2.sleepNight = SleepNight(wakeDay: d, start: end.addingTimeInterval(-(h + 1) * 3600), end: end, hours: hours)
            night = ["start": m2.sleepNight!.start.timeIntervalSince1970 * 1000, "end": end.timeIntervalSince1970 * 1000,
                     "hours": Dictionary(uniqueKeysWithValues: hours.map { (stageNames[$0.key.rawValue], $0.value) })] as [String: Any]
        }
        days.append(m2)
        jsDays[key(d)] = ["hrvMs": opt(m.hrvMs), "restingHR": opt(m.restingHR), "sleepHours": opt(m.sleepHours),
                          "activeEnergyKcal": opt(m.activeEnergyKcal), "strengthLoad": opt(m.strengthLoad), "feel": opt(m.feel),
                          "sleepNight": night]
    }
    let sick = rng.chance(0.05)
    let target = [7.0, 7.5, 8.0, 8.5, 9.0][rng.int(0, 4)]
    let a = RecommendationEngine(calendar: cal, sleepTargetHours: target)
        .assess(today: today, days: days, firstLogDay: firstLog, sickOrInjured: sick)
    var status = "", advice: Any = NSNull(), baselineDays: Any = NSNull()
    switch a.status {
    case .recommendation(let x): status = "recommendation"; advice = adviceKey(x)
    case .buildingBaseline(let d): status = "buildingBaseline"; baselineDays = d
    case .notEnoughData: status = "notEnoughData"
    }
    engineCases.append([
        "input": ["today": key(today), "days": jsDays, "firstLogDay": firstLog.map { key($0) as Any } ?? NSNull(),
                  "sick": sick, "sleepTarget": target],
        "expected": [
            "status": status, "advice": advice, "baselineDays": baselineDays,
            "recovery": opt(a.recovery.map(round6)),
            "components": a.components.map { ["kind": kindKey($0.kind), "value": round6($0.value), "score": round6($0.score),
                                               "baselineMean": opt($0.baselineMean.map(round6)), "baselineSD": opt($0.baselineSD.map(round6))] },
            "activityRatio": opt(a.load.activityRatio.map(round6)), "strengthRatio": opt(a.load.strengthRatio.map(round6)),
            "reasons": a.reasons, "notes": a.notes,
        ],
    ])
}

var sleepCases: [[String: Any]] = []
for _ in 0..<60 {
    var intervals: [DateInterval] = []
    var t = origin.addingTimeInterval(rng.range(0, 86400))
    for _ in 0..<rng.int(1, 30) {
        t = t.addingTimeInterval(rng.range(-3600, 6 * 3600))     // overlaps and gaps
        let length = rng.range(300, 4 * 3600)
        intervals.append(DateInterval(start: t, duration: length))
    }
    let out = SleepMath.hoursByWakeDay(intervals, calendar: cal)
    sleepCases.append([
        "intervals": intervals.map { ["start": $0.start.timeIntervalSince1970 * 1000, "end": $0.end.timeIntervalSince1970 * 1000] },
        "expected": Dictionary(uniqueKeysWithValues: out.map { (key($0.key), round6($0.value)) }),
    ])
}

var progressCases: [[String: Any]] = []
for _ in 0..<60 {
    let sets = (0..<rng.int(1, 25)).map { _ in
        SetRecord(date: origin.addingTimeInterval(rng.range(0, 90 * 86400)).addingTimeInterval(0),
                  reps: rng.int(1, 6) * 2, weightKg: Double(rng.int(0, 6)) * 2.5)
    }
    let repsFirst = rng.chance(0.5)
    func json(_ s: SetRecord) -> [String: Any] { ["date": s.date.timeIntervalSince1970 * 1000, "reps": s.reps, "weightKg": s.weightKg] }
    progressCases.append([
        "sets": sets.map(json), "repsFirst": repsFirst,
        "best": ProgressMath.best(sets, repsFirst: repsFirst).map(json) ?? NSNull(),
        "personalBests": ProgressMath.personalBests(sets, repsFirst: repsFirst).map(json),
        "weeklyVolume": Dictionary(uniqueKeysWithValues: ProgressMath.weeklyVolume(sets, repsOnly: repsFirst, calendar: cal)
            .map { (key($0.key), round6($0.value)) }),
    ])
}

var feelCases: [[Int]] = []
for q in 1...5 { for e in 1...5 { for s in 1...5 { feelCases.append([q, e, s]) } } }
let feel = feelCases.map { ["input": $0, "score": round6(RecommendationEngine.feelScore(sleepQuality: $0[0], energy: $0[1], soreness: $0[2]))] as [String: Any] }

// Sleep stages: random overlapping records of every stage, then the quality of each night.
var stageCases: [[String: Any]] = []
for _ in 0..<60 {
    var samples: [(stage: SleepStage, interval: DateInterval)] = []
    var t = origin.addingTimeInterval(rng.range(0, 86400))
    for _ in 0..<rng.int(1, 40) {
        t = t.addingTimeInterval(rng.range(-1800, 3 * 3600))
        samples.append((SleepStage(rawValue: rng.int(0, 4))!, DateInterval(start: t, duration: rng.range(120, 2 * 3600))))
    }
    let target = rng.range(6, 9.5)
    let nights = SleepMath.nightsByWakeDay(samples, calendar: cal)
    stageCases.append([
        "samples": samples.map { ["stage": stageNames[$0.stage.rawValue], "start": $0.interval.start.timeIntervalSince1970 * 1000,
                                  "end": $0.interval.end.timeIntervalSince1970 * 1000] as [String: Any] },
        "target": target,
        "expected": Dictionary(uniqueKeysWithValues: nights.map { day, n in
            let q = SleepQuality.assess(n, targetHours: target)
            return (key(day), [
                "start": n.start.timeIntervalSince1970 * 1000, "end": n.end.timeIntervalSince1970 * 1000,
                "hours": Dictionary(uniqueKeysWithValues: n.hours.map { (stageNames[$0.key.rawValue], round6($0.value)) }),
                "score": round6(q.score), "word": q.word, "feeling": q.feeling, "notes": q.notes,
                "parts": q.parts.map { ["name": $0.name, "score": round6($0.score), "detail": $0.detail] as [String: Any] },
            ] as [String: Any])
        }),
    ])
}

// Sleep consistency: up to 14 nights, some missing, bedtimes either side of midnight. Own seed, so the other cases stay the same.
var timingRng = RNG(state: 1416)
var timingCases: [[String: Any]] = []
for n in 0..<120 {
    let end = shift(origin, timingRng.int(0, 300))
    let keep = [0.95, 0.7, 0.4, 0.15][n % 4]               // how many of the 14 nights have sleep
    let usualBed = timingRng.range(-180, 120), usualWake = timingRng.range(300, 600)   // minutes from midnight
    let spread = [5.0, 30, 60, 150][n / 4 % 4]
    var nights: [SleepNight] = []
    for i in 0..<14 where timingRng.chance(keep) {
        let day = shift(end, -i)
        let start = day.addingTimeInterval((usualBed + timingRng.range(-spread, spread)).rounded() * 60)
        let wake = day.addingTimeInterval((usualWake + timingRng.range(-spread, spread)).rounded() * 60)
        nights.append(SleepNight(wakeDay: day, start: start, end: wake, hours: [.core: wake.timeIntervalSince(start) / 3600]))
    }
    let t = SleepMath.timing(nights, calendar: cal)
    timingCases.append([
        "nights": nights.map { ["start": $0.start.timeIntervalSince1970 * 1000, "end": $0.end.timeIntervalSince1970 * 1000] },
        "expected": t.map { ["bedtime": round6($0.bedtime), "wake": round6($0.wake), "bedtimeSD": round6($0.bedtimeSD), "wakeSD": round6($0.wakeSD),
                             "nights": $0.nights, "word": $0.word, "sentence": $0.sentence] as [String: Any] } ?? NSNull(),
    ])
}

let out: [String: Any] = ["feel": feel, "engine": engineCases, "sleep": sleepCases, "progress": progressCases, "stages": stageCases, "timing": timingCases]
let data = try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
FileHandle.standardOutput.write(data)
