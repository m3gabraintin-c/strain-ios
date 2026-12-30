import SwiftData
import SwiftUI
import StrainCore
import WidgetKit

struct TodayView: View {
    @Environment(HealthModel.self) private var health
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sickDay) private var sickDay = ""
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @AppStorage(Prefs.hasWatch) private var hasWatch = true
    @Query private var checkIns: [CheckIn]
    /// Strength load per day, first log day and check-ins, supplied by the app's log.
    var strength: StrengthInput = .none
    /// Switches to the Food tab.
    var openFood: () -> Void = {}
    @State private var detail: TodayDetail?
    @State private var checkingIn = false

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
                if let snapshot {
                    let a = assess(snapshot)
                    open(.recovery) { RecommendationCard(assessment: a, tappable: true) }
                    TodayFoodCard(openFood: openFood)
                    CheckInCard(checkIn: checkIns.first { $0.day == calendar.dayKey() }) { checkingIn = true }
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
            .onChange(of: widgetSnapshot, initial: true) { _, s in
                // Hand today's call to the widget; reload only when it changed.
                if let s, TodayWidgetStore().write(s) { WidgetCenter.shared.reloadAllTimelines() }
            }
            .refreshable { await health.refresh(useSampleData: sampleData) }
            .sheet(isPresented: $checkingIn) { CheckInView(day: .now) }
            .sheet(item: $detail) { d in
                if let s = snapshot {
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
    /// Apple Health plus check-ins. Without Health (or before it loads) Today still works from check-ins alone.
    private var snapshot: HealthSnapshot? {
        guard let s = health.snapshot ?? (health.isLoading ? nil : .empty) else { return nil }
        return strength.applied(to: s)
    }

    /// Today's call for the home and lock screen widget; nil while Health is still loading.
    private var widgetSnapshot: TodayWidgetSnapshot? {
        guard let snapshot else { return nil }
        return TodayWidgetSnapshot(assessment: assess(snapshot), day: calendar.dayKey(),
                                   isSample: snapshot.isSample, translate: \.localized)
    }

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
        TodayCall.assess(applied: snapshot, strength: strength, sleepTarget: sleepTarget,
                         sick: isSick.wrappedValue, calendar: calendar)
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
            if case .buildingBaseline(let days) = assessment.status {
                Text("To get advice today, do the check-in below and add last night's sleep. With an Apple Watch, heart measures join after 14 days (\(days) so far).")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            ForEach(assessment.reasonTexts, id: \.self) { reason in
                Label(reason.localized, systemImage: "arrow.turn.down.right")
                    .font(.subheadline)
            }
            ForEach(assessment.noteTexts, id: \.self) { note in
                Label(note.localized, systemImage: "info.circle")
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
                centerText(symbol: advice.symbol, title: advice.text.localized, color: advice.tint,
                           detail: assessment.recovery.map { String(localized: "Recovery \(Int($0.rounded()))") })
            }
        case .buildingBaseline(let days):
            Ring(progress: Double(days) / 14, color: Theme.sleep, lineWidth: 18) {
                centerText(symbol: "hourglass", title: CallText("status.buildingBaseline").localized, color: Theme.sleep,
                           detail: String(localized: "\(days)/14 days"))
            }
        case .notEnoughData:
            Ring(progress: nil, color: .secondary, lineWidth: 18) {
                centerText(symbol: "questionmark.circle", title: CallText("status.notEnoughData").localized, color: .secondary, detail: nil)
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
            if let r = assessment.recovery {
                String(localized: "Recommendation: \(advice.text.localized). Recovery \(Int(r.rounded())) out of 100")
            } else {
                String(localized: "Recommendation: \(advice.text.localized)")
            }
        case .buildingBaseline(let days): String(localized: "Building your baseline (\(days)/14 days)")
        case .notEnoughData: CallText("status.notEnoughData").localized
        }
    }
}

/// Today's protein against its target and energy left; taps through to the Food tab (web: todayFoodCard).
struct TodayFoodCard: View {
    var openFood: () -> Void
    @Environment(HealthModel.self) private var health
    @Environment(\.dynamicTypeSize) private var typeSize
    @Query private var entries: [FoodEntry]
    @Query private var burns: [BurnEntry]
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage(FoodPrefs.targetKcal) private var targetKcal = 0.0
    @AppStorage(FoodPrefs.targetProteinG) private var targetProteinG = 0.0
    @AppStorage(FoodPrefs.exerciseInBudget) private var exerciseInBudget = false
    @AppStorage(FoodPrefs.energyUnit) private var energyUnit = "kcal"   // redraws when it changes
    @State private var showSettings = false

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let day = calendar.dayKey()
        // Same exercise as the Food tab: typed burns plus Apple Health workouts (none from sample data).
        let workouts = health.snapshot?.isSample == true ? [] : (health.snapshot?.workouts ?? []).filter { calendar.dayKey($0.start) == day }
        let exercise = burns.filter { $0.day == day }.reduce(0) { $0 + $1.kcal } + workouts.reduce(0) { $0 + ($1.energyKcal ?? 0) }
        let s = FoodMath.daySummary(entries: entries.filter { $0.day == day }.map { ($0.kcal, $0.proteinG) }, exerciseKcal: exercise,
                                    targetKcal: targetKcal > 0 ? targetKcal : FoodPrefs.placeholder.kcal,
                                    targetProteinG: targetProteinG, exerciseInBudget: exerciseInBudget)
        let protein = "\(Int(s.proteinG.rounded())) g"
        let energy = FoodPrefs.text(abs(s.kcalLeft))
        let leftWord = s.kcalLeft >= 0 ? "left" : "over"
        Card {
            Button(action: openFood) {
                VStack(alignment: .leading, spacing: 12) {
                    CardHeader(title: "Food today", symbol: "fork.knife", color: Theme.energy, showsChevron: true)
                    let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
                    layout {
                        StatTile(title: "Protein", value: protein, detail: s.proteinTargetG.map { "of \(Int($0.rounded())) g" } ?? "no target")
                        StatTile(title: "Energy", value: energy, detail: leftWord)
                    }
                    if let share = s.proteinShare { ProgressView(value: share).tint(Theme.energy) }
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Food today: \(protein) protein\(s.proteinTargetG.map { " of \(Int($0.rounded())) g" } ?? ""), \(energy) \(leftWord)")
            .accessibilityHint("Opens the Food tab")
            .accessibilityAddTraits(.isButton)
            if s.proteinTargetG == nil {
                // Food settings needs a profile first; without one the Food tab asks for it.
                Button { startWeightKg > 0 ? (showSettings = true) : openFood() } label: {
                    HStack {
                        Text("Set a protein target").font(.subheadline.bold())
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityHint(startWeightKg > 0 ? "Opens Food settings" : "Opens the Food tab")
            }
        }
        .sheet(isPresented: $showSettings) { FoodSettingsView() }
    }
}

/// Small rings for each part of recovery, each scored 0–100.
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
                        .frame(width: 64, height: 64)
                        Text(kind.shortName).font(.caption.weight(.semibold))
                        Caption(c.map { scoreWord($0.score) } ?? "No data")
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(c.map { "\(kind.text.localized): \(scoreWord($0.score)), \(Int($0.score.rounded())) out of 100" }
                                        ?? "\(kind.text.localized): no data today")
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
                Caption("Last 7 days: \(loadChangeText(ratio)) · from \(source)")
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

/// What the app's own log adds to Apple Health: strength load per day, check-in scores and typed sleep.
struct StrengthInput {
    var loadByDay: [Date: Double]
    var firstLogDay: Date?
    var feelByDay: [Date: Double] = [:]
    var typedSleepByDay: [Date: Double] = [:]
    static let none = StrengthInput(loadByDay: [:], firstLogDay: nil)

    func merged(into days: [Date: DayMetrics], calendar: Calendar) -> [DayMetrics] {
        var all = applied(to: days)
        for (day, load) in loadByDay {
            all[day, default: DayMetrics(day: day)].strengthLoad = load
        }
        return Array(all.values)
    }

    /// Check-ins added to Health days. Typed sleep only fills nights Apple Health has no sleep for.
    func applied(to days: [Date: DayMetrics]) -> [Date: DayMetrics] {
        var all = days
        for (day, f) in feelByDay { all[day, default: DayMetrics(day: day)].feel = f }
        for (day, h) in typedSleepByDay where all[day]?.sleepHours == nil { all[day, default: DayMetrics(day: day)].sleepHours = h }
        return all
    }

    func applied(to s: HealthSnapshot) -> HealthSnapshot {
        var out = s
        out.days = applied(to: s.days)
        return out
    }
}
