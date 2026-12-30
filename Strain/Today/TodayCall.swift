import Foundation
import StrainCore

/// Today's advice, worked out the same way for the Today screen and for Siri and Shortcuts.
enum TodayCall {
    /// `applied` is a Health snapshot with check-ins already added (`StrengthInput.applied(to:)`).
    static func assess(applied snapshot: HealthSnapshot, strength: StrengthInput, sleepTarget: Double, sick: Bool,
                       calendar: Calendar, now: Date = .now) -> Assessment {
        var load = strength
        load.feelByDay = [:]; load.typedSleepByDay = [:]   // already applied to the snapshot
        let days = load.merged(into: snapshot.days, calendar: calendar)
        return RecommendationEngine(calendar: calendar, sleepTargetHours: sleepTarget)
            .assess(today: now, days: days, firstLogDay: strength.firstLogDay, sickOrInjured: sick)
    }

    /// A few short sentences for Siri to say, such as "Keep it steady. Recovery 64 out of 100. …".
    static func summary(_ a: Assessment) -> String {
        var parts: [String]
        switch a.status {
        case .recommendation(let advice):
            parts = [sentence(advice.text.localized)]
            if let r = a.recovery { parts.append(String(localized: "Recovery \(Int(r.rounded())) out of 100.")) }
            parts += a.reasonTexts.map { sentence($0.localized) }
        case .buildingBaseline(let days):
            parts = [String(localized: "Still building your baseline, \(days) of 14 days."),
                     String(localized: "Do today's check-in and add last night's sleep in Strain to get advice today.")]
        case .notEnoughData:
            parts = [String(localized: "Not enough data today for advice.")] + a.noteTexts.prefix(1).map { sentence($0.localized) }
        }
        return parts.joined(separator: " ")
    }

    private static func sentence(_ s: String) -> String {
        let t = s.trimmingCharacters(in: .whitespaces)
        return t.hasSuffix(".") || t.hasSuffix("!") || t.hasSuffix("?") ? t : t + "."
    }
}
