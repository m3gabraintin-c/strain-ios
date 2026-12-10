import Charts
import SwiftUI
import StrainCore

struct TrendsView: View {
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sampleData) private var sampleData = false
    var strength: StrengthInput = .none
    @State private var range = 28

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        NavigationStack {
            List {
                if health.snapshot?.isSample == true { SampleBanner().listRowInsets(EdgeInsets()) }
                Picker("Range", selection: $range) {
                    Text("7 days").tag(7)
                    Text("28 days").tag(28)
                    Text("90 days").tag(90)
                }
                .pickerStyle(.segmented)

                if let s = health.snapshot {
                    let dates = rangeDays
                    chart("Sleep", "h", 1, dates.map { ($0, s.days[$0]?.sleepHours) }, what: "sleep")
                    chart("Heart rate (daily average)", "bpm", 0, dates.map { ($0, s.days[$0]?.heartRate) }, what: "heart rate")
                    chart("Resting heart rate", "bpm", 0, dates.map { ($0, s.days[$0]?.restingHR) }, what: "resting heart rate")
                    chart("HRV (SDNN)", "ms", 0, dates.map { ($0, s.days[$0]?.hrvMs) }, what: "HRV")
                    chart("Active energy", "kcal", 0, dates.map { ($0, s.days[$0]?.activeEnergyKcal) }, what: "active energy", bars: true)
                    loadChart(s, dates)
                    workouts(s)
                } else if health.isLoading {
                    ProgressView("Reading Apple Health…")
                }
            }
            .navigationTitle("Trends")
            .refreshable { await health.refresh(useSampleData: sampleData) }
        }
    }

    private var rangeDays: [Date] {
        let today = calendar.startOfDay(for: .now)
        return (0..<range).reversed().map { calendar.date(byAdding: .day, value: -$0, to: today)! }
    }

    @ViewBuilder
    private func chart(_ title: String, _ unit: String, _ digits: Int, _ points: [(Date, Double?)],
                       what: String, bars: Bool = false) -> some View {
        let values = points.compactMap { p in p.1.map { (p.0, $0) } }
        Section(title) {
            if values.isEmpty {
                NoDataHelp(what: what)
            } else {
                let avg = values.map(\.1).reduce(0, +) / Double(values.count)
                Chart(values, id: \.0) { day, value in
                    if bars {
                        BarMark(x: .value("Day", day, unit: .day), y: .value(title, value))
                    } else {
                        LineMark(x: .value("Day", day, unit: .day), y: .value(title, value))
                        PointMark(x: .value("Day", day, unit: .day), y: .value(title, value)).symbolSize(range > 28 ? 8 : 24)
                    }
                }
                .chartYScale(domain: .automatic(includesZero: bars))
                .foregroundStyle(Color.accentColor)
                .frame(minHeight: 160)
                .accessibilityLabel(title)
                Text("Average \(formatted(avg, digits, unit)) over \(values.count) days with data")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func loadChart(_ s: HealthSnapshot, _ dates: [Date]) -> some View {
        let engine = RecommendationEngine(calendar: calendar)
        let all = strength.merged(into: s.days, calendar: calendar)
        let points = dates.compactMap { d in
            engine.loadResult(endingBefore: d, days: all, firstLogDay: strength.firstLogDay).ratio.map { (d, $0) }
        }
        Section {
            if points.isEmpty {
                Text("No load ratio yet. It needs active energy data or 14 days of strength log history.")
                    .font(.footnote).foregroundStyle(.secondary)
            } else {
                Chart {
                    ForEach(points, id: \.0) { day, ratio in
                        LineMark(x: .value("Day", day, unit: .day), y: .value("Load ratio", ratio))
                    }
                    RuleMark(y: .value("Drop one level", 1.3))
                        .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 3]))
                        .annotation(position: .top, alignment: .leading) { Text("1.3").font(.caption2) }
                    RuleMark(y: .value("Always do less", 1.5))
                        .lineStyle(StrokeStyle(lineWidth: 1, dash: [1, 3]))
                        .annotation(position: .top, alignment: .leading) { Text("1.5").font(.caption2) }
                }
                .foregroundStyle(Color.accentColor)
                .frame(minHeight: 160)
                .accessibilityLabel("Load ratio")
            }
        } header: {
            Text("Load ratio")
        } footer: {
            Text("Higher of activity and strength ratio, from complete days before each date. Dashed lines mark 1.3 and 1.5.")
        }
    }

    @ViewBuilder
    private func workouts(_ s: HealthSnapshot) -> some View {
        let start = rangeDays.first ?? .now
        let list = s.workouts.filter { $0.start >= start }
        Section("Apple Watch workouts") {
            if s.workouts.isEmpty {
                NoDataHelp(what: "workouts")
            } else if list.isEmpty {
                Text("No workouts in this range.").foregroundStyle(.secondary)
            }
            ForEach(list) { w in
                VStack(alignment: .leading, spacing: 2) {
                    Text(w.name).font(.headline)
                    Text([w.start.formatted(date: .abbreviated, time: .shortened),
                          Duration.seconds(w.duration).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated)),
                          w.energyKcal.map { formatted($0, 0, "kcal") }].compactMap { $0 }.joined(separator: " · "))
                        .font(.footnote).foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
