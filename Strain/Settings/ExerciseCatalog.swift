import SwiftData
import SwiftUI

/// Ready-made exercises to pick from. Picking one adds a normal Exercise; you can rename or change it later.
struct CatalogExercise: Identifiable, Hashable {
    let name: String
    let kind: ExerciseKind
    var perArm = false
    var id: String { name }

    static let groups: [(name: String, symbol: String, items: [CatalogExercise])] = [
        ("Chest", "figure.strengthtraining.traditional", [
            .init(name: "Push-ups", kind: .bodyweight), .init(name: "Bench press", kind: .weighted),
            .init(name: "Incline bench press", kind: .weighted), .init(name: "Dumbbell bench press", kind: .weighted, perArm: true),
            .init(name: "Dumbbell flyes", kind: .weighted, perArm: true), .init(name: "Dips", kind: .bodyweight)]),
        ("Back", "figure.rower", [
            .init(name: "Pull-ups", kind: .bodyweight), .init(name: "Chin-ups", kind: .bodyweight),
            .init(name: "Inverted rows", kind: .bodyweight), .init(name: "Barbell rows", kind: .weighted),
            .init(name: "Dumbbell rows", kind: .weighted, perArm: true), .init(name: "Lat pulldown", kind: .weighted),
            .init(name: "Seated cable row", kind: .weighted), .init(name: "Deadlift", kind: .weighted)]),
        ("Legs", "figure.step.training", [
            .init(name: "Squats", kind: .bodyweight), .init(name: "Back squat", kind: .weighted),
            .init(name: "Front squat", kind: .weighted), .init(name: "Goblet squat", kind: .weighted),
            .init(name: "Lunges", kind: .bodyweight), .init(name: "Dumbbell lunges", kind: .weighted, perArm: true),
            .init(name: "Bulgarian split squats", kind: .bodyweight), .init(name: "Romanian deadlift", kind: .weighted),
            .init(name: "Leg press", kind: .weighted), .init(name: "Hip thrust", kind: .weighted),
            .init(name: "Glute bridges", kind: .bodyweight), .init(name: "Calf raises", kind: .bodyweight),
            .init(name: "Step-ups", kind: .bodyweight)]),
        ("Shoulders", "figure.arms.open", [
            .init(name: "Overhead press", kind: .weighted), .init(name: "Dumbbell shoulder press", kind: .weighted, perArm: true),
            .init(name: "Lateral raises", kind: .weighted, perArm: true), .init(name: "Face pulls", kind: .weighted),
            .init(name: "Pike push-ups", kind: .bodyweight)]),
        ("Arms", "dumbbell.fill", [
            .init(name: "Bicep curls", kind: .weighted, perArm: true), .init(name: "Hammer curls", kind: .weighted, perArm: true),
            .init(name: "Barbell curls", kind: .weighted), .init(name: "Tricep extensions", kind: .weighted),
            .init(name: "Tricep pushdowns", kind: .weighted), .init(name: "Diamond push-ups", kind: .bodyweight)]),
        ("Core", "figure.core.training", [
            .init(name: "Sit-ups", kind: .bodyweight), .init(name: "Crunches", kind: .bodyweight),
            .init(name: "Hanging leg raises", kind: .bodyweight), .init(name: "Russian twists", kind: .bodyweight),
            .init(name: "Ab wheel rollouts", kind: .bodyweight), .init(name: "Mountain climbers", kind: .bodyweight)]),
        ("Full body", "figure.cross.training", [
            .init(name: "Burpees", kind: .bodyweight), .init(name: "Kettlebell swings", kind: .weighted),
            .init(name: "Thrusters", kind: .weighted), .init(name: "Clean and press", kind: .weighted),
            .init(name: "Farmer's carry (steps)", kind: .weighted, perArm: true), .init(name: "Box jumps", kind: .bodyweight)]),
    ]
}

/// Search and tick exercises from the catalog, or make your own.
struct ExerciseCatalogView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Query private var exercises: [Exercise]
    @State private var search = ""
    @State private var custom = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("Make your own exercise", systemImage: "plus") { custom = true }
                }
                ForEach(CatalogExercise.groups, id: \.name) { group in
                    let items = group.items.filter { search.isEmpty || $0.name.localizedCaseInsensitiveContains(search) }
                    if !items.isEmpty {
                        Section {
                            ForEach(items) { row($0) }
                        } header: {
                            Label(group.name, systemImage: group.symbol)
                        }
                    }
                }
            }
            .searchable(text: $search, prompt: "Search exercises")
            .navigationTitle("Add exercises")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .sheet(isPresented: $custom) { ExerciseEditor(exercise: nil) }
        }
    }

    private func existing(_ c: CatalogExercise) -> Exercise? {
        exercises.first { $0.name.trimmingCharacters(in: .whitespaces).lowercased() == c.name.lowercased() && $0.kind == c.kind }
    }

    private func row(_ c: CatalogExercise) -> some View {
        let e = existing(c), active = e.map { !$0.isArchived } ?? false
        return Button {
            // Ticking adds it (or brings back an archived one); unticking archives it, so past sets are kept.
            if let e { e.isArchived = active } else { context.insert(Exercise(name: c.name, kind: c.kind, perArm: c.perArm)) }
            try? context.save()
        } label: {
            HStack {
                VStack(alignment: .leading) {
                    Text(c.name)
                    Text(c.kind.label + (c.perArm ? ", per arm" : "")).font(.footnote).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: active ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(active ? Theme.strength : .secondary)
                    .imageScale(.large)
            }
        }
        .tint(.primary)
        .accessibilityAddTraits(active ? .isSelected : [])
        .accessibilityHint(active ? "Removes it from your list. Past sets are kept." : "Adds it to your list")
    }
}
