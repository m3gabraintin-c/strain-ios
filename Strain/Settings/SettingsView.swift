import SwiftData
import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(\.modelContext) private var context
    @Environment(HealthModel.self) private var health
    @AppStorage(Prefs.sleepTarget) private var sleepTarget = 8.5
    @AppStorage(Prefs.sampleData) private var sampleData = false
    @AppStorage(Prefs.weightUnit) private var unit = WeightUnit.current.rawValue

    @State private var exportDoc: ExportFile?
    @State private var exportType = UTType.json
    @State private var exportName = ""
    @State private var confirmRestore = false
    @State private var importing = false
    @State private var message: String?
    @State private var pickingFolder = false
    @AppStorage(AutoBackup.lastKey) private var autoLast = 0.0
    @AppStorage(AutoBackup.bookmarkKey) private var autoBookmark: Data?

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
                autoBackupSection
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
            .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { restore($0) }
            .alert("Backup", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
                Button("OK") {}
            } message: { Text(message ?? "") }
        }
    }

    private var autoBackupSection: some View {
        let last = autoLast > 0 ? Date(timeIntervalSinceReferenceDate: autoLast) : nil
        return Section {
            if autoBookmark != nil {
                LabeledContent("Folder", value: AutoBackup.folderName() ?? "Unavailable")
                LabeledContent("Last backup", value: last?.formatted(date: .abbreviated, time: .shortened) ?? "Never")
                if AutoBackup.isStale(last: last, now: .now) {
                    Label("No automatic backup in over \(Int(AutoBackup.staleDays)) days. Open Strain on a Sunday, or back up now.",
                          systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                }
                Button("Back up now", systemImage: "arrow.clockwise") { runAutoBackup() }
                Button("Change folder", systemImage: "folder") { pickingFolder = true }
                Button("Turn off weekly backup", role: .destructive) { AutoBackup.turnOff() }
            } else {
                Button("Choose folder for weekly backup", systemImage: "folder.badge.plus") { pickingFolder = true }
            }
        } header: {
            Text("Automatic backup")
        } footer: {
            Text("Every Sunday, the first time you open Strain, a full JSON backup is saved to this folder. The newest \(AutoBackup.keep) are kept; older automatic backups are deleted. Restore one with \"Restore from backup\".")
        }
        // A separate view from the restore importer: two file importers on one view clash.
        .fileImporter(isPresented: $pickingFolder, allowedContentTypes: [.folder]) { result in
            do {
                try AutoBackup.setFolder(result.get())
                runAutoBackup()
            } catch {
                message = "Couldn't use that folder: \(error.localizedDescription)"
            }
        }
    }

    private func runAutoBackup() {
        do { try AutoBackup.run(context: context, force: true) } catch { message = "Backup failed: \(error.localizedDescription)" }
    }

    private func export(json: Bool) {
        let date = Calendar.autoupdatingCurrent.dayKey()
        do {
            if json {
                exportDoc = ExportFile(data: try Backup.make(from: context, sleepTargetHours: sleepTarget).encoded())
                exportType = .json
                exportName = "Strain-Backup-\(date)"
            } else {
                exportDoc = ExportFile(data: Data(try Backup.csv(from: context).utf8))
                exportType = .commaSeparatedText
                exportName = "Strain-Sets-\(date)"
            }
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

    private func restore(_ result: Result<URL, Error>) {
        do {
            let url = try result.get()
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            let backup = try Backup.decode(Data(contentsOf: url))
            let added = try backup.restore(into: context)
            sleepTarget = backup.sleepTargetHours
            message = "Restore complete. \(added) new entries added; matching entries updated."
        } catch {
            message = "Restore failed: \(error.localizedDescription)"
        }
    }
}
