import Charts
import SwiftUI
import StrainCore

/// The Health metrics Strain charts, with everything a chart or detail sheet needs.
enum Metric: String, Identifiable, CaseIterable {
    case sleep, restingHR, hrv, heartRate, energy
    var id: Self { self }

    var title: String {
        switch self {
        case .sleep: "Sleep"
        case .restingHR: "Resting heart rate"
        case .hrv: "Heart rate variability"
        case .heartRate: "Heart rate (daily average)"
        case .energy: "Active energy"
        }
    }
    var shortTitle: String {
        switch self {
        case .sleep: "Sleep"
        case .restingHR: "Resting HR"
        case .hrv: "HRV"
        case .heartRate: "Heart rate"
        case .energy: "Energy"
        }
    }
    var symbol: String {
        switch self {
        case .sleep: "moon.zzz.fill"
        case .restingHR: "heart.fill"
        case .hrv: "waveform.path.ecg"
        case .heartRate: "heart.text.square.fill"
        case .energy: "flame.fill"
        }
    }
    var color: Color {
        switch self {
        case .sleep: Theme.sleep
        case .restingHR, .heartRate: Theme.heart
        case .hrv: Theme.hrv
        case .energy: Theme.energy
        }
    }
    var keyPath: KeyPath<DayMetrics, Double?> {
        switch self {
        case .sleep: \.sleepHours
        case .restingHR: \.restingHR
        case .hrv: \.hrvMs
        case .heartRate: \.heartRate
        case .energy: \.activeEnergyKcal
        }
    }
    var digits: Int { self == .sleep ? 1 : 0 }
    var unit: String {
        switch self {
        case .sleep: "h"
        case .restingHR, .heartRate: "bpm"
        case .hrv: "ms"
        case .energy: "kcal"
        }
    }
    /// Used in the "No data found" help.
    var what: String {
        switch self {
        case .sleep: "sleep"
        case .restingHR: "resting heart rate"
        case .hrv: "heart rate variability"
        case .heartRate: "heart rate"
        case .energy: "active energy"
        }
    }
    var polarity: Polarity {
        switch self {
        case .sleep, .hrv: .higherBetter
        case .restingHR: .lowerBetter
        case .heartRate, .energy: .neutral
        }
    }
    var bars: Bool { self == .energy }
    var about: String {
        switch self {
        case .sleep: "Asleep time only (core, deep, REM and unspecified asleep), not time in bed. Overlapping records from iPhone and Apple Watch are merged, and each night counts for the day you wake up. Nights with nothing in Apple Health use the hours you type in a check-in. Sleep is 30% of recovery. On nights with sleep stages, the sleep quality score above counts (duration is 40% of it); otherwise hours ÷ your sleep target × 100."
        case .restingHR: "Apple Watch's daily resting heart rate. Lower than your usual tends to mean better recovery. It is 30% of recovery: 50 at your 28-day average, ±25 per standard deviation, inverted."
        case .hrv: "How much the time between heartbeats varies (Apple Watch measures it as SDNN), averaged each day. Higher than your usual tends to mean better recovery. It is 40% of recovery once you have 14 days of watch data: 50 at your 28-day average, ±25 per standard deviation."
        case .heartRate: "Average of all heart rate readings that day. Shown for context only; it doesn't affect the recommendation."
        case .energy: "Active energy from iPhone and Apple Watch, counted once per day without double counting. Today is a partial day. The 7-day average ÷ 28-day average is the activity load ratio."
        }
    }
    func format(_ value: Double) -> String { formatted(value, digits, unit) }
}

// MARK: - Shared detail pieces

