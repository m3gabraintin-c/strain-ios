import AppIntents
import Foundation
import SwiftData
import StrainCore

/// "Log a set": adds a set to today's session, with the same checks as the Add set button.
struct LogSetIntent: AppIntent {
    static let title: LocalizedStringResource = "Log a set"
    static let description = IntentDescription(
        "Adds a set to today's session in Strain, the same as tapping Add set. Weight is in kg or lb, whichever Strain is set to.")

    @Parameter(title: "Exercise", requestValueDialog: "Which exercise?")
    var exercise: ExerciseEntity

    @Parameter(title: "Reps", requestValueDialog: "How many reps?")
    var reps: Int

    @Parameter(title: "Weight",
               description: "In kg or lb, whichever Strain is set to. For bodyweight exercises, the added weight. Leave empty to reuse your last weight for this exercise.")
    var weight: Double?

    @Parameter(title: "Note")
    var note: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$reps) reps of \(\.$exercise) at \(\.$weight)") { \.$note }
    }

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let context = Store.shared.mainContext
        let id = exercise.id
        guard let ex = try context.fetch(FetchDescriptor<Exercise>(predicate: #Predicate { $0.id == id })).first else {
            throw IntentProblem("\(exercise.name) isn't in Strain any more.")
        }
        let logged = try SetLogger.log(ex, reps: reps, weightKg: LogSetIntent.weightKg(weight, for: ex),
                                       note: note ?? "", in: context)
        let text = LogSetIntent.confirmation(logged)
        return .result(value: text, dialog: "\(text)")
    }

    /// Typed weight in the chosen unit, or the last weight that wasn't a warm-up (as the Log screen pre-fills), or 0.
    static func weightKg(_ typed: Double?, for exercise: Exercise, unit: WeightUnit = .current) -> Double {
        typed.map(unit.kg) ?? exercise.prefillSet?.weightKg ?? 0
    }

    /// "Logged Bicep curls: 10 reps, 12.5 kg per arm. New personal best!"
    @MainActor static func confirmation(_ logged: SetLogger.Logged) -> String {
        let set = logged.set
        var text = "Logged \(set.exercise?.name ?? "set"): \(set.reps) reps, \(set.weightText)."
        if logged.personalBest != nil { text += " New personal best!" }
        return text
    }
}

/// "Start a session": opens today's session (creating it if needed) and shows the Log tab.
struct StartSessionIntent: AppIntent {
    static let title: LocalizedStringResource = "Start a session"
    static let description = IntentDescription("Starts today's training session in Strain and opens the Log tab.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let (session, created) = try SetLogger.startSession(Store.shared.mainContext)
        AppNavigator.shared.tab = "log"
        let n = session.sets.count
        let text = created ? "Started today's session."
            : "Today's session is already going, with \(n) \(n == 1 ? "set" : "sets")."
        return .result(dialog: "\(text)")
    }
}

/// "Get today's call": the Today screen's advice, read out or passed to a shortcut.
struct TodayCallIntent: AppIntent {
    static let title: LocalizedStringResource = "Get today's call"
    static let description = IntentDescription(
        "Says Strain's advice for today (do more, keep it steady, do less or rest) and the main reasons, from Apple Health and your check-in.")

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let defaults = UserDefaults.standard
        let calendar = Calendar.autoupdatingCurrent
        let health = HealthModel()
        await health.refresh(useSampleData: defaults.bool(forKey: Prefs.sampleData))

        let context = Store.shared.mainContext
        let strength = StrengthInput(sessions: try context.fetch(FetchDescriptor<TrainingSession>()),
                                     checkIns: try context.fetch(FetchDescriptor<CheckIn>()), calendar: calendar)
        let sleepTarget = defaults.object(forKey: Prefs.sleepTarget) as? Double ?? 8.5
        let sick = defaults.string(forKey: Prefs.sickDay) == calendar.dayKey()
        // Like the Today screen: without Health (for example while the phone is locked) it works from check-ins alone.
        let snapshot = strength.applied(to: health.snapshot ?? .empty)
        let a = TodayCall.assess(applied: snapshot, strength: strength, sleepTarget: sleepTarget, sick: sick, calendar: calendar)

        var text = TodayCall.summary(a)
        if health.snapshot == nil { text += " Apple Health couldn't be read just now, so this uses your check-in only." }
        if health.snapshot?.isSample == true { text = "Sample data: " + text }
        return .result(value: text, dialog: "\(text)")
    }
}

/// An error Siri reads out as is.
struct IntentProblem: Error, CustomLocalizedStringResourceConvertible {
    let message: String
    init(_ message: String) { self.message = message }
    var localizedStringResource: LocalizedStringResource { "\(message)" }
}

/// Phrases that work with Siri as soon as the app is installed, and the actions' tiles in Shortcuts.
struct StrainShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: LogSetIntent(), phrases: [
            "Log a set in \(.applicationName)",
            "Log a \(\.$exercise) set in \(.applicationName)",
            "Add a set in \(.applicationName)",
        ], shortTitle: "Log a set", systemImageName: "square.and.pencil")
        AppShortcut(intent: StartSessionIntent(), phrases: [
            "Start a session in \(.applicationName)",
            "Start a \(.applicationName) session",
            "Start my workout in \(.applicationName)",
        ], shortTitle: "Start a session", systemImageName: "figure.strengthtraining.traditional")
        AppShortcut(intent: TodayCallIntent(), phrases: [
            "Get today's call from \(.applicationName)",
            "What's today's call in \(.applicationName)",
            "Should I train today, \(.applicationName)",
        ], shortTitle: "Today's call", systemImageName: "circle.circle")
    }
}
