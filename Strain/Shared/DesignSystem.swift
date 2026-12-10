import Charts
import SwiftUI
import StrainCore

// Visual language: dark-first canvas, rounded cards, one colour per metric, rings and
// sparklines first with numbers kept small. Colour never carries meaning alone: every
// state also has a symbol and a word.

enum Theme {
    // System grouped colours: near-black canvas with lifted cards in dark mode,
    // and they match Form/List screens automatically.
    static let canvas = Color(.systemGroupedBackground)
    static let card = Color(.secondarySystemGroupedBackground)
    static let radius: CGFloat = 22

    static let recovery = Color(red: 0.20, green: 0.80, blue: 0.60)
    static let sleep = Color(red: 0.49, green: 0.49, blue: 0.97)
    static let load = Color(red: 1.00, green: 0.55, blue: 0.24)
    static let hrv = Color(red: 0.18, green: 0.76, blue: 0.85)
    static let heart = Color(red: 1.00, green: 0.36, blue: 0.47)
    static let energy = Color(red: 1.00, green: 0.70, blue: 0.13)
    static let strength = Color(red: 0.98, green: 0.45, blue: 0.35)

    static let good = Color(red: 0.24, green: 0.82, blue: 0.52)
    static let okay = Color(red: 1.00, green: 0.76, blue: 0.20)
    static let low = Color(red: 1.00, green: 0.40, blue: 0.34)
    static let rest = Color(red: 0.65, green: 0.55, blue: 0.98)

    /// Recovery bands match the engine's advice thresholds (67 and 34).
    static func band(_ score: Double) -> Color { score >= 67 ? good : score >= 34 ? okay : low }
}

extension RecoveryKind {
    var color: Color {
        switch self {
        case .hrv: Theme.hrv
        case .restingHR: Theme.heart
        case .sleep: Theme.sleep
        case .feel: Theme.recovery
        }
    }
    var symbol: String {
        switch self {
        case .hrv: "waveform.path.ecg"
        case .restingHR: "heart.fill"
        case .sleep: "moon.zzz.fill"
        case .feel: "face.smiling"
        }
    }
    var shortName: String {
        switch self {
        case .hrv: "HRV"
        case .restingHR: "Resting HR"
        case .sleep: "Sleep"
        case .feel: "Feel"
        }
    }
}

// MARK: - Containers

/// Rounded card used on every visual screen.
struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Theme.card, in: .rect(cornerRadius: Theme.radius, style: .continuous))
    }
}

/// Coloured symbol chip plus a title.
struct CardHeader: View {
    let title: String
    let symbol: String
    let color: Color
    var trailing: String? = nil
    /// Chevron that marks the card as tappable.
    var showsChevron = false

    var body: some View {
        HStack(spacing: 10) {
            IconChip(symbol: symbol, color: color)
            Text(title).font(.subheadline.weight(.semibold))
            Spacer(minLength: 4)
            if let trailing {
                Text(trailing).font(.caption).foregroundStyle(.secondary)
            }
            if showsChevron {
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

struct IconChip: View {
    let symbol: String
    let color: Color
    var size: CGFloat = 30

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.48, weight: .semibold))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background(color.opacity(0.16), in: .rect(cornerRadius: size * 0.3, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Press feedback for tappable cards (the touch equivalent of hover), plus a pointer highlight.
struct CardButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
            .contentShape(.rect(cornerRadius: Theme.radius, style: .continuous))
            .hoverEffect(.highlight)
    }
}

/// Scrolling page with the shared canvas.
struct CardPage<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(spacing: 16) { content }
                .padding(.horizontal)
                .padding(.bottom, 24)
        }
        .background(Theme.canvas)
    }
}

// MARK: - Rings and gauges

/// Circular progress ring that fills on appear. `progress` nil draws an empty dashed track.
struct Ring<Center: View>: View {
    let progress: Double?
    let color: Color
    var lineWidth: CGFloat = 14
    @ViewBuilder var center: Center

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = 0.0

    var body: some View {
        ZStack {
            Circle()
                .stroke(color.opacity(0.16),
                        style: StrokeStyle(lineWidth: lineWidth, dash: progress == nil ? [3, 6] : []))
            Circle()
                .trim(from: 0, to: shown)
                .stroke(AngularGradient(colors: [color.opacity(0.65), color], center: .center,
                                        startAngle: .degrees(0), endAngle: .degrees(360 * max(shown, 0.01))),
                        style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .shadow(color: color.opacity(0.35), radius: lineWidth * 0.5)
            center
        }
        .padding(lineWidth / 2)
        .onAppear { update() }
        .onChange(of: progress) { update() }
    }

    private func update() {
        let target = min(max(progress ?? 0, 0), 1)
        if reduceMotion { shown = target } else {
            withAnimation(.spring(duration: 1.1, bounce: 0.15)) { shown = target }
        }
    }
}

/// Half-circle gauge for the load ratio with the engine's 1.3 and 1.5 zones.
struct LoadGauge: View {
    let ratio: Double?
    static let maxRatio = 2.0