/// Small labelled value used in detail sheets.
struct StatTile: View {
    let title: String
    let value: String
    var detail: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Caption(title)
            Text(value).font(.headline).monospacedDigit()
            if let detail { Text(detail).font(.caption2).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(Theme.canvas, in: .rect(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Sheet chrome: inline title, Done button, drag indicator.
struct DetailSheet<Content: View>: View {
    let title: String
    @ViewBuilder var content: Content
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            CardPage { content }
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                }
        }
        .presentationDragIndicator(.visible)
    }
}

func dayText(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).day().month()) }

// MARK: - Metric detail

struct MetricDetailView: View {
    let metric: Metric
    let snapshot: HealthSnapshot
    var sleepTarget: Double? = nil
    @State var range: Int

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let today = calendar.startOfDay(for: .now)
        let values = (0..<range).reversed().compactMap { i -> (Date, Double)? in
            let d = calendar.date(byAdding: .day, value: -i, to: today)!
            return snapshot.days[d]?[keyPath: metric.keyPath].map { (d, $0) }
        }
        let base = Baseline(values.map(\.1))
        DetailSheet(title: metric.shortTitle) {
            Picker("Range", selection: $range) {
                Text("7 days").tag(7)
                Text("28 days").tag(28)
                Text("90 days").tag(90)
            }
            .pickerStyle(.segmented)
            if metric == .sleep {
                SleepNightCard(nights: snapshot.sleepNights, sleepTarget: sleepTarget ?? 8.5, vitals: snapshot.nightVitals)
                SleepPatternCard(snapshot: snapshot, sleepTarget: sleepTarget ?? 8.5)
            }
            Card {
                CardHeader(title: metric.title, symbol: metric.symbol, color: metric.color)
                if values.isEmpty {
                    NoDataHelp(what: metric.what)
                } else {
                    Sparkline(points: values, color: metric.color, bars: metric.bars, showAxes: true,
                              band: metric.bars ? nil : base, format: metric.format)
                        .frame(height: 240)
                        .accessibilityLabel(metric.title)
                    Caption("Tap a day to see its value. Tap it again to clear." + (metric.bars ? "" : " Shaded band: your usual range."))
                    ChartTable(rows: values.reversed().map { (dayText($0.0), metric.format($0.1)) })
                }
            }
            if let base, let latest = values.last,
               let low = values.min(by: { $0.1 < $1.1 }), let high = values.max(by: { $0.1 < $1.1 }) {
                Card {
                    CardHeader(title: "Last \(range) days", symbol: "list.bullet.rectangle.fill", color: metric.color)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                        StatTile(title: "Latest", value: metric.format(latest.1), detail: dayText(latest.0))
                        StatTile(title: "Average", value: metric.format(base.mean))
                        StatTile(title: "Lowest", value: metric.format(low.1), detail: dayText(low.0))
                        StatTile(title: "Highest", value: metric.format(high.1), detail: dayText(high.0))
                        if let sd = base.sd, sd > 0, !metric.bars {
                            StatTile(title: "Usual range", value: "\(metric.format(base.mean - sd)) – \(metric.format(base.mean + sd))",
                                     detail: "where most of your days fall")
                        }
                        StatTile(title: "Days with data", value: "\(values.count) of \(range)")
                        if metric == .sleep, let sleepTarget {
                            StatTile(title: "Sleep target", value: metric.format(sleepTarget),
                                     detail: { let n = values.filter { $0.1 >= sleepTarget }.count; return "\(n) night\(n == 1 ? "" : "s") reached it" }())
                        }
                    }
                }
            }
            Card {
                CardHeader(title: "About this metric", symbol: "info.circle.fill", color: .secondary)
                Text(metric.about).font(.subheadline)
            }
        }
    }
}

// MARK: - Recovery detail

struct RecoveryDetailView: View {
    let assessment: Assessment
    let sleepTarget: Double

