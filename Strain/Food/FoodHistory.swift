import Charts
import SwiftData
import SwiftUI
import StrainCore

/// A month of daily totals; tap a day to open it (web: foodHistory).
struct FoodHistoryView: View {
    let open: (String) -> Void
    @Query private var entries: [FoodEntry]
    @State private var month = Calendar.autoupdatingCurrent.dateInterval(of: .month, for: .now)!.start

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let days = calendar.range(of: .day, in: .month, for: month)!.compactMap { calendar.date(byAdding: .day, value: $0 - 1, to: month) }
        let keys = days.map { calendar.dayKey($0) }
        let byDay = Dictionary(grouping: entries.filter { keys.contains($0.day) }, by: \.day).mapValues { $0.reduce(0) { $0 + $1.kcal } }
        let today = calendar.dayKey()
        let lead = (calendar.component(.weekday, from: month) - calendar.firstWeekday + 7) % 7
        let symbols = calendar.veryShortStandaloneWeekdaySymbols
        let weekdays = (0..<7).map { symbols[(calendar.firstWeekday - 1 + $0) % 7] }
        let isThisMonth = calendar.isDate(month, equalTo: .now, toGranularity: .month)

        Card {
            HStack {
                Button("Previous month", systemImage: "chevron.left") { month = calendar.date(byAdding: .month, value: -1, to: month)! }
                Spacer()
                Text(month.formatted(.dateTime.month(.wide).year())).font(.headline)
                Spacer()
                Button("Next month", systemImage: "chevron.right") { month = calendar.date(byAdding: .month, value: 1, to: month)! }
                    .disabled(isThisMonth)
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.bordered)
            .buttonBorderShape(.circle)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                ForEach(0..<7, id: \.self) { i in
                    Text(weekdays[i]).font(.caption2).foregroundStyle(.secondary).accessibilityHidden(true)
                }
                ForEach(0..<lead, id: \.self) { _ in Color.clear.frame(height: 1) }
                ForEach(Array(zip(days, keys)), id: \.1) { date, key in
                    let kcal = byDay[key]
                    Button { open(key) } label: {
                        VStack(spacing: 1) {
                            Text("\(calendar.component(.day, from: date))").font(.caption.bold())
                            Text(kcal.map(FoodPrefs.number) ?? "·").font(.system(size: 9)).foregroundStyle(.secondary)
                                .lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(kcal == nil ? Theme.canvas : Theme.energy.opacity(0.25), in: .rect(cornerRadius: 10, style: .continuous))
                        .overlay {
                            if key == today { RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(.primary, lineWidth: 1.5) }
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(key > today)
                    .opacity(key > today ? 0.35 : 1)
                    .accessibilityLabel("\(dayText(date)): \(kcal.map(FoodPrefs.text) ?? "nothing logged")")
                }
            }
        }
        HStack(spacing: 16) {
            Card { Text("\(byDay.count)").font(.title2.bold()); Caption("Days logged") }
            Card {
                Text(byDay.isEmpty ? "—" : FoodPrefs.text(byDay.values.reduce(0, +) / Double(byDay.count))).font(.title2.bold())
                Caption("Daily average")
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        Caption("The average counts logged days only. Tap a day to open it and make changes.")
    }
}

/// Weight trend, this week's averages and the logging streak (web: foodProgress).
struct FoodProgressView: View {
    @Environment(HealthModel.self) private var health
    @Query(sort: \WeighIn.day) private var weighIns: [WeighIn]
    @Query private var entries: [FoodEntry]
    @Query private var burns: [BurnEntry]
    @AppStorage(FoodPrefs.startWeightKg) private var startWeightKg = 0.0
    @AppStorage(FoodPrefs.heightCm) private var heightCm = 0.0
    @AppStorage(FoodPrefs.targetKcal) private var targetKcal = 0.0
    @AppStorage(Prefs.weightUnit) private var unitRaw = WeightUnit.current.rawValue
    @State private var logging = false
    @State private var selected: Date?

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let unit = WeightUnit.current
        let trend = FoodMath.weightTrend(weighIns.map(\.kg))
        let latest = trend.last ?? startWeightKg
        let perWeek = FoodMath.trendPerWeek(weighIns.map { ($0.day, $0.kg) })
        let cutoff = calendar.dayKey(calendar.date(byAdding: .day, value: -89, to: .now)!)
        let points: [(Date, Double)] = zip(weighIns, trend).compactMap { w, t in
            w.day >= cutoff ? calendar.date(fromKey: w.day).map { ($0, unit.value(t)) } : nil
        }

        Card {
            CardHeader(title: "Weight trend", symbol: "scalemass.fill", color: Theme.rest, trailing: weighIns.count > 1 ? "last 90 days" : nil)
            if points.count > 1 {
                Chart {
                    ForEach(points, id: \.0) { p in
                        LineMark(x: .value("Day", p.0, unit: .day), y: .value("Trend", p.1)).foregroundStyle(Theme.rest)
                        PointMark(x: .value("Day", p.0, unit: .day), y: .value("Trend", p.1)).foregroundStyle(Theme.rest).symbolSize(18)
                    }
                    if let selected, let p = points.min(by: { abs($0.0.timeIntervalSince(selected)) < abs($1.0.timeIntervalSince(selected)) }) {
                        RuleMark(x: .value("Day", p.0, unit: .day)).foregroundStyle(Theme.rest.opacity(0.5))
                            .annotation(position: .top, overflowResolution: .init(x: .fit, y: .disabled)) {
                                ChartCallout(title: dayText(p.0), text: "\(p.1.formatted(.number.precision(.fractionLength(1)))) \(unit.rawValue) trend", color: Theme.rest)
                            }
                    }
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .chartXSelection(value: $selected)
                .frame(height: 180)
                .accessibilityLabel("Weight trend for the last 90 days")
            } else {
                Caption("Log a weigh-in most mornings. Daily numbers jump around with water; the smoothed trend shows where you're really heading.")
            }
            HStack(spacing: 8) {
                StatTile(title: "Trend weight", value: unit.text(latest),
                         detail: weighIns.last.map { "latest weigh-in \(unit.text($0.kg))" } ?? "your starting weight")
                StatTile(title: "Change per week",
                         value: perWeek.map { ($0 > 0 ? "+" : $0 < 0 ? "−" : "") + unit.text(abs($0)) } ?? "—",
                         detail: perWeek == nil ? "needs weigh-ins a week apart" : "over the last 4 weeks")
            }
            StatTile(title: "BMI", value: heightCm > 0 ? FoodMath.bmi(weightKg: latest, heightCm: heightCm).formatted(.number.precision(.fractionLength(1))) : "—",
                     detail: "height \(heightText(heightCm))")
            Caption("The trend moves 10% of the way toward each weigh-in. BMI is a rough guide for adults: it can't tell muscle from fat.")
            Button { logging = true } label: { Text("Log today's weight").frame(maxWidth: .infinity) }
                .buttonStyle(.bordered)
        }
        .sheet(isPresented: $logging) { NavigationStack { WeighInForm(day: calendar.dayKey()) } }
        thisWeek
        streak
    }

    @ViewBuilder private var thisWeek: some View {
        let start = calendar.dateInterval(of: .weekOfYear, for: .now)!.start
        let days = (0...max(0, calendar.dateComponents([.day], from: start, to: calendar.startOfDay(for: .now)).day ?? 0))
            .compactMap { calendar.date(byAdding: .day, value: $0, to: start) }.map { calendar.dayKey($0) }
        let week = entries.filter { days.contains($0.day) }
        let n = Set(week.map(\.day)).count
        let avg = { (k: (FoodEntry) -> Double?) in n == 0 ? nil : week.reduce(0) { $0 + (k($1) ?? 0) } / Double(n) }
        let target = targetKcal > 0 ? targetKcal : FoodPrefs.placeholder.kcal
        let workouts = health.snapshot?.isSample == true ? [] : (health.snapshot?.workouts ?? []).filter { days.contains(calendar.dayKey($0.start)) }
        let myBurns = burns.filter { days.contains($0.day) }
        let exercise = myBurns.reduce(0) { $0 + $1.kcal } + workouts.reduce(0) { $0 + ($1.energyKcal ?? 0) }

        Card {
            CardHeader(title: "This week", symbol: "calendar", color: Theme.energy, trailing: "\(start.formatted(.dateTime.day().month())) – today")
            let kcal = avg { $0.kcal }
            StatTile(title: "Average per logged day", value: kcal.map(FoodPrefs.text) ?? "—",
                     detail: kcal.map { "\(Int(($0 / target * 100).rounded()))% of your \(targetKcal > 0 ? "" : "placeholder ")target" } ?? "nothing logged yet")
            HStack(spacing: 8) {
                ForEach(Macro.allCases) { m in
                    let t = UserDefaults.standard.double(forKey: m.targetKey)
                    StatTile(title: m.label, value: avg { m.of($0) }.map { "\(Int($0.rounded())) g" } ?? "—",
                             detail: "target \(Int((t > 0 ? t : m.placeholder).rounded())) g")
                }
            }
            HStack(spacing: 8) {
                StatTile(title: "Days logged", value: "\(n) of \(days.count)")
                StatTile(title: "Exercise", value: FoodPrefs.text(exercise),
                         detail: "\(myBurns.count + workouts.count) session\(myBurns.count + workouts.count == 1 ? "" : "s")")
            }
        }
    }

    private var streak: some View {
        let n = FoodMath.loggingStreak(Set(entries.map(\.day)), today: calendar.dayKey())
        return Card {
            CardHeader(title: "Logging streak", symbol: "checkmark.seal.fill", color: Theme.good)
            Text("\(n) day\(n == 1 ? "" : "s")").font(.title2.bold())
            Caption(n > 0 ? "Days in a row with food logged. Every logged day counts, whatever the total." : "Log something today to start a streak.")
        }
    }
}
