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
                    workouts(s)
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
                    case .workout(let w, let longest): WorkoutDetailView(workout: w, longest: longest)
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
                Button { detail = .workout(w, longest) } label: {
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
                        Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(CardButtonStyle())
                .accessibilityElement(children: .combine)
                .accessibilityHint("Shows details")
            }
        }
    }
}

enum TrendsDetail: Identifiable, Hashable {
    case metric(Metric), load, workout(WorkoutSummary, TimeInterval)
    var id: Self { self }
}
