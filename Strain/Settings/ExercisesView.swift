import SwiftData
import SwiftUI

struct ExercisesView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Exercise.createdAt) private var exercises: [Exercise]
    @State private var editing: Exercise?
    @State private var adding = false

    var body: some View {
        List {
            Section("Active") {
                ForEach(exercises.filter { !$0.isArchived }) { row($0) }
            }
            let archived = exercises.filter(\.isArchived)
            if !archived.isEmpty {
                Section("Archived") {
                    ForEach(archived) { row($0) }
                }
            }
        }
        .navigationTitle("Exercises")
        .toolbar {
            Button("Add exercise", systemImage: "plus") { adding = true }
        }
        .sheet(item: $editing) { ExerciseEditor(exercise: $0) }
        .sheet(isPresented: $adding) { ExerciseCatalogView() }
    }

    private func row(_ e: Exercise) -> some View {
        Button { editing = e } label: {
            VStack(alignment: .leading) {
                Text(e.name)
                Text(e.kind.label + (e.perArm ? ", per arm" : "") + " · \(e.sets.count) \(e.sets.count == 1 ? "set" : "sets")")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .tint(.primary)
        .swipeActions {
            Button(e.isArchived ? "Restore" : "Archive", systemImage: e.isArchived ? "tray.and.arrow.up" : "archivebox") {
                e.isArchived.toggle()
                try? context.save()
            }
        }
    }
}

/// Add (exercise == nil) or rename / change type. Archiving keeps all past sets.
struct ExerciseEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    let exercise: Exercise?
    @State private var name = ""
    @State private var kind = ExerciseKind.weighted
    @State private var perArm = false
    @State private var archived = false

    var body: some View {
        NavigationStack {
            Form {
                TextField("Name", text: $name)
                Picker("Type", selection: $kind) {
                    ForEach(ExerciseKind.allCases) { Text($0.label).tag($0) }
                }
                if kind == .weighted {
                    Toggle("Weight is per arm", isOn: $perArm)
                }
                if exercise != nil {
                    Toggle("Archived", isOn: $archived)
                }
            }
            .navigationTitle(exercise == nil ? "New exercise" : "Edit exercise")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear {
                guard let e = exercise else { return }
                name = e.name; kind = e.kind; perArm = e.perArm; archived = e.isArchived
            }
        }
    }

    private func save() {
        let e = exercise ?? {
            let new = Exercise(name: "", kind: kind)
            context.insert(new)
            return new
        }()
        e.name = name.trimmingCharacters(in: .whitespaces)
        e.kind = kind
        e.perArm = kind == .weighted && perArm
        e.isArchived = archived
        try? context.save()
        dismiss()
    }
}
