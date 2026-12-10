import SwiftUI

struct HowItWorksView: View {
    var body: some View {
        List {
            Section {
                Text("These are adjustable training heuristics, not medical advice. They can't diagnose anything. If you feel unwell, rest and talk to a health professional.")
                    .font(.callout.bold())
            }
            Section("Baseline") {
                Text("Your baseline is the previous 28 days, not counting today. Strain only recommends once at least 14 of those days have at least two of HRV, resting heart rate and sleep. Until then it shows “Building your baseline (X/14 days)”.")
            }
            Section("Recovery (0–100)") {
                Text("HRV, 40%: 50 at your baseline average, +25 for each standard deviation above it, −25 for each below.")
                Text("Resting heart rate, 30%: the same scale, inverted. Lower than usual scores higher.")
                Text("Sleep, 30%: last night's asleep hours ÷ your sleep target × 100. Only asleep stages count, not time in bed or awake. Sleep counts for the day you wake up.")
                Text("Each part is limited to 0–100. If one is missing, the others are re-weighted. With fewer than two, there's no score. If your baseline doesn't vary at all, that part scores 50.")
            }
            Section("Load") {
                Text("Uses complete days ending yesterday.")
                Text("Activity ratio = 7-day average active energy ÷ 28-day average.")
                Text("Strength ratio = 7-day average of (session minutes × effort) ÷ 28-day average. Rest days count as 0. Ignored until you have 14 days of log history, or if the 28-day average is 0.")
                Text("Load ratio = the higher of the two. If neither exists, the recommendation uses recovery alone and says so.")
            }
            Section("Result") {
                Text("Recovery 67 or more: Do more.\nRecovery 34 up to 67: Keep it steady.\nRecovery below 34: Do less.")
                Text("Load ratio above 1.3: one level easier. Above 1.5: always Do less.")
                Text("“I'm sick, sore or injured” overrides everything: Rest today.")
            }
            Section("Privacy") {
                Text("Strain only reads Apple Health, never writes to it, and has no network code. Your data stays on this phone unless you export a backup.")
            }
        }
        .navigationTitle("How this works")
    }
}
