import SwiftData
import SwiftUI
import StrainCore
import UserNotifications

// The opt-in Sunday 6 PM summary. Strain has no background refresh, so the notification is rescheduled
// each time the app goes to the background, with the week as Strain knew it then.

extension WeeklySummaryMath {
    /// The week ending on `lastDay`, from the log, check-ins and Apple Health, the same inputs Today uses.
    @MainActor
    static func summarize(lastDay: Date, now: Date = .now, sessions: [TrainingSession], checkIns: [CheckIn],
                          health: HealthSnapshot?, sickDayKey: String, sleepTarget: Double,
                          calendar: Calendar = .autoupdatingCurrent) -> WeekSummary {
        let strength = StrengthInput(sessions: sessions, checkIns: checkIns, calendar: calendar)
        let days = strength.merged(into: health?.days ?? [:], calendar: calendar)
        // Only today's sick toggle is stored, so earlier sick days can't be counted.
        let sick = calendar.date(fromKey: sickDayKey).map { Set([calendar.startOfDay(for: $0)]) } ?? []
        return summarize(lastDay: lastDay, now: now,
                         sessions: sessions.map { LoggedSession(date: $0.date, sets: $0.sets.count) },
                         days: days, firstLogDay: strength.firstLogDay, sickDays: sick,
                         engine: RecommendationEngine(calendar: calendar, sleepTargetHours: sleepTarget))
    }
}

/// Schedules the Sunday notification and opens the Week screen when it's tapped.
@MainActor @Observable
final class WeeklySummaryNotifier: NSObject, UNUserNotificationCenterDelegate {
    static let shared = WeeklySummaryNotifier()
    static let id = "weeklySummary"

    /// Set when the notification is tapped; RootView shows the Week screen.
    var showWeek = false

    private var center: UNUserNotificationCenter { .current() }

    /// Asks for permission. Returns false if the person declines or turned notifications off for Strain.
    func requestPermission() async -> Bool {
        (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
    }

    /// Replaces any pending summary with one for the coming Sunday 6 PM.
    func schedule(_ summary: WeekSummary, at fire: Date, calendar: Calendar = .autoupdatingCurrent) {
        let content = UNMutableNotificationContent()
        content.title = "Your week in Strain"
        content.body = summary.line
        content.sound = .default
        let parts = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
        let request = UNNotificationRequest(identifier: Self.id, content: content,
                                            trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false))
        center.add(request)
    }

    func cancel() {
        center.removePendingNotificationRequests(withIdentifiers: [Self.id])
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let isWeekly = response.notification.request.identifier == Self.id
        Task { @MainActor in
            if isWeekly { self.showWeek = true }
            completionHandler()
        }
    }

    /// Shows the banner even when Strain is open.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}

/// The week's numbers: what the Sunday notification says, in more detail.
struct WeekView: View {
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sickDay) private var sickDay = ""
    @Query private var sessions: [TrainingSession]
    @Query private var checkIns: [CheckIn]

    private var calendar: Calendar { .autoupdatingCurrent }

    var body: some View {
        let lastDay = WeeklySummaryMath.weekLastDay(containing: .now, calendar: calendar)
        let s = WeeklySummaryMath.summarize(lastDay: lastDay, sessions: sessions, checkIns: checkIns,
                                            health: health.snapshot, sickDayKey: sickDay, sleepTarget: sleepTarget,
                                            calendar: calendar)
        List {
            Section {
                Text(s.line)
            } header: {
                Text(range(s))
            } footer: {
                if calendar.startOfDay(for: .now) < s.lastDay {
                    Text("The week isn't over yet, so this counts up to today.")
                }
            }
            Section("Training") {
                LabeledContent("Sessions", value: "\(s.sessions)")
                LabeledContent("Sets", value: "\(s.sets)")
            }
            Section {
                LabeledContent("Average sleep", value: formatted(s.averageSleepHours, 1, "h"))
                LabeledContent("Nights with sleep", value: "\(s.sleepNights) of 7")
            } header: {
                Text("Sleep")
            } footer: {
                Text("Asleep time from Apple Health, or the hours you typed in a check-in on nights Health has none.")
            }
            Section {
                ForEach(Advice.allCases, id: \.self) { a in
                    LabeledContent {
                        Text(days(s.days(a)))
                    } label: {
                        Label(a.text.localized, systemImage: a.symbol).foregroundStyle(a.tint)
                    }
                }
            } header: {
                Text("Daily calls")
            } footer: {
                Text("Each day's call worked out the same way as Today, from that day's data. Days without enough data aren't counted.")
            }
        }
        .monospacedDigit()
        .navigationTitle("This week")
    }

    private func range(_ s: WeekSummary) -> String {
        let f = Date.FormatStyle().day().month(.abbreviated)
        return "\(s.firstDay.formatted(f)) – \(s.lastDay.formatted(f))"
    }

    private func days(_ n: Int) -> String { n == 1 ? "1 day" : "\(n) days" }
}
