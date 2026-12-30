import Foundation

/// One piece of recommendation text: a key and its arguments, so the app can show it in another language.
/// StrainCore holds the English. The app looks keys up in Strain/Localizable.xcstrings, and docs/messages.js has
/// the same keys for the web. web-tests/messages.test.js fails if the three differ.
public struct CallText: Sendable, Hashable {
    public enum Argument: Sendable, Hashable {
        case number(String)                      // already rounded, with "." as the decimal separator
        case list([CallText], separator: String) // `separator` is a key too
    }

    public var key: String
    public var arguments: [Argument]

    public init(_ key: String, _ arguments: Argument...) {
        assert(Self.english[key] != nil, "No English text for \(key)")
        self.key = key
        self.arguments = arguments
    }

    /// The English sentence.
    public var english: String { text { Self.english[$0] ?? $0 } }

    /// The sentence with each key's template from `template`. "%1$@" is the first argument and "%%" a percent sign.
    public func text(decimalSeparator: String = ".", template: (String) -> String) -> String {
        let values = arguments.map { argument -> String in
            switch argument {
            case .number(let n):
                n.replacingOccurrences(of: ".", with: decimalSeparator)
            case .list(let items, let separator):
                items.map { $0.text(decimalSeparator: decimalSeparator, template: template) }.joined(separator: template(separator))
            }
        }
        // Not String(format:), which can crash if a translation has the wrong placeholders.
        var out = "", rest = Substring(template(key))
        while let percent = rest.firstIndex(of: "%") {
            out += rest[..<percent]
            rest = rest[percent...]
            if rest.hasPrefix("%%") {
                out += "%"
                rest = rest.dropFirst(2)
            } else if let i = values.indices.first(where: { rest.hasPrefix("%\($0 + 1)$@") }) {
                out += values[i]
                rest = rest.dropFirst("%\(i + 1)$@".count)
            } else {
                out += "%"
                rest = rest.dropFirst()
            }
        }
        return out + rest
    }

    /// Every key with its English text.
    public static let english: [String: String] = [
        "advice.doMore": "Do more",
        "advice.keepSteady": "Keep it steady",
        "advice.doLess": "Do less",
        "advice.rest": "Rest today",
        "measure.hrv": "Heart rate variability",
        "measure.restingHR": "Resting heart rate",
        "measure.sleep": "Sleep",
        "measure.feel": "How you feel",
        "measure.inline.hrv": "heart rate variability",
        "measure.inline.restingHR": "resting heart rate",
        "measure.inline.sleep": "sleep",
        "list.comma": ", ",
        "list.or": " or ",
        "status.buildingBaseline": "Building your baseline",
        "status.notEnoughData": "Not enough data today",
        "reason.sick": "You marked yourself sick, sore or injured.",
        "reason.sleep": "You slept %1$@ h, %2$@%% of your %3$@ h target.",
        "reason.sleepQuality": "You slept %1$@ h, %2$@%% of your %3$@ h target. Sleep quality %4$@ of 100.",
        "reason.feel.great": "Your check-in says you feel great today.",
        "reason.feel.good": "Your check-in says you feel good today.",
        "reason.feel.okay": "Your check-in says you feel okay today.",
        "reason.feel.tired": "Your check-in says you feel tired today.",
        "reason.feel.rough": "Your check-in says you feel rough today.",
        "reason.hrv.noSpread": "Heart rate variability is %1$@ ms; your usual is %2$@ ms.",
        "reason.hrv.usual": "Heart rate variability is %1$@ ms, close to your usual %2$@ ms.",
        "reason.hrv.little.higher": "Heart rate variability is %1$@ ms, a little higher than your usual %2$@ ms.",
        "reason.hrv.little.lower": "Heart rate variability is %1$@ ms, a little lower than your usual %2$@ ms.",
        "reason.hrv.clearly.higher": "Heart rate variability is %1$@ ms, clearly higher than your usual %2$@ ms.",
        "reason.hrv.clearly.lower": "Heart rate variability is %1$@ ms, clearly lower than your usual %2$@ ms.",
        "reason.hrv.far.higher": "Heart rate variability is %1$@ ms, far higher than your usual %2$@ ms.",
        "reason.hrv.far.lower": "Heart rate variability is %1$@ ms, far lower than your usual %2$@ ms.",
        "reason.restingHR.noSpread": "Resting heart rate is %1$@ bpm; your usual is %2$@ bpm.",
        "reason.restingHR.usual": "Resting heart rate is %1$@ bpm, close to your usual %2$@ bpm.",
        "reason.restingHR.little.higher": "Resting heart rate is %1$@ bpm, a little higher than your usual %2$@ bpm.",
        "reason.restingHR.little.lower": "Resting heart rate is %1$@ bpm, a little lower than your usual %2$@ bpm.",
        "reason.restingHR.clearly.higher": "Resting heart rate is %1$@ bpm, clearly higher than your usual %2$@ bpm.",
        "reason.restingHR.clearly.lower": "Resting heart rate is %1$@ bpm, clearly lower than your usual %2$@ bpm.",
        "reason.restingHR.far.higher": "Resting heart rate is %1$@ bpm, far higher than your usual %2$@ bpm.",
        "reason.restingHR.far.lower": "Resting heart rate is %1$@ bpm, far lower than your usual %2$@ bpm.",
        "reason.load.activity.same": "Your activity over the last 7 days was about the same as usual.",
        "reason.load.activity.more": "Your activity over the last 7 days was %1$@%% more than usual.",
        "reason.load.activity.less": "Your activity over the last 7 days was %1$@%% less than usual.",
        "reason.load.strength.same": "Your strength training over the last 7 days was about the same as usual.",
        "reason.load.strength.more": "Your strength training over the last 7 days was %1$@%% more than usual.",
        "reason.load.strength.less": "Your strength training over the last 7 days was %1$@%% less than usual.",
        "note.missing": "Missing today: %1$@. Add a check-in, or wear your watch tonight.",
        "note.noHistory": "No training history yet, so this is based on recovery only.",
        "note.baseline": "Heart rate variability and resting heart rate count once there are 14 days of watch data (%1$@/14).",
        "note.absent": "No %1$@ today, so the other measures count more.",
        "widget.notEnoughData": "Not enough data",
        "widget.buildingBaseline.hint": "Do today's check-in and add last night's sleep. %1$@ of 14 days so far.",
        "widget.notEnoughData.hint": "Do today's check-in in Strain.",
    ]
}

extension Advice {
    public var text: CallText {
        switch self {
        case .doMore: CallText("advice.doMore")
        case .keepSteady: CallText("advice.keepSteady")
        case .doLess: CallText("advice.doLess")
        case .rest: CallText("advice.rest")
        }
    }
}

extension RecoveryKind {
    /// The part's name in keys, the same as the web version's.
    var keyName: String {
        switch self {
        case .hrv: "hrv"
        case .restingHR: "restingHR"
        case .sleep: "sleep"
        case .feel: "feel"
        }
    }

    public var text: CallText { CallText("measure.\(keyName)") }
}
