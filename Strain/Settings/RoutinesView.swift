import SwiftData
import SwiftUI

/// Saved routines: an ordered list of exercises each, picked on the Log screen.
struct RoutinesView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Routine.createdAt) private var routines: [Routine]
    @Query private var exercises: [Exercise]
    @State private var editing: Routine?
    @State private var adding = false

    var body: some View {
        List {
            if routines.isEmpty {
                Text("A routine is a list of exercises you do together, like \"Push day\". Pick it on the Log screen to see just those exercises, in order.")
                    .foregroundStyle(.secondary)
            }
            ForEach(routines) { r in
                Button { editing = r } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(r.name).foregroundStyle(.primary)
                        Text(names(r)).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                    }
                }
            }
            .onDelete { idx in
                for i in idx { context.delete(routines[i]) }
                try? context.save()
            }
        }
        .navigationTitle("Routines")
        .toolbar { Button("Add routine", systemImage: "plus") { adding = true } }
        .sheet(item: $editing) { RoutineEditor(routine: $0) }
        .sheet(isPresented: $adding) { RoutineEditor(routine: nil) }
    }

    private func names(_ r: Routine) -> String {
        let list = r.exerciseIDs.compactMap { id in exercises.first { $0.id == id }?.name }
        return list.isEmpty ? "No exercises" : list.joined(separator: ", ")
    }
}

struct RoutineEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<Exercise> { !$0.isArchived }, sort: \Exercise.createdAt) private var exercises: [Exercise]
    let routine: Routine?
    @State private var name = ""
    @State private var ids: [UUID] = []

    var body: some View {
        NavigationStack {
            Form {
                TextField("Name, e.g. Push day", text: $name)
                Section {
                    if ids.isEmpty { Text("Tap exercises below to add them.").foregroundStyle(.secondary) }
                    ForEach(ids, id: \.self) { id in
                        Text(exercises.first { $0.id == id }?.name ?? "Archived exercise")
                    }
                    .onMove { ids.move(fromOffsets: $0, toOffset: $1) }
                    .onDelete { ids.remove(atOffsets: $0) }
                } header: {
                    Text("In this routine")
                } footer: {
                    Text("Touch and hold to reorder. Swipe left to remove.")
                }
                Section("Add exercises") {
                    ForEach(exercises.filter { !ids.contains($0.id) }) { ex in
                        Button { ids.append(ex.id) } label: {
                            Label(ex.name, systemImage: "plus.circle").foregroundStyle(.primary)
                        }
                    }
                }
            }
            .navigationTitle(routine == nil ? "New routine" : "Edit routine")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let trimmed = name.trimmingCharacters(in: .whitespaces)
                        if let routine {
                            routine.name = trimmed; routine.exerciseIDs = ids
                        } else {
                            context.insert(Routine(name: trimmed, exerciseIDs: ids))
                        }
                        try? context.save()
                        dismiss()
                    }
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || ids.isEmpty)
                }
            }
            .onAppear { if let routine { name = routine.name; ids = routine.exerciseIDs } }
        }
    }
}
