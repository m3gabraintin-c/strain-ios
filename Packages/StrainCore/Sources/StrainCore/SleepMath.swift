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
