import SwiftData
import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(\.modelContext) private var context
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @AppStorage(Prefs.weightUnit) private var unit = WeightUnit.current.rawValue
    @AppStorage(Prefs.weeklySummary) private var weeklySummary = false

    @Query(SettingsView.firstFood) private var anyFood: [FoodEntry]

    @State private var exportDoc: ExportFile?
    @State private var exportType = UTType.json
    @State private var exportName = ""
    @State private var confirmRestore = false
    @State private var importing = false
    @State private var picked: URL?
    @State private var message: String?
    @State private var notificationsOff = false

    /// One entry is enough to know there's something to export.
    private static let firstFood: FetchDescriptor<FoodEntry> = {
        var d = FetchDescriptor<FoodEntry>()
        d.fetchLimit = 1
        return d
    }()

    var body: some View {
        NavigationStack {
            Form {
                Section("Recovery") {
                    Stepper(value: $sleepTarget, in: 5...12, step: 0.25) {
                        HStack(spacing: 12) {
                            IconChip(symbol: "moon.zzz.fill", color: Theme.sleep)
                            LabeledContent("Sleep target", value: formatted(sleepTarget, 2, "h"))
                        }
                    }
                }
                Section {
                    Toggle(isOn: Binding(get: { weeklySummary }, set: setWeeklySummary)) {
                        HStack(spacing: 12) {
                            IconChip(symbol: "calendar", color: Theme.load)
                            Text("Sunday summary")
                        }
                    }
                    NavigationLink { WeekView() } label: {
                        HStack(spacing: 12) {
                            IconChip(symbol: "chart.bar.doc.horizontal", color: Theme.load)
                            Text("This week")
                        }
                    }
                } header: {
                    Text("Weekly summary")
                } footer: {
                    Text("A notification on Sunday at 6 PM with your week in one line: sessions, sets, average sleep and each day's call. It uses what Strain knew when you last opened it.")
                }
                Section("Units") {
                    Picker("Weights", selection: $unit) {
                        ForEach(WeightUnit.allCases) { Text($0.label).tag($0.rawValue) }
                    }
                }
                Section("Exercises") {
                    NavigationLink { ExercisesView() } label: {
                        HStack(spacing: 12) {
                            IconChip(symbol: "dumbbell.fill", color: Theme.strength)
                            Text("Manage exercises")
                        }
                    }
                    NavigationLink { RoutinesView() } label: {
                        HStack(spacing: 12) {
                            IconChip(symbol: "list.number", color: Theme.strength)
                            Text("Routines")
                        }
                    }
                }
                Section {
                    Button("Export full backup (JSON)", systemImage: "square.and.arrow.up") { export(json: true) }
                    Button("Export sets (CSV)", systemImage: "tablecells") { export(json: false) }
                    Button("Export food log (CSV)", systemImage: "fork.knife") { exportFood() }
                        .disabled(anyFood.isEmpty)
                    Button("Export sleep nights (CSV)", systemImage: "bed.double") { exportHealth(sleep: true) }
                        .disabled(health.snapshot?.sleepNights.isEmpty ?? true)
                    Button("Export Apple Health workouts (CSV)", systemImage: "figure.run") { exportHealth(sleep: false) }
                        .disabled(health.snapshot?.workouts.isEmpty ?? true)
                    Button("Restore from backup", systemImage: "square.and.arrow.down") { confirmRestore = true }
                } header: {
                    Text("Backup")
                } footer: {
                    Text("Files are saved where you choose in the Files app. Back up before deleting or reinstalling the app: deleting it erases your log.")
                }
                #if DEBUG && targetEnvironment(simulator)
                Section {
                    Toggle("Use sample data", isOn: $sampleData)
                } header: {
                    Text("Developer (simulator only)")
                } footer: {
                    Text("Replaces Apple Health with invented numbers so you can try the app in the simulator. Never available on a phone.")
                }
                #endif
                Section {
                    NavigationLink { HowItWorksView() } label: {
                        HStack(spacing: 12) {
                            IconChip(symbol: "questionmark.circle.fill", color: .secondary)
                            Text("How this works")
                        }
                    }
                    // Hands the public repo link to the system share sheet; the app itself stays offline.
                    ShareLink(item: URL(string: "https://m3gabraintin-c.github.io/strain-ios/")!,
                              subject: Text("Strain"),
                              message: Text("Strain: a free, private training app. Open the link to start logging in your browser; the iPhone app adds Apple Watch recovery.")) {
                        HStack(spacing: 12) {
                            IconChip(symbol: "square.and.arrow.up", color: Theme.load)
                            Text("Share Strain")
                        }
                    }
                    .tint(.primary)
                } footer: {
                    Text("Shares a link anyone can open to start using Strain in their browser.")
                }
            }
            .navigationTitle("Settings")
            .fileExporter(isPresented: Binding(get: { exportDoc != nil }, set: { if !$0 { exportDoc = nil } }),
                          document: exportDoc, contentType: exportType, defaultFilename: exportName) { result in
                if case .failure(let error) = result { message = "Export failed: \(error.localizedDescription)" }
            }
            .confirmationDialog("Restore from a backup?", isPresented: $confirmRestore, titleVisibility: .visible) {
                Button("Choose backup file") { importing = true }
            } message: {
                Text("Entries in the backup are added, and entries already here with the same ID are replaced by the backup's version. Nothing else is deleted, and restoring twice won't create duplicates.")
            }
            .sheet(isPresented: $importing, onDismiss: restorePicked) {
                BackupPicker { url in
                    picked = url
                    // The picker closes itself, and the sheet's onDismiss can run before the file arrives here.
                    if importing { importing = false } else { restorePicked() }
                }
                .ignoresSafeArea()
            }
            .alert("Notifications are off", isPresented: $notificationsOff) {
                Button("OK") {}
            } message: {
                Text("Strain can't send the Sunday summary. Turn on notifications for Strain in the Settings app, then try again.")
            }
            .alert("Backup", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
                Button("OK") {}
            } message: { Text(message ?? "") }
        }
    }

    private func setWeeklySummary(_ on: Bool) {
        guard on else {
            weeklySummary = false
            WeeklySummaryNotifier.shared.cancel()
            return
        }
        Task {
            if await WeeklySummaryNotifier.shared.requestPermission() {
                weeklySummary = true   // scheduled when Strain goes to the background
            } else {
                weeklySummary = false
                notificationsOff = true
            }
        }
    }

    private func export(json: Bool) {
        let date = Calendar.autoupdatingCurrent.dayKey()
        do {
            if json {
                exportDoc = ExportFile(data: try Backup.make(from: context, sleepTargetHours: sleepTarget).encoded())
                exportType = .json
                // With the time, a second backup on the same day is a new file instead of replacing the first.
                let time = Calendar.autoupdatingCurrent.dateComponents([.hour, .minute], from: .now)
                exportName = "Strain-Backup-\(date)-" + String(format: "%02d%02d", time.hour ?? 0, time.minute ?? 0)
            } else {
                exportDoc = ExportFile(data: Data(try Backup.csv(from: context).utf8))
                exportType = .commaSeparatedText
                exportName = "Strain-Sets-\(date)"
            }
        } catch {
            message = "Export failed: \(error.localizedDescription)"
        }
    }

    private func exportFood() {
        do {
            exportDoc = ExportFile(data: Data(try Backup.foodCSV(from: context).utf8))
            exportType = .commaSeparatedText
            exportName = "Strain-Food-\(Calendar.autoupdatingCurrent.dayKey())"
        } catch {
            message = "Export failed: \(error.localizedDescription)"
        }
    }

    /// Sleep and workouts as read from Apple Health (the last \(HealthModel.historyDays) days), for a spreadsheet.
    private func exportHealth(sleep: Bool) {
        guard let s = health.snapshot else { return }
        let date = Calendar.autoupdatingCurrent.dayKey()
        exportDoc = ExportFile(data: Data((sleep ? HealthCSV.sleep(s) : HealthCSV.workouts(s)).utf8))
        exportType = .commaSeparatedText
        exportName = (s.isSample ? "SAMPLE-" : "") + (sleep ? "Strain-Sleep-" : "Strain-Workouts-") + date
    }

    /// Runs once the file picker has closed, so the result alert isn't lost behind it.
    /// No file means it was cancelled, or the file hasn't arrived yet.
    private func restorePicked() {
        guard let url = picked else { return }
        picked = nil
        do {
            let backup = try Backup.decode(Data(contentsOf: url))
            let added = try backup.restore(into: context)
            sleepTarget = backup.sleepTargetHours
            message = "Restore complete. \(added) new entries added; matching entries updated."
        } catch {
            message = "Restore failed: \(error.localizedDescription)"
        }
    }
}

/// The system file picker for a backup. SwiftUI's `fileImporter` showed the files but ignored taps on them
/// (found by StrainUITests), so this uses UIKit's picker. It hands over a copy of the file, or nil when cancelled.
private struct BackupPicker: UIViewControllerRepresentable {
    let done: (URL?) -> Void

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json], asCopy: true)
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ picker: UIDocumentPickerViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(done: done) }

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let done: (URL?) -> Void
        init(done: @escaping (URL?) -> Void) { self.done = done }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { done(urls.first) }
        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { done(nil) }
    }
}
