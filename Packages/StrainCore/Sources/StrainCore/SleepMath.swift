import Foundation

public enum SleepMath {
    /// Total asleep hours per wake day.
    /// Pass only "asleep" intervals (not in bed or awake), from every source.
    /// Overlaps (e.g. iPhone and Watch both recording) are merged so nothing counts twice.
    /// Merged blocks less than `sessionGap` apart form one sleep, assigned to the day it ends.
    public static func hoursByWakeDay(_ intervals: [DateInterval], calendar: Calendar,
                                      sessionGap: TimeInterval = 2 * 3600) -> [Date: Double] {
        var merged: [DateInterval] = []
        for i in intervals.sorted(by: { $0.start < $1.start }) {
            if let last = merged.last, i.start <= last.end {
                merged[merged.count - 1] = DateInterval(start: last.start, end: max(last.end, i.end))
            } else {
                merged.append(i)
            }
        }

        var result: [Date: Double] = [:]
        var sessionSeconds: TimeInterval = 0
        var sessionEnd: Date?
        func close() {
            if let end = sessionEnd { result[calendar.startOfDay(for: end), default: 0] += sessionSeconds / 3600 }
        }
        for block in merged {
            if let end = sessionEnd, block.start.timeIntervalSince(end) > sessionGap {
                close()
                sessionSeconds = 0
            }
            sessionSeconds += block.duration
            sessionEnd = block.end
        }
        close()
        return result
    }
}

/// When you usually fall asleep and wake up, and how much that varies (sleep consistency).
public struct SleepTiming: Equatable, Sendable {
    /// Minutes after noon, so a bedtime either side of midnight averages sensibly (11 pm = 660, 1 am = 780).
    public let bedtime: Double, wake: Double
    /// Sample standard deviation in minutes.
    public let bedtimeSD: Double, wakeSD: Double
    /// Nights with sleep that went in. Missing nights are left out, not counted as zero.
    public let nights: Int

    /// Average of the two standard deviations, in minutes.
    public var variation: Double { (bedtimeSD + wakeSD) / 2 }

    /// Steady up to 30 min of variation, fairly steady up to 60, irregular above.
    public var word: String { variation <= 30 ? "Steady" : variation <= 60 ? "Fairly steady" : "Irregular" }

    /// One plain sentence for the sleep screen.
    public var sentence: String {
        "Over \(nights) nights, your bedtime varied by about \(Int(bedtimeSD.rounded())) min and your wake time by about \(Int(wakeSD.rounded())) min, so your sleep times are \(word.lowercased())."
    }
}

extension SleepMath {
    /// Minutes after noon by the clock, so 11 pm = 660 and 1 am = 780.
    /// Uses clock time, not time elapsed since midnight, so daylight saving days read the same as any other.
    public static func minutesFromNoon(_ d: Date, calendar: Calendar) -> Double {
        let c = calendar.dateComponents([.hour, .minute, .second, .nanosecond], from: d)
        let m = Double(c.hour ?? 0) * 60 + Double(c.minute ?? 0) + (Double(c.second ?? 0) + Double(c.nanosecond ?? 0) / 1e9) / 60
        return (m < 720 ? m + 1440 : m) - 720
    }

    /// Bedtime and wake-time consistency from the nights given (the sleep screen passes the last 14).
    /// Needs at least 3 nights; nights with no sleep are simply absent.
    public static func timing(_ nights: [SleepNight], calendar: Calendar) -> SleepTiming? {
        guard nights.count >= 3 else { return nil }
        func stats(_ xs: [Double]) -> (Double, Double) {
            let m = xs.reduce(0, +) / Double(xs.count)
            return (m, (xs.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(xs.count - 1)).squareRoot())
        }
        let (b, bsd) = stats(nights.map { minutesFromNoon($0.start, calendar: calendar) })
        let (w, wsd) = stats(nights.map { minutesFromNoon($0.end, calendar: calendar) })
        return SleepTiming(bedtime: b, wake: w, bedtimeSD: bsd, wakeSD: wsd, nights: nights.count)
    }
}
