import Foundation

/// The rest countdown between sets. It only stores when rest ends, so it stays right
/// however long the app was suspended; every question takes `now` so tests can pick the clock.
public struct RestTimer: Equatable, Sendable {
    /// When rest is over, or nil when no timer is running.
    public private(set) var end: Date?

    public init(end: Date? = nil) { self.end = end }

    public var isRunning: Bool { end != nil }

    /// Starts (or restarts) a countdown of `seconds`. Zero or less turns the timer off,
    /// which is how the "Off" rest setting behaves.
    public mutating func start(seconds: Int, now: Date) {
        end = seconds > 0 ? now.addingTimeInterval(TimeInterval(seconds)) : nil
    }

    /// Adds time to a running timer. An end already in the past counts from `now`,
    /// so "+15 s" never gives less than 15 seconds. Does nothing when stopped.
    public mutating func extend(by seconds: TimeInterval, now: Date) {
        guard let end else { return }
        self.end = max(end, now).addingTimeInterval(seconds)
    }

    public mutating func stop() { end = nil }

    /// Whole seconds left, rounded up so the display reads 0:01 until the last moment. Never negative.
    public func secondsLeft(at now: Date) -> Int {
        guard let end else { return 0 }
        return max(0, Int(end.timeIntervalSince(now).rounded(.up)))
    }

    public func hasEnded(at now: Date) -> Bool {
        guard let end else { return false }
        return end <= now
    }

    /// Stops a timer whose end has passed and says whether it did. Used when the app comes back
    /// to the foreground: rest that ran out while you were away is cleared without a buzz.
    @discardableResult
    public mutating func clearIfEnded(at now: Date) -> Bool {
        guard hasEnded(at: now) else { return false }
        end = nil
        return true
    }

    /// "1:05" style countdown text.
    public static func clock(_ seconds: Int) -> String {
        let s = max(0, seconds)
        return "\(s / 60):" + (s % 60 < 10 ? "0" : "") + "\(s % 60)"
    }

    /// Rest length as words for the settings picker: "30 s", "2 min", "1 min 30 s".
    public static func duration(_ seconds: Int) -> String {
        if seconds < 60 { return "\(seconds) s" }
        return seconds % 60 == 0 ? "\(seconds / 60) min" : "\(seconds / 60) min \(seconds % 60) s"
    }
}
