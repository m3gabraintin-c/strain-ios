import Foundation

/// What the Today widget shows: today's call and its main reason.
/// The app writes it to the App Group's shared defaults each time the call changes;
/// the widget only reads it, never touches Health or the network.
public struct TodayWidgetSnapshot: Codable, Equatable, Sendable {
    public enum Call: String, Codable, Sendable {
        case doMore, keepSteady, doLess, rest, buildingBaseline, notEnoughData
    }

    /// Calendar day the call is for, as "yyyy-MM-dd" in the phone's time zone.
    public var day: String
    public var call: Call
    /// Short title, such as "Do more" or "Building your baseline".
    public var title: String
    /// The biggest reason, or a hint when there is no call yet.
    public var reason: String?
    public var recovery: Int?
    /// True when the app was showing invented simulator data.
    public var isSample: Bool

    public init(day: String, call: Call, title: String, reason: String?, recovery: Int?, isSample: Bool = false) {
        self.day = day; self.call = call; self.title = title
        self.reason = reason; self.recovery = recovery; self.isSample = isSample
    }

    /// The widget shows this text as it is, so the app passes `translate` to look it up in its string catalog.
    public init(assessment a: Assessment, day: String, isSample: Bool = false,
                translate: (CallText) -> String = { $0.english }) {
        let recovery = a.recovery.map { Int($0.rounded()) }
        switch a.status {
        case .recommendation(let advice):
            let call: Call = switch advice {
            case .doMore: .doMore
            case .keepSteady: .keepSteady
            case .doLess: .doLess
            case .rest: .rest
            }
            self.init(day: day, call: call, title: translate(advice.text), reason: a.reasonTexts.first.map(translate),
                      recovery: recovery, isSample: isSample)
        case .buildingBaseline(let days):
            self.init(day: day, call: .buildingBaseline, title: translate(CallText("status.buildingBaseline")),
                      reason: translate(CallText("widget.buildingBaseline.hint", .number("\(days)"))),
                      recovery: nil, isSample: isSample)
        case .notEnoughData:
            self.init(day: day, call: .notEnoughData, title: translate(CallText("widget.notEnoughData")),
                      reason: translate(a.noteTexts.first ?? CallText("widget.notEnoughData.hint")), recovery: nil, isSample: isSample)
        }
    }

    /// Shown in the widget gallery and in previews.
    public static let sample = TodayWidgetSnapshot(
        day: "2026-03-01", call: .keepSteady, title: "Keep it steady",
        reason: "Sleep was 6.9 h, short of your 8.5 h target.", recovery: 58, isSample: true)
}

/// Reads and writes the snapshot in shared defaults (the App Group's suite on device).
public struct TodayWidgetStore: Sendable {
    public static let key = "todayWidgetSnapshot"
    /// Info.plist key holding the App Group id, `group.$(STRAIN_BUNDLE_ID)` in both targets.
    public static let appGroupInfoKey = "StrainAppGroup"

    private let suiteName: String?

    public init(suiteName: String?) { self.suiteName = suiteName }

    /// The store for the App Group named in the bundle's Info.plist.
    public init(bundle: Bundle = .main) {
        self.init(suiteName: bundle.object(forInfoDictionaryKey: Self.appGroupInfoKey) as? String)
    }

    private var defaults: UserDefaults? {
        guard let suiteName, !suiteName.isEmpty else { return nil }
        return UserDefaults(suiteName: suiteName)
    }

    public func read() -> TodayWidgetSnapshot? {
        guard let data = defaults?.data(forKey: Self.key) else { return nil }
        return try? JSONDecoder().decode(TodayWidgetSnapshot.self, from: data)
    }

    /// Returns true when the stored value changed, so the caller knows to reload widget timelines.
    @discardableResult
    public func write(_ snapshot: TodayWidgetSnapshot) -> Bool {
        guard let defaults, read() != snapshot, let data = try? JSONEncoder().encode(snapshot) else { return false }
        defaults.set(data, forKey: Self.key)
        return true
    }
}
