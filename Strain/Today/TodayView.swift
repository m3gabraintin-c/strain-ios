import SwiftUI
import StrainCore

struct TodayView: View {
    @Environment(HealthModel.self) private var health
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sickDay) private var sickDay = ""
    @AppStorage(Prefs.sampleData) private var sampleData = false
    /// Strength load per day and first log day, supplied by the exercise log.
    var strength: StrengthInput = .none
    @State private var detail: TodayDetail?

    private var calendar: Calendar { .autoupdatingCurrent }
    private var today: Date { calendar.startOfDay(for: .now) }

    private var isSick: Binding<Bool> {
        Binding(get: { sickDay == calendar.dayKey() },
                set: { sickDay = $0 ? calendar.dayKey() : "" })
    }

    var body: some View {
        NavigationStack {
            CardPage {
                if health.snapshot?.isSample == true { SampleBanner() }
                if let message = health.errorMessage {
                    Card { Label(message, systemImage: "exclamationmark.octagon").foregroundStyle(Theme.low) }
                }
                if let snapshot = health.snapshot {
                    let a = assess(snapshot)
                    open(.recovery) { RecommendationCard(assessment: a, tappable: true) }
                    sickCard
                    open(.recovery) { ComponentRings(components: a.components, tappable: true) }
                    open(.load) { LoadCard(load: a.load, tappable: true) }
                    metricGrid(snapshot)
                } else {
                    if health.isLoading {
                        Card { ProgressView("Reading Apple Health…").frame(maxWidth: .infinity) }
                    }
                    sickCard
                }
                NavigationLink { HowItWorksView() } label: {
                    Card {
                        HStack {
                            CardHeader(title: "How this works", symbol: "questionmark.circle.fill", color: .secondary)
                            Image(systemName: "chevron.right").foregroundStyle(.tertiary)
                        }
                    }
                }
                .buttonStyle(.plain)
            }
            .navigationTitle("Today")
            .refreshable { await health.refresh(useSampleData: sampleData) }
            .sheet(item: $detail) { d in
                if let s = health.snapshot {
                    switch d {
                    case .metric(let m): MetricDetailView(metric: m, snapshot: s, sleepTarget: sleepTarget, range: 28)
                    case .recovery: RecoveryDetailView(assessment: assess(s), sleepTarget: sleepTarget)
                    case .load: LoadDetailView(snapshot: s, strength: strength)
                    }
                }
            }
        }
    }

    /// Makes a card tappable; it opens the given detail sheet.
    private func open<Label: View>(_ d: TodayDetail, @ViewBuilder _ label: () -> Label) -> some View {
        Button { detail = d } label: { label() }
            .buttonStyle(CardButtonStyle())
            .accessibilityHint("Shows details")
    }

    private var sickCard: some View {
        Card {
            Toggle(isOn: isSick) {
                Label("I'm sick, sore or injured", systemImage: "cross.case.fill")
            }
            .tint(Theme.rest)
            Caption("Turns back off tomorrow.")
        }
    }

    private func assess(_ snapshot: HealthSnapshot) -> Assessment {
        let days = strength.merged(into: snapshot.days, calendar: calendar)
        return RecommendationEngine(calendar: calendar, sleepTargetHours: sleepTarget)
            .assess(today: .now, days: days, firstLogDay: strength.firstLogDay, sickOrInjured: isSick.wrappedValue)
    }

    @ViewBuilder
    private func metricGrid(_ s: HealthSnapshot) -> some View {
        let card = { (m: Metric) in
            open(.metric(m)) {
                // Today's energy is a partial day, so it gets no above/below judgement.
                MetricCard(snapshot: s, metric: m, extra: m == .sleep ? "target \(formatted(sleepTarget, 1, "h"))" : nil,
                           partialToday: m == .energy)
            }
        }
        if typeSize.isAccessibilitySize {
            card(.sleep); card(.restingHR); card(.hrv); card(.energy)
        } else {
            // Grid keeps both cards in a row the same height.
            Grid(horizontalSpacing: 16, verticalSpacing: 16) {
                GridRow { card(.sleep); card(.restingHR) }
                GridRow { card(.hrv); card(.energy) }
            }
        }
    }
}

