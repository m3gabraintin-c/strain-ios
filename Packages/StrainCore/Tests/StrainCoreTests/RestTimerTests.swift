import Foundation
import Testing
@testable import StrainCore

private let t0 = Date(timeIntervalSince1970: 1_800_000_000)
private func at(_ s: Double) -> Date { t0.addingTimeInterval(s) }

@Test func startsStoppedAndCountsDown() {
    var timer = RestTimer()
    #expect(!timer.isRunning && timer.secondsLeft(at: t0) == 0 && !timer.hasEnded(at: t0))
    timer.start(seconds: 90, now: t0)
    #expect(timer.isRunning && timer.end == at(90))
    #expect(timer.secondsLeft(at: t0) == 90)
    #expect(timer.secondsLeft(at: at(0.2)) == 90)      // rounds up
    #expect(timer.secondsLeft(at: at(89.5)) == 1)
    #expect(timer.secondsLeft(at: at(90)) == 0)
    #expect(timer.secondsLeft(at: at(500)) == 0)       // never negative
    #expect(!timer.hasEnded(at: at(89.9)) && timer.hasEnded(at: at(90)))
}

@Test func zeroSecondsMeansOff() {
    var timer = RestTimer()
    timer.start(seconds: 60, now: t0)
    timer.start(seconds: 0, now: at(10))
    #expect(!timer.isRunning)
    timer.start(seconds: -5, now: t0)
    #expect(!timer.isRunning)
}

@Test func restartReplacesTheOldEnd() {
    var timer = RestTimer()
    timer.start(seconds: 90, now: t0)
    timer.start(seconds: 60, now: at(30))              // logged another set mid-rest
    #expect(timer.end == at(90))
}

@Test func extendAddsToEndOrCountsFromNowOnceExpired() {
    var timer = RestTimer()
    timer.extend(by: 15, now: t0)
    #expect(!timer.isRunning)                          // nothing to extend
    timer.start(seconds: 60, now: t0)
    timer.extend(by: 15, now: at(10))
    #expect(timer.end == at(75))
    timer.extend(by: 15, now: at(100))                 // already over: 15 s from now, not from the old end
    #expect(timer.end == at(115))
}

@Test func stopClears() {
    var timer = RestTimer()
    timer.start(seconds: 60, now: t0)
    timer.stop()
    #expect(!timer.isRunning && timer.end == nil)
}

@Test func clearIfEndedOnlyClearsFinishedRest() {
    var timer = RestTimer()
    let clearedWhenStopped = timer.clearIfEnded(at: t0)
    #expect(!clearedWhenStopped)
    timer.start(seconds: 60, now: t0)
    let clearedEarly = timer.clearIfEnded(at: at(59))  // came back with rest still running: keep it
    #expect(!clearedEarly && timer.isRunning)
    let clearedLate = timer.clearIfEnded(at: at(300))  // ran out while in the background
    #expect(clearedLate && !timer.isRunning)
    let clearedAgain = timer.clearIfEnded(at: at(301))
    #expect(!clearedAgain)
}

@Test func clockAndDurationText() {
    #expect(RestTimer.clock(0) == "0:00")
    #expect(RestTimer.clock(5) == "0:05")
    #expect(RestTimer.clock(90) == "1:30")
    #expect(RestTimer.clock(605) == "10:05")
    #expect(RestTimer.clock(-3) == "0:00")
    #expect(RestTimer.duration(30) == "30 s")
    #expect(RestTimer.duration(60) == "1 min")
    #expect(RestTimer.duration(90) == "1 min 30 s")
    #expect(RestTimer.duration(180) == "3 min")
}
