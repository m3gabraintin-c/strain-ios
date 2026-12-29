import Foundation
import SwiftData
import SwiftUI
import StrainCore
import UniformTypeIdentifiers

/// Full backup of the exercise log. Restoring matches entries by id, so restoring twice never duplicates.
struct Backup: Codable, Equatable {
    struct ExerciseDTO: Codable, Equatable {
        var id: UUID, name: String, kind: String, perArm: Bool, isArchived: Bool, createdAt: Date
    }
    struct SetDTO: Codable, Equatable {
        var id: UUID, exerciseID: UUID, reps: Int, weightKg: Double, note: String, createdAt: Date
        /// A `SetType`. Missing in backups from before set types.
        var type: String? = nil
    }
    struct SessionDTO: Codable, Equatable {
        var id: UUID, date: Date, durationMinutes: Double?, effort: Int?, sets: [SetDTO]
    }
    /// `day` is "YYYY-MM-DD". Optional in the file: older backups have no check-ins.
    struct CheckInDTO: Codable, Equatable {
        var day: String, sleepQuality: Int, energy: Int, soreness: Int, sleepHours: Double?
    }

    /// Optional in the file: older backups and the web version have no routines.
    struct RoutineDTO: Codable, Equatable {
        var id: UUID, name: String, exerciseIDs: [UUID], createdAt: Date
    }

    var format = "strain-backup"
    var version = 1
    var exportedAt: Date
    var sleepTargetHours: Double
    var exercises: [ExerciseDTO]
    var sessions: [SessionDTO]
    var checkIns: [CheckInDTO]? = nil
    var routines: [RoutineDTO]? = nil
    /// Optional in the file: older backups have no Food tab.
    var food: FoodBackup? = nil

    static func make(from context: ModelContext, sleepTargetHours: Double, now: Date = .now) throws -> Backup {
        let exercises = try context.fetch(FetchDescriptor<Exercise>(sortBy: [SortDescriptor(\.createdAt)]))
        let sessions = try context.fetch(FetchDescriptor<TrainingSession>(sortBy: [SortDescriptor(\.date)]))
        let checkIns = try context.fetch(FetchDescriptor<CheckIn>(sortBy: [SortDescriptor(\.day)]))
        let routines = try context.fetch(FetchDescriptor<Routine>(sortBy: [SortDescriptor(\.createdAt)]))
        return Backup(
            exportedAt: now,
            sleepTargetHours: sleepTargetHours,
            exercises: exercises.map {
                ExerciseDTO(id: $0.id, name: $0.name, kind: $0.kindRaw, perArm: $0.perArm,
                            isArchived: $0.isArchived, createdAt: $0.createdAt)
            },
            sessions: sessions.map { s in
                SessionDTO(id: s.id, date: s.date, durationMinutes: s.durationMinutes, effort: s.effort,
                           sets: s.sets.sorted { $0.createdAt < $1.createdAt }.compactMap { set in
                               guard let ex = set.exercise else { return nil }
                               return SetDTO(id: set.id, exerciseID: ex.id, reps: set.reps, weightKg: set.weightKg,
                                             note: set.note, createdAt: set.createdAt, type: set.type.rawValue)
                           })
            },
            checkIns: checkIns.map {
                CheckInDTO(day: $0.day, sleepQuality: $0.sleepQuality, energy: $0.energy, soreness: $0.soreness, sleepHours: $0.sleepHours)
            },
            routines: routines.map { RoutineDTO(id: $0.id, name: $0.name, exerciseIDs: $0.exerciseIDs, createdAt: $0.createdAt) },
            food: try FoodBackup.make(from: context))
    }

    func encoded() throws -> Data {
        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .deferredToDate  // lossless; ISO 8601 drops sub-second precision
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try enc.encode(self)
    }

    static func decode(_ data: Data) throws -> Backup {
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .deferredToDate
        let backup = try dec.decode(Backup.self, from: data)
        guard backup.format == "strain-backup", backup.version == 1 else { throw RestoreError.unsupported }
        // Validate before touching the store so a bad file can't half-restore.
        let exerciseIDs = Set(backup.exercises.map(\.id))
        for set in backup.sessions.flatMap(\.sets) where !exerciseIDs.contains(set.exerciseID) || set.reps < 0 {
            throw RestoreError.invalid
        }
        for c in backup.checkIns ?? [] where ![c.sleepQuality, c.energy, c.soreness].allSatisfy((1...5).contains)
            || Calendar(identifier: .gregorian).date(fromKey: c.day) == nil {
            throw RestoreError.invalid
        }
        return backup
    }

