import Foundation

/// What kind of set it was. The raw values are what the store, backups and the CSV hold, so never rename them.
public enum SetType: String, CaseIterable, Sendable {
    case normal, warmUp = "warmup", dropSet = "drop", failure

    /// Warm-ups are kept in the log but don't count towards progress, records or load.
    public var counts: Bool { self != .warmUp }

    /// A session of nothing but warm-ups has no strength load. One with no sets still counts: its minutes and effort were typed in.
    public static func sessionCounts(_ sets: [SetType]) -> Bool {
        sets.isEmpty || sets.contains(where: \.counts)
    }
}