    var body: some View {
        DetailSheet(title: "Recovery") {
            RecommendationCard(assessment: assessment)
            ForEach(RecoveryKind.allCases, id: \.self) { kind in
                component(kind, assessment.components.first { $0.kind == kind })
            }
            Card {
                CardHeader(title: "How the score turns into advice", symbol: "info.circle.fill", color: .secondary)
                band("67–100", "Strong: Do more", Theme.good)
                band("34–66", "Fair: Keep it steady", Theme.okay)
                band("0–33", "Low: Do less", Theme.low)
                Caption("If your last 7 days were more than 30% above your usual training, the advice becomes one level easier; more than 50%, it is always Do less. Missing parts are left out and the others count more.")
            }
        }
    }

    private func component(_ kind: RecoveryKind, _ c: ComponentScore?) -> some View {
        Card {
            HStack(spacing: 16) {
                Ring(progress: c.map { $0.score / 100 }, color: kind.color, lineWidth: 8) {
                    Text(c.map { "\(Int($0.score.rounded()))" } ?? "—").font(.headline).monospacedDigit()
                }
                .frame(width: 70, height: 70)
                VStack(alignment: .leading, spacing: 4) {
                    Text(kind.text.localized).font(.headline)
                    Caption(kind == .feel ? "From your daily check-in" : "Weight \(Int(kind.weight * 100))% of recovery")
                    if let c {
                        Text(rawLine(kind, c)).font(.subheadline)
                    } else {
                        Text(kind == .feel ? "No check-in today." : "No data today. The other parts count more.").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func rawLine(_ kind: RecoveryKind, _ c: ComponentScore) -> String {
        if kind == .feel { return "Check-in score \(Int(c.score.rounded())) of 100" }
        let (digits, unit) = kind == .sleep ? (1, "h") : kind == .hrv ? (0, "ms") : (0, "bpm")
        let today = formatted(c.value, digits, unit)
        if kind == .sleep { return "Last night \(today) · target \(formatted(sleepTarget, 1, "h"))" }
        guard let mean = c.baselineMean else { return "Today \(today)" }
        let sd = c.baselineSD.map { " ± \(formatted($0, digits, unit))" } ?? ""
        return "Today \(today) · usual \(formatted(mean, digits, unit))\(sd)"
    }

    private func band(_ range: String, _ text: String, _ color: Color) -> some View {
        HStack(spacing: 10) {
            Circle().fill(color).frame(width: 10, height: 10).accessibilityHidden(true)
            Text(range).font(.subheadline.weight(.semibold)).monospacedDigit().frame(width: 64, alignment: .leading)
            Text(text).font(.subheadline)
        }
    }
}

// MARK: - Load

/// Load ratio for each date, from complete days before it.
func loadPoints(_ s: HealthSnapshot, _ strength: StrengthInput, dates: [Date], calendar: Calendar) -> [(Date, Double)] {
    let engine = RecommendationEngine(calendar: calendar)
    let all = strength.merged(into: s.days, calendar: calendar)
    return dates.compactMap { d in
        engine.loadResult(endingBefore: d, days: all, firstLogDay: strength.firstLogDay).ratio.map { (d, $0) }
    }
}

/// Load ratio line over green/yellow/red zones; tap a day for its value.
struct LoadRatioChart: View {
    let points: [(Date, Double)]
    var height: CGFloat = 190
    @State private var selected: Date?

    var body: some View {
        if let first = points.first?.0, let last = points.last?.0 {
            let top = max(2.0, (points.map(\.1).max() ?? 0) + 0.1)
            VStack(alignment: .leading, spacing: 12) {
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
                if let sel = points.first(where: { $0.0 == selected }) {
                    SelectionMarks(date: sel.0, value: sel.1, unit: .day, color: Theme.load,
                                   title: dayText(sel.0),
                                   text: "\(loadChangeText(sel.1).capitalizedFirst) · \(LoadGauge.state(sel.1).text)")
                }
            }
            .chartYScale(domain: 0...top)
            .tapToSelect(points.map(\.0), $selected)
            .frame(height: height)
            .accessibilityLabel("Load ratio")
            HStack(spacing: 12) {
                legend("Usual", Theme.good)
                legend("30%+ above", Theme.okay)
                legend("50%+ above", Theme.low)
            }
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
}

struct LoadDetailView: View {
    let snapshot: HealthSnapshot
    let strength: StrengthInput
    @State var range = 28

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let today = calendar.startOfDay(for: .now)
        let load = RecommendationEngine(calendar: calendar)
            .loadResult(endingBefore: today, days: strength.merged(into: snapshot.days, calendar: calendar),
                        firstLogDay: strength.firstLogDay)
        let dates = (0..<range).reversed().map { calendar.date(byAdding: .day, value: -$0, to: today)! }
        let points = loadPoints(snapshot, strength, dates: dates, calendar: calendar)
        DetailSheet(title: "Training load") {
            LoadCard(load: load)
            Card {
                CardHeader(title: "Today's ratios", symbol: "divide.circle.fill", color: Theme.load)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                    StatTile(title: "Activity", value: ratioText(load.activityRatio), detail: "last 7 days vs your usual")
                    StatTile(title: "Strength training", value: ratioText(load.strengthRatio), detail: "minutes × effort, last 7 days vs usual")
                }
                Caption(load.strengthRatio == nil
                        ? "Strength training counts once you have 14 days of log history and sessions with duration and effort."
                        : "The higher of the two is your training load.")
            }
            Picker("Range", selection: $range) {
                Text("7 days").tag(7)
                Text("28 days").tag(28)
                Text("90 days").tag(90)
            }
            .pickerStyle(.segmented)
            Card {
                CardHeader(title: "Load ratio history", symbol: "chart.xyaxis.line", color: Theme.load)
                if points.isEmpty {
                    Caption("No load ratio yet. It needs active energy data or 14 days of strength log history.")
                } else {
                    LoadRatioChart(points: points, height: 220)
                    Caption("Tap a day to see it.")
                    ChartTable(rows: points.reversed().map { (dayText($0.0), loadChangeText($0.1).capitalizedFirst) })
                }
            }
            Card {
                CardHeader(title: "What the zones mean", symbol: "info.circle.fill", color: .secondary)
                Text("Green: your last 7 days are up to 30% above your usual training. Yellow, 30–50% above: the advice becomes one level easier. Red, more than 50% above: always Do less. Uses complete days ending yesterday.")
                    .font(.subheadline)
            }
        }
    }

    private func ratioText(_ r: Double?) -> String {
        r.map { loadChangeText($0).capitalizedFirst } ?? "Not available"
    }
}

// MARK: - Workout

struct WorkoutDetailView: View {
    let workout: WorkoutSummary
    /// Longest workout in the range shown, for the comparison bar.
    let longest: TimeInterval
    @Environment(HealthModel.self) private var health
    @State private var rates: [(date: Date, bpm: Double)]?

    var body: some View {
        DetailSheet(title: "Workout") {
            Card(padding: 20) {
                VStack(spacing: 8) {
                    IconChip(symbol: workoutSymbol(workout.name), color: Theme.recovery, size: 64)
                    Text(workout.name).font(.title2.bold())
                    Caption(workout.start.formatted(date: .complete, time: .omitted))
                }
                .frame(maxWidth: .infinity)
            }
            Card {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                    StatTile(title: "Time", value: "\(workout.start.formatted(date: .omitted, time: .shortened)) – \(workout.start.addingTimeInterval(workout.duration).formatted(date: .omitted, time: .shortened))")
                    StatTile(title: "Duration", value: Duration.seconds(workout.duration).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated)))
                    StatTile(title: "Active energy", value: workout.energyKcal.map { formatted($0, 0, "kcal") } ?? "Not recorded")
                    if let kcal = workout.energyKcal, workout.duration > 0 {
                        StatTile(title: "Per minute", value: formatted(kcal / (workout.duration / 60), 1, "kcal"))
                    }
                    StatTile(title: "Average heart rate", value: workout.averageHeartRate.map { formatted($0, 0, "bpm") } ?? "Not recorded")
                    StatTile(title: "Highest heart rate", value: workout.maxHeartRate.map { formatted($0, 0, "bpm") } ?? "Not recorded")
                    if let km = workout.distanceKm, km > 0 {
                        StatTile(title: "Distance", value: formatted(km, 2, "km"))
                        StatTile(title: "Pace", value: Duration.seconds(workout.duration / km).formatted(.time(pattern: .minuteSecond)) + " /km")
                    }
                }
                Caption("Heart rate and distance appear when the device that recorded the workout measured them, usually an Apple Watch.")
                Caption("Duration compared with your longest workout in this range")
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Theme.recovery.opacity(0.15))
                        Capsule().fill(Theme.recovery).frame(width: max(8, g.size.width * workout.duration / max(longest, 1)))
                    }
                }
                .frame(height: 10)
                .accessibilityHidden(true)
            }
            zones
        }
        .presentationDetents([.medium, .large])
        .task { rates = await health.heartRates(during: workout) }
    }

    /// Your highest heart rate in any workout stands in for your maximum; zones are shares of it.
    private var maxHR: Double? {
        ([workout.maxHeartRate] + (health.snapshot?.workouts.map(\.maxHeartRate) ?? []) + [rates?.map(\.bpm).max()]).compactMap { $0 }.max()
    }

    @ViewBuilder private var zones: some View {
        Card {
            CardHeader(title: "Heart rate zones", symbol: "heart.fill", color: Theme.heart)
            if rates == nil {
                ProgressView().frame(maxWidth: .infinity)
            } else if let rates, rates.count >= 2, let maxHR {
                let names = ["Easy", "Light", "Moderate", "Hard", "Maximum"], colors = [Theme.hrv, Theme.good, Theme.okay, Theme.load, Theme.heart]
                // Time between readings goes to the earlier one's zone; gaps over a minute (watch off the wrist) don't count.
                let minutes = (0..<5).map { z in
                    zip(rates, rates.dropFirst()).reduce(0.0) { sum, p in
                        let f = p.0.bpm / maxHR, zone = min(4, max(0, Int((f - 0.5) / 0.1 + 1e-9)))
                        return f >= 0.5 && zone == z ? sum + min(60, p.1.date.timeIntervalSince(p.0.date)) / 60 : sum
                    }
                }
                let top = max(minutes.max() ?? 1, 1)
                Chart(rates, id: \.date) { r in
                    LineMark(x: .value("Time", r.date), y: .value("Heart rate", r.bpm)).foregroundStyle(Theme.heart)
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .frame(height: 140)
                .accessibilityLabel("Heart rate during the workout")
                ForEach((0..<5).reversed(), id: \.self) { z in
                    HStack(spacing: 10) {
                        Text("\(z + 1)").font(.caption.bold()).frame(width: 18)
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(names[z]).font(.subheadline.weight(.semibold))
                                Caption("\(Int(maxHR * (0.5 + Double(z) * 0.1)))\(z == 4 ? "+" : "–\(Int(maxHR * (0.6 + Double(z) * 0.1)))") bpm")
                                Spacer()
                                Text(durationText(minutes[z] * 60)).font(.subheadline).monospacedDigit()
                            }
                            GeometryReader { g in
                                Capsule().fill(colors[z]).frame(width: max(4, g.size.width * minutes[z] / top))
                            }
                            .frame(height: 6)
                            .accessibilityHidden(true)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
                Caption("Zones are 50–60%, 60–70%, 70–80%, 80–90% and 90%+ of \(Int(maxHR)) bpm, the highest heart rate in your recent workouts. Time below 50% isn't shown.")
            } else {
                Caption("No heart rate readings for this workout. An Apple Watch records them during workouts.")
            }
        }
    }
}