    enum RestoreError: LocalizedError {
        case unsupported, invalid
        var errorDescription: String? {
            self == .unsupported ? "This isn't a Strain backup, or it's from a newer version."
                                 : "The backup file is damaged: a set refers to a missing exercise, or a check-in is out of range."
        }
    }

    /// Inserts new entries and overwrites existing ones with the same id. Returns how many were added.
    @discardableResult
    func restore(into context: ModelContext) throws -> Int {
        var added = 0
        var exercises = Dictionary(try context.fetch(FetchDescriptor<Exercise>()).map { ($0.id, $0) },
                                   uniquingKeysWith: { a, _ in a })
        var sessions = Dictionary(try context.fetch(FetchDescriptor<TrainingSession>()).map { ($0.id, $0) },
                                  uniquingKeysWith: { a, _ in a })
        var sets = Dictionary(try context.fetch(FetchDescriptor<ExerciseSet>()).map { ($0.id, $0) },
                              uniquingKeysWith: { a, _ in a })

        // A backup from another install (or the web version) has its own ids for the same presets:
        // an unknown id joins an existing exercise with the same name and type instead of duplicating it.
        func key(_ name: String, _ kind: String) -> String { kind + "|" + name.trimmingCharacters(in: .whitespaces).lowercased() }
        var byName = Dictionary(exercises.values.map { (key($0.name, $0.kindRaw), $0) }, uniquingKeysWith: { a, _ in a })
        var remap: [UUID: Exercise] = [:]
        for e in self.exercises {
            if exercises[e.id] == nil, let same = byName[key(e.name, e.kind)] {
                remap[e.id] = same
                continue
            }
            let target = exercises[e.id] ?? {
                let new = Exercise(id: e.id, name: e.name, kind: .weighted)
                context.insert(new); exercises[e.id] = new; added += 1
                return new
            }()
            target.name = e.name
            target.kindRaw = e.kind
            target.perArm = e.perArm
            target.isArchived = e.isArchived
            target.createdAt = e.createdAt
            byName[key(e.name, e.kind)] = target
            remap[e.id] = target
        }
        for s in self.sessions {
            let session = sessions[s.id] ?? {
                let new = TrainingSession(id: s.id)
                context.insert(new); sessions[s.id] = new; added += 1
                return new
            }()
            session.date = s.date
            session.durationMinutes = s.durationMinutes
            session.effort = s.effort
            for d in s.sets {
                let set = sets[d.id] ?? {
                    let new = ExerciseSet(id: d.id, reps: d.reps, weightKg: d.weightKg, exercise: nil, session: nil)
                    context.insert(new); sets[d.id] = new; added += 1
                    return new
                }()
                set.reps = d.reps
                set.weightKg = d.weightKg
                set.note = d.note
                // An older backup doesn't say, so it leaves the type alone.
                if let type = d.type.flatMap(SetType.init(rawValue:)) { set.type = type }
                set.createdAt = d.createdAt
                set.exercise = remap[d.exerciseID]
                set.session = session
            }
        }
        var checkIns = Dictionary(try context.fetch(FetchDescriptor<CheckIn>()).map { ($0.day, $0) }, uniquingKeysWith: { a, _ in a })
        for c in self.checkIns ?? [] {
            let target = checkIns[c.day] ?? {
                let new = CheckIn(day: c.day)
                context.insert(new); checkIns[c.day] = new; added += 1
                return new
            }()
            target.sleepQuality = c.sleepQuality
            target.energy = c.energy
            target.soreness = c.soreness
            target.sleepHours = c.sleepHours
        }
        var routines = Dictionary(try context.fetch(FetchDescriptor<Routine>()).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for r in self.routines ?? [] {
            let target = routines[r.id] ?? {
                let new = Routine(id: r.id, name: r.name)
                context.insert(new); routines[r.id] = new; added += 1
                return new
            }()
            target.name = r.name
            target.createdAt = r.createdAt
            // Exercises merged by name above have new ids; unknown ones are dropped.
            target.exerciseIDs = r.exerciseIDs.compactMap { remap[$0]?.id }
        }
        added += try food?.restore(into: context) ?? 0
        try context.save()
        return added
    }

    /// One row per set.
    static func csv(from context: ModelContext) throws -> String {
        let sets = try context.fetch(FetchDescriptor<ExerciseSet>(sortBy: [SortDescriptor(\.createdAt)]))
        let iso = ISO8601DateFormatter()
        func field(_ s: String) -> String {
            s.contains(where: { ",\"\n\r".contains($0) }) ? "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\"" : s
        }
        var lines = ["session_date,session_id,exercise,type,per_arm,reps,weight_kg,note,set_time,session_minutes,effort,set_type"]
        for s in sets {
            let session = s.session
            lines.append([
                session.map { iso.string(from: $0.date) } ?? "",
                session?.id.uuidString ?? "",
                field(s.exercise?.name ?? ""),
                s.exercise?.kindRaw ?? "",
                s.exercise?.perArm == true ? "yes" : "no",
                String(s.reps),
                String(s.weightKg),
                field(s.note),
                iso.string(from: s.createdAt),
                session?.durationMinutes.map { String($0) } ?? "",
                session?.effort.map(String.init) ?? "",
                s.type.rawValue,
            ].joined(separator: ","))
        }
        return lines.joined(separator: "\n") + "\n"
    }

    /// One row per food eaten. Quick adds have no amount.
    static func foodCSV(from context: ModelContext) throws -> String {
        let entries = try context.fetch(FetchDescriptor<FoodEntry>(sortBy: [SortDescriptor(\.createdAt)]))
        return FoodCSV.text(entries.map { e in
            let amount = e.per100 == nil ? nil : e.qty.flatMap { q in e.portionAmount.map { q * $0 } }
            return FoodCSV.Row(day: e.day, meal: e.mealRaw, food: e.name, amount: amount, isMl: e.unit == "ml", kcal: e.kcal,
                               proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG)
        })
    }
}

/// Wraps exported bytes for SwiftUI's file exporter (saves through the Files app).
struct ExportFile: FileDocument {
    static let readableContentTypes: [UTType] = [.json, .commaSeparatedText]
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

/// CSV files of what Strain read from Apple Health. Numbers use a dot and no thousands separator, for spreadsheets.
enum HealthCSV {
    private static func n(_ x: Double?, _ digits: Int = 2) -> String { x.map { String(format: "%.\(digits)f", $0) } ?? "" }

