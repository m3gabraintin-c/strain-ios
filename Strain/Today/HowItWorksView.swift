import SwiftUI

struct HowItWorksView: View {
    var body: some View {
        List {
            Section {
                Text("These are adjustable training heuristics, not medical advice. They can't diagnose anything. If you feel unwell, rest and talk to a health professional.")
                    .font(.callout.bold())
            }
            Section("Baseline") {
                Text("Heart rate variability and resting heart rate are compared with your own usual: the previous 28 days, not counting today. They count once at least 14 of those days have at least two of heart rate variability, resting heart rate and sleep.")
                Text("Sleep and the daily check-in don't need a baseline, so with both you get advice from day one, with or without a watch.")
            }
            Section("Recovery (0–100)") {
                Text("Heart rate variability, 40%: 50 at your usual, +25 for each standard deviation above it, −25 for each below.")
                Text("Resting heart rate, 30%: the same scale, inverted. Lower than usual scores higher.")
                Text("Sleep, 30%: on nights with sleep stages from an Apple Watch, the sleep quality score (duration is 40% of it, plus deep sleep, REM and time awake); otherwise last night's asleep hours ÷ your sleep target × 100. Only asleep stages count, not time in bed or awake. Sleep counts for the day you wake up. Nights with no sleep in Apple Health use the hours you type in a check-in.")
                Text("How you feel, 30%: your check-in answers (sleep quality, energy, soreness, each 1–5) as 0–100. Soreness counts against you.")
                Text("Each part is limited to 0–100. If one is missing, the others count more. With fewer than two, there's no score. If your baseline doesn't vary at all, that part scores 50.")
            }
            Section("Load") {
                Text("Uses complete days ending yesterday.")
                Text("Activity ratio = 7-day average active energy ÷ 28-day average.")
                Text("Strength ratio = 7-day average of (session minutes × effort) ÷ 28-day average. Rest days count as 0. Ignored until you have 14 days of log history, or if the 28-day average is 0.")
                Text("Load ratio = the higher of the two. If neither exists, the recommendation uses recovery alone and says so.")
            }
            Section("Result") {
                Text("Recovery 67 or more: Do more.\nRecovery 34 up to 67: Keep it steady.\nRecovery below 34: Do less.")
                Text("Last 7 days more than 30% above your usual training (load ratio above 1.3): one level easier. More than 50% above: always Do less.")
                Text("“I'm sick, sore or injured” overrides everything: Rest today.")
            }
            Section("Sleep") {
                Text("Sleep consistency: from the last 14 nights with sleep (at least 3; nights with no sleep are left out, not counted as zero), the standard deviation of the time you fell asleep and of the time you woke, in minutes. Times are measured from noon, so 11 pm and 1 am average to midnight rather than noon. The average of the two is the variation: up to 30 minutes is steady, up to 60 fairly steady, more is irregular.")
            }
            Section("Weekly summary") {
                Text("Monday to Sunday. Sessions count when they have at least one set. Average sleep uses only nights with sleep. Each day's call is worked out from that day's data, the same way as Today; days without enough data aren't counted. Only today's sick toggle is kept, so earlier sick days show their usual call.")
            }
            Section("Privacy") {
                Text("Strain only reads Apple Health, never writes to it, and has no network code. Your data stays on this phone unless you export a backup.")
            }
        }
        .navigationTitle("How this works")
    }
}
