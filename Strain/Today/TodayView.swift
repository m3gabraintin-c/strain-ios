import SwiftUI
import StrainCore

struct TodayView: View {
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sickDay) private var sickDay = ""
    @AppStorage(Prefs.sampleData) private var sampleData = false
    /// Strength load per day and first log day, supplied by the exercise log.
    var strength: StrengthInput = .none

    private var calendar: Calendar { .autoupdatingCurrent }
    private var today: Date { calendar.startOfDay(for: .now) }

    private var isSick: Binding<Bool> {
        Binding(get: { sickDay == calendar.dayKey() },
                set: { sickDay = $0 ? calendar.dayKey() : "" })
    }

    var body: some View {
        NavigationStack {
            List {
                if health.snapshot?.isSample == true { SampleBanner().listRowInsets(EdgeInsets()) }
                if let message = health.errorMessage {
                    Label(message, systemImage: "exclamationmark.octagon").foregroundStyle(.red)
                }
                Section {
                    if let snapshot = health.snapshot {
                        RecommendationCard(assessment: assess(snapshot))
                    } else if health.isLoading {
                        ProgressView("Reading Apple Health…")
                    }
                    Toggle(isOn: isSick) {
                        Label("I'm sick, sore or injured", systemImage: "cross.case")
                    }
                } footer: {
                    Text("Turns back off tomorrow.")
                }
                if let snapshot = health.snapshot {
                    let a = assess(snapshot)
                    Section("Recovery") {
                        LabeledContent("Recovery score") {
                            Text(a.recovery.map { "\(Int($0.rounded())) / 100" } ?? "—").bold()
                        }
                        ForEach(a.components, id: \.kind) { c in
                            LabeledContent(c.kind.rawValue, value: "\(Int(c.score.rounded())) / 100")
                        }
                        if let ratio = a.load.ratio {
                            LabeledContent("Load ratio", value: ratio.formatted(.number.precision(.fractionLength(2))) + "x")
                        }
                    }
                    Section("Against your 28-day baseline") {
                        metricRow(snapshot, "Sleep last night", \.sleepHours, 1, "h", what: "sleep",
                                  extra: "target \(formatted(sleepTarget, 1, "h"))")
                        metricRow(snapshot, "Resting heart rate", \.restingHR, 0, "bpm", what: "resting heart rate")
                        metricRow(snapshot, "HRV (SDNN)", \.hrvMs, 0, "ms", what: "HRV")
                        metricRow(snapshot, "Active energy so far", \.activeEnergyKcal, 0, "kcal", what: "active energy")
                    }
                }
                Section {
                    NavigationLink("How this works") { HowItWorksView() }
                }
            }
            .navigationTitle("Today")
            .refreshable { await health.refresh(useSampleData: sampleData) }
        }
    }

    private func assess(_ snapshot: HealthSnapshot) -> Assessment {
        let days = strength.merged(into: snapshot.days, calendar: calendar)
        return RecommendationEngine(calendar: calendar, sleepTargetHours: sleepTarget)
            .assess(today: .now, days: days, firstLogDay: strength.firstLogDay, sickOrInjured: isSick.wrappedValue)
    }

    @ViewBuilder
    private func metricRow(_ s: HealthSnapshot, _ title: String, _ kp: KeyPath<DayMetrics, Double?>,
                           _ digits: Int, _ unit: String, what: String, extra: String? = nil) -> some View {
        if !s.hasAny(kp) {
            VStack(alignment: .leading) {
                Text(title).font(.headline)
                NoDataHelp(what: what)
            }
        } else {
            let todayValue = s.days[today]?[keyPath: kp]
            let base = (1...28).compactMap { s.days[calendar.date(byAdding: .day, value: -$0, to: today)!]?[keyPath: kp] }
            let mean = base.isEmpty ? nil : base.reduce(0, +) / Double(base.count)
            VStack(alignment: .leading, spacing: 2) {
                LabeledContent(title) {
                    Text(todayValue == nil ? "No data today" : formatted(todayValue, digits, unit)).bold()
                }
                Text(["28-day average \(formatted(mean, digits, unit))", extra].compactMap { $0 }.joined(separator: " · "))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

struct RecommendationCard: View {
    let assessment: Assessment

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            switch assessment.status {
            case .recommendation(let advice):
                Label(advice.rawValue, systemImage: advice.symbol)
                    .font(.largeTitle.bold())
                    .foregroundStyle(advice.tint)
                    .accessibilityLabel("Recommendation: \(advice.rawValue)")
            case .buildingBaseline(let days):
                Label("Building your baseline (\(days)/14 days)", systemImage: "hourglass")
                    .font(.title2.bold())
                Text("Strain needs 14 of the previous 28 days with at least two of sleep, resting heart rate and HRV before it recommends anything.")
                    .font(.subheadline).foregroundStyle(.secondary)
            case .notEnoughData:
                Label("Not enough data today", systemImage: "questionmark.circle")
                    .font(.title2.bold())
            }
            ForEach(assessment.reasons, id: \.self) { reason in
                Label(reason, systemImage: "chevron.right.circle")
                    .font(.subheadline)
            }
            ForEach(assessment.notes, id: \.self) { note in
                Label(note, systemImage: "info.circle")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 6)
    }
}

/// Strength log input for the engine. Built from SwiftData sessions.
struct StrengthInput {
    var loadByDay: [Date: Double]
    var firstLogDay: Date?
    static let none = StrengthInput(loadByDay: [:], firstLogDay: nil)

    func merged(into days: [Date: DayMetrics], calendar: Calendar) -> [DayMetrics] {
        var all = days
        for (day, load) in loadByDay {
            all[day, default: DayMetrics(day: day)].strengthLoad = load
        }
        return Array(all.values)
    }
}
