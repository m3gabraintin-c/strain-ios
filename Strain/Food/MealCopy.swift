import SwiftData
import SwiftUI
import StrainCore

/// Copying a meal from another day (web: food-copy.js).
enum MealCopy {
    /// Adds copies of the entries to a day, in the order they were logged. The originals stay as they are. Returns the copies' ids.
    static func add(_ entries: [FoodEntry], to day: String, now: Date = .now, in context: ModelContext) -> Set<UUID> {
        var ids = Set<UUID>()
        for (i, entry) in entries.sorted(by: { $0.createdAt < $1.createdAt }).enumerated() {
            var copy = EntryCopy(entry)
            copy.id = UUID()
            copy.day = day
            copy.createdAt = now.addingTimeInterval(Double(i) / 1000)   // a millisecond apart keeps their order
            copy.restore(into: context)
            ids.insert(copy.id)
        }
        return ids
    }

    /// Takes the copies back out, skipping any already deleted.
    static func remove(_ ids: Set<UUID>, from context: ModelContext) {
        for id in ids {
            for entry in (try? context.fetch(FetchDescriptor<FoodEntry>(predicate: #Predicate { $0.id == id }))) ?? [] { context.delete(entry) }
        }
        try? context.save()
    }

    /// "1 food" or "3 foods".
    static func count(_ n: Int) -> String { n == 1 ? "1 food" : "\(n) foods" }

    @MainActor static func addWithUndo(_ entries: [FoodEntry], to day: String, meal: Meal, in context: ModelContext, undo: UndoCenter) {
        let ids = add(entries, to: day, in: context)
        undo.offer("Copied \(count(ids.count)) to \(meal.label.lowercased())") { remove(ids, from: context) }
    }
}

/// Pick a day, see what that meal was, and copy it.
struct MealCopySheet: View {
    let request: AddRequest
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(UndoCenter.self) private var undo
    @Query private var allEntries: [FoodEntry]
    @State private var date: Date

    init(request: AddRequest, source: String) {
        self.request = request
        _date = State(initialValue: Calendar.autoupdatingCurrent.date(fromKey: source) ?? .now)
    }

    var body: some View {
        let source = Calendar.autoupdatingCurrent.dayKey(date), name = request.meal.label.lowercased()
        let items = source == request.day ? [] : allEntries.filter { $0.day == source && $0.meal == request.meal }.sorted { $0.createdAt < $1.createdAt }
        NavigationStack {
            Form {
                Section { DatePicker("Day to copy from", selection: $date, in: ...Date.now, displayedComponents: .date) }
                Section {
                    if items.isEmpty {
                        Text(source == request.day ? "That's the day you're copying to. Pick another one." : "No \(name) logged on \(dayText(date)).")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(items) { e in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(e.name)
                                if let p = e.portionText { Text(p).font(.caption).foregroundStyle(.secondary) }
                            }
                            Spacer()
                            Text(FoodPrefs.text(e.kcal)).monospacedDigit()
                        }
                        .accessibilityElement(children: .combine)
                    }
                } footer: {
                    if !items.isEmpty { Text("\(FoodPrefs.text(items.reduce(0) { $0 + $1.kcal })) in all") }
                }
                Section {
                    Button(items.isEmpty ? "Copy" : "Copy \(MealCopy.count(items.count)) to \(name)") {
                        MealCopy.addWithUndo(items, to: request.day, meal: request.meal, in: context, undo: undo)
                        dismiss()
                    }
                    .bold()
                    .disabled(items.isEmpty)
                }
            }
            .navigationTitle("Copy from a date")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
    }
}
