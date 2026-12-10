import Charts
import SwiftUI
import StrainCore

struct TrendsView: View {
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    var strength: StrengthInput = .none
    @State private var range = 28
    @State private var detail: TrendsDetail?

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

                if let s = snapshot {
                    let dates = rangeDays
                    ForEach([Metric.sleep, .restingHR, .hrv, .heartRate, .energy]) { m in
                        chart(m, dates.compactMap { d in s.days[d]?[keyPath: m.keyPath].map { (d, $0) } })
                    }
                    loadChart(s, dates)
                } else if health.isLoading {
                    Card { ProgressView("Reading Apple Health…").frame(maxWidth: .infinity) }
                }
            }
            .navigationTitle("Trends")
            .refreshable { await health.refresh(useSampleData: sampleData) }
            .sheet(item: $detail) { d in
                if let s = snapshot {
                    switch d {
                    case .metric(let m): MetricDetailView(metric: m, snapshot: s, sleepTarget: sleepTarget, range: range)
                    case .load: LoadDetailView(snapshot: s, strength: strength, range: range)
                    }
                }
            }
        }
    }

    /// Apple Health plus typed sleep from check-ins.
    private var snapshot: HealthSnapshot? {
        guard let s = health.snapshot ?? (health.isLoading ? nil : .empty) else { return nil }
        return strength.applied(to: s)
    }

    private var rangeDays: [Date] {
        let today = calendar.startOfDay(for: .now)
        return (0..<range).reversed().map { calendar.date(byAdding: .day, value: -$0, to: today)! }
    }

    /// Tappable header that opens a detail sheet.
    private func header(_ d: TrendsDetail, _ header: CardHeader) -> some View {
        Button { detail = d } label: { header.contentShape(.rect) }
            .buttonStyle(CardButtonStyle())
            .accessibilityHint("Shows details")
    }

    @ViewBuilder
    private func chart(_ m: Metric, _ values: [(Date, Double)]) -> some View {
        let baseline = Baseline(values.map(\.1))
        Card {
            header(.metric(m), CardHeader(title: m.title, symbol: m.symbol, color: m.color,
                                          trailing: baseline.map { "avg \(m.format($0.mean))" }, showsChevron: true))
            if values.isEmpty {
                NoDataHelp(what: m.what)
            } else {
                Sparkline(points: values, color: m.color, bars: m.bars, showAxes: true,
                          band: m.bars ? nil : baseline, format: m.format)
                    .frame(height: 170)
                    .accessibilityLabel(m.title)
                    .accessibilityValue("Average \(formatted(baseline?.mean, m.digits, m.unit)) over \(values.count) days with data")
                Caption((m.bars ? "" : "Shaded band: your usual range · ") + "Tap a day for its value")
            }
        }
    }

    @ViewBuilder
    private func loadChart(_ s: HealthSnapshot, _ dates: [Date]) -> some View {
        let points = loadPoints(s, strength, dates: dates, calendar: calendar)
        Card {
            header(.load, CardHeader(title: "Load ratio", symbol: "gauge.with.needle.fill", color: Theme.load, showsChevron: true))
            if points.isEmpty {
                Caption("No load ratio yet. It needs active energy data or 14 days of strength log history.")
            } else {
                LoadRatioChart(points: points, height: 190)
                Caption("Higher of activity and strength ratio, from complete days before each date. Tap a day for its value.")
            }
        }
    }
}

enum TrendsDetail: Identifiable, Hashable {
    case metric(Metric), load
    var id: Self { self }
}