    var body: some View {
        GeometryReader { geo in
            let width = min(geo.size.width, geo.size.height * 2)
            let line = width * 0.09
            let radius = (width - line) / 2
            let center = CGPoint(x: geo.size.width / 2, y: radius + line / 2)
            ZStack {
                arc(0, 1.3, Theme.good, center, radius, line)
                arc(1.3, 1.5, Theme.okay, center, radius, line)
                arc(1.5, Self.maxRatio, Theme.low, center, radius, line)
                if let ratio {
                    let a = angle(min(ratio, Self.maxRatio))
                    Circle()
                        .fill(.white)
                        .overlay(Circle().stroke(.black.opacity(0.25), lineWidth: 1))
                        .frame(width: line * 1.25, height: line * 1.25)
                        .shadow(radius: 3)
                        .position(x: center.x + radius * cos(a.radians), y: center.y + radius * sin(a.radians))
                }
            }
        }
        .aspectRatio(2, contentMode: .fit)
        .accessibilityHidden(true)
    }

    private func angle(_ value: Double) -> Angle { .degrees(180 + 180 * value / Self.maxRatio) }

    private func arc(_ from: Double, _ to: Double, _ color: Color, _ c: CGPoint, _ r: CGFloat, _ w: CGFloat) -> some View {
        Path { p in p.addArc(center: c, radius: r, startAngle: angle(from) + .degrees(1.5),
                             endAngle: angle(to) - .degrees(1.5), clockwise: false) }
            .stroke(color.opacity(0.85), style: StrokeStyle(lineWidth: w, lineCap: .butt))
    }

    /// Word for the zone, so the state never depends on colour alone.
    static func state(_ ratio: Double) -> (text: String, symbol: String, color: Color) {
        ratio > 1.5 ? ("Well above usual", "exclamationmark.triangle.fill", Theme.low)
            : ratio > 1.3 ? ("Above usual", "arrow.up.right", Theme.okay)
            : ratio < 0.8 ? ("Lighter than usual", "arrow.down.right", Theme.good)
            : ("Balanced", "checkmark.circle.fill", Theme.good)
    }
}

// MARK: - Baseline comparison

enum Polarity { case higherBetter, lowerBetter, neutral }

/// Mean and sample SD of a value list.
struct Baseline {
    let mean: Double
    let sd: Double?

    init?(_ values: [Double]) {
        guard !values.isEmpty else { return nil }
        let m = values.reduce(0, +) / Double(values.count)
        mean = m
        sd = values.count > 1 ? (values.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(values.count - 1)).squareRoot() : nil
    }

    /// -1 below, 0 usual, 1 above. "Usual" is within half an SD (or 5 % without an SD).
    func direction(of value: Double) -> Int {
        let tolerance = (sd ?? 0) > 0 ? sd! * 0.5 : abs(mean) * 0.05
        return value > mean + tolerance ? 1 : value < mean - tolerance ? -1 : 0
    }
}

/// "Above usual" style capsule with arrow and word.
struct DeltaChip: View {
    let direction: Int
    let polarity: Polarity

    var body: some View {
        let (text, symbol): (String, String) = switch direction {
        case 1: ("Above usual", "arrow.up")
        case -1: ("Below usual", "arrow.down")
        default: ("Usual", "equal")
        }
        let good = polarity == .higherBetter ? direction : polarity == .lowerBetter ? -direction : 0
        let color = good > 0 ? Theme.good : good < 0 ? Theme.low : Color.secondary
        Label(text, systemImage: symbol)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(color.opacity(0.14), in: .capsule)
    }
}

// MARK: - Charts

/// Compact chart: gradient area or bars, with the usual range (mean ± 1 SD) shaded.
struct Sparkline: View {
    let points: [(Date, Double)]
    let color: Color
    var bars = false
    var showAxes = false
    var band: Baseline? = nil
    /// Non-nil makes days tappable: the tapped day shows a callout with this text.
    var format: ((Double) -> String)? = nil

    @State private var selected: Date?

    /// Y range fitted to the data (and band) so lines aren't flattened by a zero baseline.
    private var domain: ClosedRange<Double> {
        var values = points.map(\.1)
        if let band, let sd = band.sd { values += [band.mean - sd, band.mean + sd] }
        let lo = values.min() ?? 0, hi = values.max() ?? 1
        let pad = max((hi - lo) * 0.15, abs(hi) * 0.02, 0.5)
        return bars ? 0...(hi + pad) : (lo - pad)...(hi + pad)
    }

