import SwiftData
import SwiftUI
import StrainCore

/// A daily "How do you feel?" answer. Lets people without an Apple Watch get advice: sleep plus a check-in
/// are enough for a recommendation on day one. `sleepHours` is typed sleep, used when Apple Health has none.
@Model
final class CheckIn {
    @Attribute(.unique) var day: String   // "2026-03-01" (Calendar.dayKey)
    var sleepQuality: Int                 // 1 terrible ... 5 great
    var energy: Int                       // 1 very low ... 5 very high
    var soreness: Int                     // 1 none ... 5 very sore
    var sleepHours: Double?
    var updatedAt: Date

    init(day: String, sleepQuality: Int = 3, energy: Int = 3, soreness: Int = 1, sleepHours: Double? = nil, updatedAt: Date = .now) {
        self.day = day
        self.sleepQuality = sleepQuality
        self.energy = energy
        self.soreness = soreness
        self.sleepHours = sleepHours
        self.updatedAt = updatedAt
    }

    var feel: Double { RecommendationEngine.feelScore(sleepQuality: sleepQuality, energy: energy, soreness: soreness) }

    static let sleepWords = ["Terrible", "Poor", "OK", "Good", "Great"]
    static let energyWords = ["Very low", "Low", "Normal", "High", "Very high"]
    static let sorenessWords = ["None", "Mild", "Moderate", "Sore", "Very sore"]
}

extension Calendar {
    /// Inverse of `dayKey`.
    func date(fromKey key: String) -> Date? {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }
}

/// Today's check-in, or a prompt to do it. Shown on Today.
struct CheckInCard: View {
    let checkIn: CheckIn?
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            Card {
                CardHeader(title: "How do you feel?", symbol: "face.smiling", color: Theme.recovery, showsChevron: true)
                if let c = checkIn {
                    Caption("Sleep \(CheckIn.sleepWords[c.sleepQuality - 1].lowercased()) · energy \(CheckIn.energyWords[c.energy - 1].lowercased()) · soreness \(CheckIn.sorenessWords[c.soreness - 1].lowercased())"
                            + (c.sleepHours.map { " · slept \(formatted($0, 1, "h"))" } ?? ""))
                } else {
                    Text("Check in now: three quick questions. With last night's sleep, that's enough for today's advice, even without a watch.")
                        .font(.subheadline)
                }
            }
        }
        .buttonStyle(CardButtonStyle())
        .accessibilityHint(checkIn == nil ? "Opens the check-in" : "Edits today's check-in")
    }
}

struct CheckInView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(HealthModel.self) private var health
    @Query private var checkIns: [CheckIn]

    @State var day: Date
    @State private var sleepQuality = 3
    @State private var energy = 3
    @State private var soreness = 1
    @State private var sleepText = ""
    @State private var loadedKey = ""

    private var calendar: Calendar { .autoupdatingCurrent }
    private var key: String { calendar.dayKey(day) }
    private var existing: CheckIn? { checkIns.first { $0.day == key } }
    private var healthSleep: Double? { health.snapshot?.days[calendar.startOfDay(for: day)]?.sleepHours }

    var body: some View {
        NavigationStack {
            Form {
                DatePicker("Day", selection: $day, in: ...Date.now, displayedComponents: .date)
                question("How did you sleep?", CheckIn.sleepWords, $sleepQuality)
                question("How is your energy?", CheckIn.energyWords, $energy)
                question("How sore are you?", CheckIn.sorenessWords, $soreness)
                Section {
                    if let healthSleep {
                        LabeledContent("Apple Health", value: formatted(healthSleep, 1, "h"))
                    } else {
                        TextField("Hours asleep, e.g. 7.5", text: $sleepText)
                            .keyboardType(.decimalPad)
                    }
                } header: {
                    Text("Sleep last night")
                } footer: {
                    Text(healthSleep == nil
                         ? "No sleep in Apple Health for this night, so type it if you know it. Sleep and this check-in are enough for advice."
                         : "Apple Health's number is used.")
                }
                if existing != nil {
                    Section {
                        Button("Delete this check-in", role: .destructive) {
                            if let e = existing { context.delete(e); try? context.save() }
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle("Check-in")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save).disabled(sleepInvalid) }
            }
            .onAppear(perform: load)
            .onChange(of: day) { load() }
        }
    }

    private var typedSleep: Double? { Double(sleepText.replacingOccurrences(of: ",", with: ".")) }
    private var sleepInvalid: Bool {
        guard !sleepText.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        return typedSleep.map { !(0...24).contains($0) } ?? true
    }

    private func question(_ title: String, _ words: [String], _ value: Binding<Int>) -> some View {
        Section(title) {
            Picker(title, selection: value) {
                ForEach(1...5, id: \.self) { Text(words[$0 - 1]).tag($0) }
            }
            .pickerStyle(.inline)
            .labelsHidden()
        }
    }

    private func load() {
        guard loadedKey != key else { return }
        loadedKey = key
        if let e = existing {
            sleepQuality = e.sleepQuality; energy = e.energy; soreness = e.soreness
            sleepText = e.sleepHours.map { $0.formatted(.number.precision(.fractionLength(0...2))) } ?? ""
        } else {
            sleepQuality = 3; energy = 3; soreness = 1; sleepText = ""
        }
    }

    private func save() {
        let c = existing ?? { let n = CheckIn(day: key); context.insert(n); return n }()
        c.sleepQuality = sleepQuality
        c.energy = energy
        c.soreness = soreness
        c.sleepHours = healthSleep == nil ? typedSleep : c.sleepHours
        c.updatedAt = .now
        try? context.save()
        dismiss()
    }
}
