import AppIntents
import Foundation
import SwiftData

/// An exercise from the log, as Siri and Shortcuts see it.
struct ExerciseEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Exercise"
    static let defaultQuery = ExerciseQuery()

    let id: UUID
    let name: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    init(_ exercise: Exercise) {
        id = exercise.id
        name = exercise.name
    }
}

/// Active exercises only, in the Log screen's order. Archived ones can't be picked, just as in the app.
struct ExerciseQuery: EntityStringQuery {
    @MainActor private func active() throws -> [Exercise] {
        try Store.shared.mainContext.fetch(FetchDescriptor<Exercise>(predicate: #Predicate { !$0.isArchived },
                                                                     sortBy: [SortDescriptor(\.createdAt)]))
    }

    @MainActor func entities(for identifiers: [UUID]) async throws -> [ExerciseEntity] {
        let all = try Store.shared.mainContext.fetch(FetchDescriptor<Exercise>())
        return identifiers.compactMap { id in all.first { $0.id == id }.map(ExerciseEntity.init) }
    }

    @MainActor func entities(matching string: String) async throws -> [ExerciseEntity] {
        try ExerciseQuery.match(string, in: active()).map(ExerciseEntity.init)
    }

    @MainActor func suggestedEntities() async throws -> [ExerciseEntity] {
        try active().map(ExerciseEntity.init)
    }

    /// Exact name first, then names containing the words, ignoring case and accents ("curls" finds "Bicep curls").
    static func match(_ string: String, in exercises: [Exercise]) -> [Exercise] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return exercises }
        let fold = { (s: String) in s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current) }
        let q = fold(query)
        let exact = exercises.filter { fold($0.name) == q }
        if !exact.isEmpty { return exact }
        let words = q.split(separator: " ").map { String($0).trimmingSuffix("s") }
        return exercises.filter { ex in
            let name = fold(ex.name)
            return words.allSatisfy { name.contains($0) }
        }
    }
}

private extension String {
    /// "curls" -> "curl", so "curl" and "curls" both match. Leaves short words alone.
    func trimmingSuffix(_ suffix: String) -> String {
        count > 3 && hasSuffix(suffix) ? String(dropLast(suffix.count)) : self
    }
}