    var body: some View {
        let floor = domain.lowerBound
        Chart {
            if let band, let sd = band.sd, sd > 0, let first = points.first?.0, let last = points.last?.0 {
                RectangleMark(xStart: .value("Start", first, unit: .day), xEnd: .value("End", last, unit: .day),
                              yStart: .value("Low", band.mean - sd), yEnd: .value("High", band.mean + sd))
                    .foregroundStyle(color.opacity(0.10))
            }
            ForEach(points, id: \.0) { day, value in
                if bars {
                    BarMark(x: .value("Day", day, unit: .day), y: .value("Value", value))
                        .foregroundStyle(LinearGradient(colors: [color, color.opacity(0.45)], startPoint: .top, endPoint: .bottom))
                        .clipShape(.rect(cornerRadius: 3))
                        .opacity(selected == nil || selected == day ? 1 : 0.4)
                } else {
                    AreaMark(x: .value("Day", day, unit: .day), yStart: .value("Floor", floor), yEnd: .value("Value", value))
                        .foregroundStyle(LinearGradient(colors: [color.opacity(0.22), color.opacity(0.0)], startPoint: .top, endPoint: .bottom))
                        .interpolationMethod(.monotone)
                    LineMark(x: .value("Day", day, unit: .day), y: .value("Value", value))
                        .foregroundStyle(color)
                        .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
                        .interpolationMethod(.monotone)
                }
            }
            if !bars, let last = points.last, selected == nil {
                PointMark(x: .value("Day", last.0, unit: .day), y: .value("Value", last.1))
                    .foregroundStyle(color)
                    .symbolSize(50)
            }
            if let format, let sel = points.first(where: { $0.0 == selected }) {
                SelectionMarks(date: sel.0, value: sel.1, unit: .day, color: color, showPoint: !bars,
                               title: sel.0.formatted(.dateTime.weekday(.abbreviated).day().month()), text: format(sel.1))
            }
        }
        .tapToSelect(points.map(\.0), $selected, enabled: format != nil)
        .chartYScale(domain: domain)
        .chartXAxis(showAxes ? .automatic : .hidden)
        .chartYAxis(showAxes ? .automatic : .hidden)
        .chartLegend(.hidden)
    }
}

/// Small number shown under a visual, kept secondary.
struct Caption: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
    }
}

/// Workout name → SF Symbol (keyword match on the display name).
func workoutSymbol(_ name: String) -> String {
    let n = name.lowercased()
    let map: [(String, String)] = [("run", "figure.run"), ("walk", "figure.walk"), ("hik", "figure.hiking"),
                                   ("cycl", "figure.outdoor.cycle"), ("swim", "figure.pool.swim"),
                                   ("strength", "figure.strengthtraining.traditional"), ("yoga", "figure.yoga"),
                                   ("hiit", "figure.highintensity.intervaltraining"), ("row", "figure.rower"),
                                   ("danc", "figure.dance"), ("tennis", "figure.tennis"), ("core", "figure.core.training")]
    return map.first { n.contains($0.0) }?.1 ?? "figure.mixed.cardio"
}

// MARK: - Chart selection

/// Dashed rule, optional highlighted point and a callout for the selected x value.
struct SelectionMarks: ChartContent {
    let date: Date
    let value: Double
    let unit: Calendar.Component
    let color: Color
    var showPoint = true
    let title: String
    let text: String

    var body: some ChartContent {
        RuleMark(x: .value("Selected", date, unit: unit))
            .foregroundStyle(color.opacity(0.6))
            .lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
            .annotation(position: .top, spacing: 2,
                        overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                ChartCallout(title: title, text: text, color: color)
            }
        if showPoint {
            PointMark(x: .value("Selected", date, unit: unit), y: .value("Value", value))
                .foregroundStyle(color)
                .symbolSize(110)
        }
    }
}

struct ChartCallout: View {
    let title: String
    let text: String
    let color: Color

    var body: some View {
        VStack(spacing: 1) {
            Text(text).font(.caption.bold()).monospacedDigit()
            Text(title).font(.caption2).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(.regularMaterial, in: .rect(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(color.opacity(0.6), lineWidth: 1))
    }
}

extension View {
    /// Tap a chart to select the nearest x date; tap the same date again to clear it.
    func tapToSelect(_ dates: [Date], _ selection: Binding<Date?>, enabled: Bool = true) -> some View {
        chartOverlay { proxy in
            if enabled {
                GeometryReader { geo in
                    Rectangle().fill(.clear).contentShape(Rectangle())
                        .onTapGesture { location in
                            guard let frame = proxy.plotFrame,
                                  let tapped = proxy.value(atX: location.x - geo[frame].minX, as: Date.self),
                                  let nearest = dates.min(by: { abs($0.timeIntervalSince(tapped)) < abs($1.timeIntervalSince(tapped)) })
                            else { return }
                            selection.wrappedValue = selection.wrappedValue == nearest ? nil : nearest
                        }
                        .sensoryFeedback(.selection, trigger: selection.wrappedValue)
                }
            }
        }
    }
}
