import SwiftUI
import StrainCore

extension SleepStage {
    var color: Color {
        switch self {
        case .deep: Color(red: 0.30, green: 0.27, blue: 0.85)
        case .rem: Theme.hrv
        case .core: Theme.sleep
        case .unspecified: Theme.sleep.opacity(0.5)
        case .awake: Theme.energy
        }
    }
    /// What each stage does, in a sentence, for the legend.
    var about: String {
        switch self {
        case .deep: "Physical recovery and repair."
        case .rem: "Dreaming; memory, learning and mood."
        case .core: "Light sleep, most of the night."
        case .unspecified: "Asleep, stage not recorded."
        case .awake: "Awake between sleep."
        }
    }
}

/// One night's stage breakdown and quality score, with buttons to step through earlier nights.
struct SleepNightCard: View {
    let nights: [Date: SleepNight]
    let sleepTarget: Double
    @State private var shown: Date?

    var body: some View {
        let days = nights.keys.sorted()
        if let day = shown.flatMap({ nights[$0] != nil ? $0 : nil }) ?? days.last, let night = nights[day] {
            let q = SleepQuality.assess(night, targetHours: sleepTarget)
            let i = days.firstIndex(of: day) ?? 0
            Card {
                HStack {
                    CardHeader(title: title(day), symbol: "bed.double.fill", color: Theme.sleep)
                    Button("Earlier night", systemImage: "chevron.left") { shown = days[i - 1] }
                        .disabled(i == 0)
                    Button("Later night", systemImage: "chevron.right") { shown = days[i + 1] }
                        .disabled(i == days.count - 1)
                }
                .labelStyle(.iconOnly)
                .buttonStyle(.bordered)
                .buttonBorderShape(.circle)

                HStack(spacing: 16) {
                    Ring(progress: q.score / 100, color: band(q.score), lineWidth: 9) {
                        VStack(spacing: 0) {
                            Text("\(Int(q.score.rounded()))").font(.title2.bold()).monospacedDigit()
                            Text(q.word).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                        }
                    }
                    .frame(width: 84, height: 84)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(hoursText(night.asleepHours) + " asleep").font(.headline)
                        Caption("\(night.start.formatted(date: .omitted, time: .shortened)) – \(night.end.formatted(date: .omitted, time: .shortened))")
                        Text(q.feeling).font(.subheadline)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Sleep quality \(Int(q.score.rounded())) of 100, \(q.word). \(hoursText(night.asleepHours)) asleep. \(q.feeling)")

                StageBar(night: night)
                ForEach(SleepStage.allCases.filter { night.hours($0) > 0 }, id: \.self) { stage in
                    StageRow(stage: stage, hours: night.hours(stage),
                             share: stage.isAsleep ? night.hours(stage) / max(night.asleepHours, 0.01) : nil)
                }
                ForEach(q.notes, id: \.self) { note in
                    Label(note, systemImage: "info.circle").font(.footnote).foregroundStyle(.secondary)
                }
                DisclosureGroup("How the score works") {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(q.parts, id: \.name) { p in
                            HStack(alignment: .firstTextBaseline) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(p.name).font(.subheadline.weight(.semibold))
                                    Caption(p.detail)
                                }
                                Spacer()
                                Text("\(Int(p.score.rounded()))").monospacedDigit().font(.subheadline.bold())
                            }
                            .accessibilityElement(children: .combine)
                        }
                        Caption(rulesText(q))
                    }
                    .padding(.top, 6)
                }
                .font(.subheadline)
            }
        } else {
            Card {
                CardHeader(title: "Sleep stages", symbol: "bed.double.fill", color: Theme.sleep)
                Caption("No sleep in Apple Health yet. Wear your Apple Watch to bed, or use the Sleep feature in the Health app, and the breakdown shows up here.")
            }
        }
    }

    private func title(_ day: Date) -> String {
        Calendar.autoupdatingCurrent.isDateInToday(day) ? "Last night" : "Night ending " + day.formatted(.dateTime.weekday(.abbreviated).day().month())
    }
    private func band(_ score: Double) -> Color { score >= 67 ? Theme.good : score >= 34 ? Theme.okay : Theme.low }
    private func rulesText(_ q: SleepQuality) -> String {
        let r = SleepQualityRules()
        let pct = { (x: Double) in "\(Int((x * 100).rounded()))%" }
        return q.usesStages
            ? "Duration \(pct(r.durationWeight)), deep sleep \(pct(r.deepWeight)), REM \(pct(r.remWeight)) and unbroken sleep \(pct(r.continuityWeight)). Deep and REM score 100 at or above the low end of their typical share and fall in a straight line to 0 below it. Unbroken sleep scores 100 when at least \(pct(r.goodEfficiency)) of the night is asleep, 0 at \(pct(r.poorEfficiency)). Typical ranges vary from person to person. This score doesn't change your recovery score, which uses duration."
            : "Without stages, only duration counts: asleep hours ÷ your sleep target. With an Apple Watch worn to bed, deep sleep, REM and time awake count too."
    }
}

/// Horizontal bar: one segment per stage, widths proportional to time.
struct StageBar: View {
    let night: SleepNight
    var body: some View {
        let stages = SleepStage.allCases.filter { night.hours($0) > 0 }
        let total = stages.reduce(0) { $0 + night.hours($1) }
        GeometryReader { g in
            HStack(spacing: 2) {
                ForEach(stages, id: \.self) { s in
                    Rectangle().fill(s.color).frame(width: max(2, (g.size.width - CGFloat(stages.count - 1) * 2) * night.hours(s) / total))
                }
            }
            .clipShape(.capsule)
        }
        .frame(height: 14)
        .accessibilityHidden(true)   // the rows below say the same in words
    }
}

struct StageRow: View {
    let stage: SleepStage
    let hours: Double
    let share: Double?
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Circle().fill(stage.color).frame(width: 10, height: 10).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(stage.name).font(.subheadline.weight(.semibold))
                Caption(stage.about)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 1) {
                Text(hoursText(hours)).font(.subheadline).monospacedDigit()
                if let share { Caption("\(Int((share * 100).rounded()))%") }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// "7 h 24 min", "45 min".
func hoursText(_ h: Double) -> String {
    Duration.seconds(h * 3600).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated))
}
