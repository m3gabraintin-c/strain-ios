import SwiftUI
import StrainCore

enum Prefs {
    static let sleepTarget = "sleepTargetHours"
    static let sickDay = "sickDay"
    static let sampleData = "debugSampleData"
    static let weightUnit = "weightUnit"
    static let hasWatch = "hasAppleWatch"
    static let didWelcome = "didWelcome"
    /// Seconds of rest counted down after each set; 0 turns the timer off.
    static let restSeconds = "restSeconds"
    static let activeRoutine = "activeRoutine"
    /// Today's order and skipped exercises for the active routine (RoutinePlan as JSON).
    static let routinePlan = "routinePlan"
    /// Opt-in Sunday 6 PM notification with the week in one line. Off by default.
    static let weeklySummary = "weeklySummary"
}

extension String { var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() } }

/// "42% more than usual" for a load ratio of 1.42.
func loadChangeText(_ ratio: Double) -> String {
    let pct = (ratio - 1) * 100
    return abs(pct) < 5 ? "about the same as usual" : "\(Int(abs(pct).rounded()))% \(pct > 0 ? "more" : "less") than usual"
}

extension Calendar {
    /// "2026-03-01" in this calendar's time zone; used to scope the sick toggle to one day.
    func dayKey(_ date: Date = .now) -> String {
        let c = dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

extension CallText {
    /// The sentence in the app's language, from Localizable.xcstrings. A key with no translation stays English.
    var localized: String {
        let language = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")
        return text(decimalSeparator: language.decimalSeparator ?? ".") {
            Bundle.main.localizedString(forKey: $0, value: Self.english[$0], table: nil)
        }
    }
}

extension Advice {
    var symbol: String {
        switch self {
        case .doMore: "arrow.up.circle.fill"
        case .keepSteady: "equal.circle.fill"
        case .doLess: "arrow.down.circle.fill"
        case .rest: "bed.double.circle.fill"
        }
    }
    var tint: Color {
        switch self {
        case .doMore: Theme.good
        case .keepSteady: Theme.okay
        case .doLess: Theme.low
        case .rest: Theme.rest
        }
    }
}

/// Shown on every screen while invented simulator data is on.
struct SampleBanner: View {
    var body: some View {
        Label("SAMPLE DATA: invented numbers for simulator testing, not real", systemImage: "exclamationmark.triangle.fill")
            .font(.callout.bold())
            .foregroundStyle(.black)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.yellow, in: .rect(cornerRadius: 10))
            .accessibilityLabel("Sample data. These numbers are invented, not real.")
    }
}

/// HealthKit hides whether read access was denied, so empty results get this help.
struct NoDataHelp: View {
    var what: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Label("No data found", systemImage: "questionmark.circle")
                .font(.subheadline.bold())
            Text("No \(what) in the last \(HealthModel.historyDays) days. If you expect some, check that Strain can read it: open the Health app, tap your profile picture, then Apps, then Strain, and turn on the categories. Your Apple Watch must also be worn and synced.")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
    }
}

func formatted(_ value: Double?, _ digits: Int, _ unit: String) -> String {
    guard let value else { return "—" }
    return value.formatted(.number.precision(.fractionLength(digits))) + " " + unit
}