    static func sleep(_ s: HealthSnapshot) -> String {
        let iso = ISO8601DateFormatter(), day = ISO8601DateFormatter()
        day.formatOptions = [.withFullDate]; day.timeZone = .autoupdatingCurrent
        var lines = ["wake_day,fell_asleep,woke,asleep_hours,deep_hours,rem_hours,core_hours,unspecified_hours,awake_hours,quality_score,breaths_per_min,blood_oxygen_pct,wrist_temp_c"]
        let target = UserDefaults.standard.object(forKey: Prefs.sleepTarget) as? Double ?? 8.5
        for night in s.sleepNights.values.sorted(by: { $0.wakeDay < $1.wakeDay }) {
            let v = s.nightVitals[night.wakeDay]
            lines.append([day.string(from: night.wakeDay), iso.string(from: night.start), iso.string(from: night.end),
                          n(night.asleepHours), n(night.hours(.deep)), n(night.hours(.rem)), n(night.hours(.core)),
                          n(night.hours(.unspecified)), n(night.hours(.awake)),
                          n(SleepQuality.assess(night, targetHours: target).score, 0),
                          n(v?.breathsPerMinute, 1), n(v?.oxygenPercent, 1), n(v?.wristTempC, 2)].joined(separator: ","))
        }
        return lines.joined(separator: "\n") + "\n"
    }

    static func workouts(_ s: HealthSnapshot) -> String {
        let iso = ISO8601DateFormatter()
        var lines = ["start,type,minutes,active_kcal,avg_heart_rate,max_heart_rate,distance_km"]
        for w in s.workouts.sorted(by: { $0.start < $1.start }) {
            let type = w.name.contains(",") ? "\"\(w.name)\"" : w.name
            lines.append([iso.string(from: w.start), type, n(w.duration / 60, 1), n(w.energyKcal, 0),
                          n(w.averageHeartRate, 0), n(w.maxHeartRate, 0), n(w.distanceKm, 2)].joined(separator: ","))
        }
        return lines.joined(separator: "\n") + "\n"
    }
}