enum TodayDetail: Identifiable, Hashable {
    case metric(Metric), recovery, load
    var id: Self { self }
}

/// Hero: one big ring with the advice in the middle, then the two biggest reasons.
struct RecommendationCard: View {
    let assessment: Assessment
    var tappable = false
    @ScaledMetric(relativeTo: .title) private var ringSize: CGFloat = 200

    var body: some View {
        Card(padding: 20) {
            ring
                .frame(width: min(ringSize, 320), height: min(ringSize, 320))
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(accessibilityText)
            if case .buildingBaseline = assessment.status {
                Text("Strain needs 14 of the previous 28 days with at least two of sleep, resting heart rate and HRV before it recommends anything.")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            ForEach(assessment.reasons, id: \.self) { reason in
                Label(reason, systemImage: "arrow.turn.down.right")
                    .font(.subheadline)
            }
            ForEach(assessment.notes, id: \.self) { note in
                Label(note, systemImage: "info.circle")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if tappable {
                HStack(spacing: 4) {
                    Text("See breakdown")
                    Image(systemName: "chevron.right")
                }
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .accessibilityHidden(true)
            }
        }
    }

    @ViewBuilder private var ring: some View {
        switch assessment.status {
        case .recommendation(let advice):
            let color = advice == .rest ? Theme.rest : assessment.recovery.map(Theme.band) ?? advice.tint
            Ring(progress: assessment.recovery.map { $0 / 100 } ?? 1, color: color, lineWidth: 18) {
                centerText(symbol: advice.symbol, title: advice.rawValue, color: advice.tint,
                           detail: assessment.recovery.map { "Recovery \(Int($0.rounded()))" })
            }
        case .buildingBaseline(let days):
            Ring(progress: Double(days) / 14, color: Theme.sleep, lineWidth: 18) {
                centerText(symbol: "hourglass", title: "Building your baseline", color: Theme.sleep,
                           detail: "\(days)/14 days")
            }
        case .notEnoughData:
            Ring(progress: nil, color: .secondary, lineWidth: 18) {
                centerText(symbol: "questionmark.circle", title: "Not enough data today", color: .secondary, detail: nil)
            }
        }
    }

    private func centerText(symbol: String, title: String, color: Color, detail: String?) -> some View {
        VStack(spacing: 4) {
            Image(systemName: symbol).font(.title).foregroundStyle(color)
            Text(title).font(.title2.bold()).multilineTextAlignment(.center)
            if let detail { Caption(detail) }
        }
        .lineLimit(2)
        .minimumScaleFactor(0.6)
        .padding(28)
    }

    private var accessibilityText: String {
        switch assessment.status {
        case .recommendation(let advice):
            "Recommendation: \(advice.rawValue)" + (assessment.recovery.map { ". Recovery \(Int($0.rounded())) out of 100" } ?? "")
        case .buildingBaseline(let days): "Building your baseline (\(days)/14 days)"
        case .notEnoughData: "Not enough data today"
        }
    }
}

/// Three small rings: HRV, resting HR and sleep, each scored 0–100.
struct ComponentRings: View {
    let components: [ComponentScore]
    var tappable = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Card {
            CardHeader(title: "Recovery", symbol: "bolt.heart.fill", color: Theme.recovery, showsChevron: tappable)
            let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 16)) : AnyLayout(HStackLayout(alignment: .top))
            layout {
                ForEach(RecoveryKind.allCases, id: \.self) { kind in
                    let c = components.first { $0.kind == kind }
                    VStack(spacing: 6) {
                        Ring(progress: c.map { $0.score / 100 }, color: kind.color, lineWidth: 8) {
                            Image(systemName: kind.symbol).font(.title3).foregroundStyle(kind.color)
                        }
                        .frame(width: 72, height: 72)
                        Text(kind.shortName).font(.caption.weight(.semibold))
                        Caption(c.map { scoreWord($0.score) } ?? "No data")
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(c.map { "\(kind.rawValue): \(scoreWord($0.score)), \(Int($0.score.rounded())) out of 100" }
                                        ?? "\(kind.rawValue): no data today")
                }
            }
        }
    }

