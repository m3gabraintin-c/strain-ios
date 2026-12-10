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
            CardPage {
                if health.snapshot?.isSample == true { SampleBanner() }
                Picker("Range", selection: $range) {
                    Text("7 days").tag(7)
                    Text("28 days").tag(28)
                    Text("90 days").tag(90)
                }
                .pickerStyle(.segmented)

                if let s = health.snapshot {
                    let dates = rangeDays
                    chart("Sleep", "moon.zzz.fill", Theme.sleep, "h", 1, dates.map { ($0, s.days[$0]?.sleepHours) }, what: "sleep")
                    chart("Resting heart rate", "heart.fill", Theme.heart, "bpm", 0, dates.map { ($0, s.days[$0]?.restingHR) }, what: "resting heart rate")
                    chart("HRV (SDNN)", "waveform.path.ecg", Theme.hrv, "ms", 0, dates.map { ($0, s.days[$0]?.hrvMs) }, what: "HRV")
                    chart("Heart rate (daily average)", "heart.text.square.fill", Theme.heart, "bpm", 0, dates.map { ($0, s.days[$0]?.heartRate) }, what: "heart rate")
                    chart("Active energy", "flame.fill", Theme.energy, "kcal", 0, dates.map { ($0, s.days[$0]?.activeEnergyKcal) }, what: "active energy", bars: true)
                    loadChart(s, dates)
                    workouts(s)
                } else if health.isLoading {
                    Card { ProgressView("Reading Apple Health…").frame(maxWidth: .infinity) }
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
    private func chart(_ title: String, _ symbol: String, _ color: Color, _ unit: String, _ digits: Int,
                       _ points: [(Date, Double?)], what: String, bars: Bool = false) -> some View {
        let values = points.compactMap { p in p.1.map { (p.0, $0) } }
        let baseline = Baseline(values.map(\.1))
        Card {
            CardHeader(title: title, symbol: symbol, color: color,
                       trailing: baseline.map { "avg \(formatted($0.mean, digits, unit))" })
            if values.isEmpty {
                NoDataHelp(what: what)
            } else {
                Sparkline(points: values, color: color, bars: bars, showAxes: true, band: bars ? nil : baseline)
                    .frame(height: 170)
                    .accessibilityLabel(title)
                    .accessibilityValue("Average \(formatted(baseline?.mean, digits, unit)) over \(values.count) days with data")
                Caption(bars ? "\(values.count) days with data"
                             : "Shaded band: your usual range · \(values.count) days with data")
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
        Card {
            CardHeader(title: "Load ratio", symbol: "gauge.with.needle.fill", color: Theme.load)
            if points.isEmpty {
                Caption("No load ratio yet. It needs active energy data or 14 days of strength log history.")
            } else if let first = points.first?.0, let last = points.last?.0 {
                let top = max(2.0, (points.map(\.1).max() ?? 0) + 0.1)
                Chart {
                    zone(first, last, 0, 1.3, Theme.good)
                    zone(first, last, 1.3, 1.5, Theme.okay)
                    zone(first, last, 1.5, top, Theme.low)
                    ForEach(points, id: \.0) { day, ratio in
                        LineMark(x: .value("Day", day, unit: .day), y: .value("Load ratio", ratio))
                            .foregroundStyle(Theme.load)
                            .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
                            .interpolationMethod(.monotone)
                    }
                }
                .chartYScale(domain: 0...top)
                .frame(height: 170)
                .accessibilityLabel("Load ratio")
                HStack(spacing: 12) {
                    legend("Balanced", Theme.good)
                    legend("Above 1.3", Theme.okay)
                    legend("Above 1.5", Theme.low)
                }
                Caption("Higher of activity and strength ratio, from complete days before each date.")
            }
        }
    }

    private func zone(_ from: Date, _ to: Date, _ low: Double, _ high: Double, _ color: Color) -> some ChartContent {
        RectangleMark(xStart: .value("Start", from, unit: .day), xEnd: .value("End", to, unit: .day),
                      yStart: .value("Low", low), yEnd: .value("High", high))
            .foregroundStyle(color.opacity(0.12))
    }

    private func legend(_ text: String, _ color: Color) -> some View {
        Label { Text(text) } icon: { Circle().fill(color).frame(width: 8, height: 8) }
            .font(.caption2)
            .foregroundStyle(.secondary)
    }

    @ViewBuilder
    private func workouts(_ s: HealthSnapshot) -> some View {
        let start = rangeDays.first ?? .now
        let list = s.workouts.filter { $0.start >= start }
        let longest = list.map(\.duration).max() ?? 1
        Card {
            CardHeader(title: "Apple Watch workouts", symbol: "figure.mixed.cardio", color: Theme.recovery,
                       trailing: list.isEmpty ? nil : "\(list.count) in range")
            if s.workouts.isEmpty {
                NoDataHelp(what: "workouts")
            } else if list.isEmpty {
                Caption("No workouts in this range.")
            }
            ForEach(list) { w in
                HStack(spacing: 12) {
                    IconChip(symbol: workoutSymbol(w.name), color: Theme.recovery, size: 36)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(w.name).font(.subheadline.weight(.semibold))
                        // Bar length shows duration relative to the longest workout in range.
                        GeometryReader { g in
                            Capsule().fill(Theme.recovery.opacity(0.7))
                                .frame(width: max(6, g.size.width * w.duration / longest))
                        }
                        .frame(height: 5)
                        .accessibilityHidden(true)
                        Caption([w.start.formatted(date: .abbreviated, time: .shortened),
                                 Duration.seconds(w.duration).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated)),
                                 w.energyKcal.map { formatted($0, 0, "kcal") }].compactMap { $0 }.joined(separator: " · "))
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
