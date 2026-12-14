import SwiftUI
import WidgetKit
import StrainCore

/// Home and lock screen widget: today's call and its main reason.
/// Reads only what the app last wrote to the shared App Group store; no Health, no network.
@main
struct StrainWidgets: WidgetBundle {
    var body: some Widget { TodayWidget() }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TodayWidget", provider: TodayProvider()) { entry in
            TodayWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
                .widgetURL(URL(string: "strain://today"))
        }
        .configurationDisplayName("Today's call")
        .description("Do more, keep it steady or do less, with the main reason.")
        .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryInline])
    }
}

struct TodayEntry: TimelineEntry {
    let date: Date
    /// nil when the app hasn't worked out a call today yet.
    let snapshot: TodayWidgetSnapshot?
}

struct TodayProvider: TimelineProvider {
    private var calendar: Calendar { .autoupdatingCurrent }

    func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: .now, snapshot: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        let now = Date.now
        completion(TodayEntry(date: now, snapshot: context.isPreview ? .sample : current(at: now)))
    }

    /// One entry now, and one at midnight so yesterday's call is never shown as today's.
    /// The app asks WidgetKit to reload whenever the call changes, for example after a check-in.
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let now = Date.now
        let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))!
        completion(Timeline(entries: [TodayEntry(date: now, snapshot: current(at: now)),
                                      TodayEntry(date: midnight, snapshot: current(at: midnight))],
                            policy: .atEnd))
    }

    private func current(at date: Date) -> TodayWidgetSnapshot? {
        guard let s = TodayWidgetStore().read(), s.day == dayKey(date) else { return nil }
        return s
    }

    private func dayKey(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

struct TodayWidgetView: View {
    let entry: TodayEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        switch family {
        case .accessoryInline: inline
        case .accessoryRectangular: rectangular
        default: small
        }
    }

    private var title: String { entry.snapshot?.title ?? "Open Strain" }
    private var reason: String {
        entry.snapshot?.reason ?? "Open Strain to see today's call."
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Image(systemName: symbol).font(.title2).foregroundStyle(tint)
                Spacer(minLength: 0)
                if let r = entry.snapshot?.recovery {
                    Text("\(r)").font(.headline.monospacedDigit()).foregroundStyle(tint)
                        .accessibilityLabel("Recovery \(r) out of 100")
                }
            }
            Text(title).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
            Text(reason).font(.caption).foregroundStyle(.secondary).lineLimit(4)
            Spacer(minLength: 0)
            if entry.snapshot?.isSample == true {
                Text("SAMPLE DATA").font(.caption2.bold()).foregroundStyle(.orange)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            Label(title, systemImage: symbol).font(.headline).widgetAccentable()
            Text(reason).font(.caption).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var inline: some View {
        Label(title, systemImage: symbol)
    }

    private var symbol: String {
        switch entry.snapshot?.call {
        case .doMore: "arrow.up.circle.fill"
        case .keepSteady: "equal.circle.fill"
        case .doLess: "arrow.down.circle.fill"
        case .rest: "bed.double.circle.fill"
        case .buildingBaseline: "hourglass"
        case .notEnoughData, nil: "questionmark.circle"
        }
    }

    /// Same colours as the app's Theme.good / okay / low / rest / sleep.
    private var tint: Color {
        switch entry.snapshot?.call {
        case .doMore: Color(red: 0.24, green: 0.82, blue: 0.52)
        case .keepSteady: Color(red: 1.00, green: 0.76, blue: 0.20)
        case .doLess: Color(red: 1.00, green: 0.40, blue: 0.34)
        case .rest: Color(red: 0.65, green: 0.55, blue: 0.98)
        case .buildingBaseline: Color(red: 0.49, green: 0.49, blue: 0.97)
        case .notEnoughData, nil: .secondary
        }
    }
}

#Preview(as: .systemSmall) { TodayWidget() } timeline: {
    TodayEntry(date: .now, snapshot: .sample)
    TodayEntry(date: .now, snapshot: nil)
}

#Preview(as: .accessoryRectangular) { TodayWidget() } timeline: {
    TodayEntry(date: .now, snapshot: .sample)
}