    private func scoreWord(_ s: Double) -> String {
        (s >= 67 ? "Strong" : s >= 34 ? "Fair" : "Low") + " · \(Int(s.rounded()))"
    }
}

/// Load ratio as a zoned half gauge.
struct LoadCard: View {
    let load: LoadResult
    var tappable = false

    var body: some View {
        Card {
            CardHeader(title: "Training load", symbol: "flame.fill", color: Theme.load,
                       trailing: "last 7 days vs 4 weeks", showsChevron: tappable)
            if let ratio = load.ratio {
                let state = LoadGauge.state(ratio)
                LoadGauge(ratio: ratio)
                    .frame(maxWidth: 240)
                    .frame(maxWidth: .infinity)
                Label(state.text, systemImage: state.symbol)
                    .font(.headline)
                    .foregroundStyle(state.color)
                    .frame(maxWidth: .infinity)
                Caption("\(ratio.formatted(.number.precision(.fractionLength(2))))× usual · from \(source)")
                    .frame(maxWidth: .infinity)
            } else {
                Label("No load data yet", systemImage: "circle.dashed").font(.headline)
                Caption("Needs active energy data or 14 days of strength log history.")
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var source: String {
        guard let s = load.strengthRatio else { return "activity" }
        guard let a = load.activityRatio else { return "strength log" }
        return s > a ? "strength log" : "activity"
    }
}

/// Last 14 days as a sparkline with the usual range shaded; numbers small underneath.
struct MetricCard: View {
    let snapshot: HealthSnapshot
    let metric: Metric
    var extra: String? = nil
    var partialToday = false

    private var keyPath: KeyPath<DayMetrics, Double?> { metric.keyPath }
    private var color: Color { metric.color }
    private var bars: Bool { metric.bars }

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let today = calendar.startOfDay(for: .now)
        let value = snapshot.days[today]?[keyPath: keyPath]
        let baseline = Baseline((1...28).compactMap {
            snapshot.days[calendar.date(byAdding: .day, value: -$0, to: today)!]?[keyPath: keyPath]
        })
        let points = (0..<14).reversed().compactMap { i -> (Date, Double)? in
            let d = calendar.date(byAdding: .day, value: -i, to: today)!
            return snapshot.days[d]?[keyPath: keyPath].map { (d, $0) }
        }
        Card {
            CardHeader(title: metric.shortTitle, symbol: metric.symbol, color: color, showsChevron: true)
                .lineLimit(1)
            if !snapshot.hasAny(keyPath) {
                NoDataHelp(what: metric.what)
            } else {
                Sparkline(points: points, color: color, bars: bars, band: bars ? nil : baseline)
                    .frame(height: 56)
                    .accessibilityHidden(true)
                if let value {
                    if partialToday {
                        Label("So far today", systemImage: "clock").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    } else if let baseline {
                        DeltaChip(direction: baseline.direction(of: value), polarity: metric.polarity)
                    }
                } else {
                    Label("No data today", systemImage: "minus.circle").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                }
                Caption([value.map(metric.format),
                         baseline.map { "usual \(metric.format($0.mean))" }, extra]
                    .compactMap { $0 }.joined(separator: " · "))
            }
            Spacer(minLength: 0)
        }
        .frame(maxHeight: .infinity)
        .accessibilityElement(children: .combine)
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
