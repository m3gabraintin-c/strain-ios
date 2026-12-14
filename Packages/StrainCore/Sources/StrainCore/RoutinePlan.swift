import Foundation

/// Today's run through a routine: its own order and skipped exercises, so changes mid-session
/// never touch the saved routine. Lives in preferences for one day, not in the log or backups.
public struct RoutinePlan: Codable, Sendable, Equatable {
    public var routineID: UUID
    /// "2026-12-14": the plan only applies on this day.
    public var day: String
    public var order: [UUID]
    public var skipped: [UUID]

    /// Starts from the routine's order, keeping only exercises that still exist (`available`), once each.
    public init(routineID: UUID, day: String, exerciseIDs: [UUID], available: Set<UUID>) {
        var seen = Set<UUID>()
        self.routineID = routineID
        self.day = day
        self.order = exerciseIDs.filter { available.contains($0) && seen.insert($0).inserted }
        self.skipped = []
    }

    public func isCurrent(on day: String) -> Bool { self.day == day }

    /// Exercises still on the plan, in today's order.
    public var remaining: [UUID] { order.filter { !skipped.contains($0) } }

    public mutating func skip(_ id: UUID) { if order.contains(id), !skipped.contains(id) { skipped.append(id) } }
    public mutating func restore(_ id: UUID) { skipped.removeAll { $0 == id } }

    /// Moves one exercise up (-1) or down (+1) among those still on the plan. Returns false at either end.
    @discardableResult
    public mutating func move(_ id: UUID, by step: Int) -> Bool {
        let list = remaining
        guard let i = list.firstIndex(of: id), list.indices.contains(i + step),
              let from = order.firstIndex(of: id), let to = order.firstIndex(of: list[i + step]) else { return false }
        order.swapAt(from, to)
        return true
    }

    /// Drag-to-reorder within the remaining list, with the offsets List.onMove gives.
    public mutating func move(fromOffsets source: IndexSet, toOffset destination: Int) {
        let list = remaining
        let moving = source.filter { list.indices.contains($0) }.map { list[$0] }
        let before = list[..<min(max(destination, 0), list.count)].filter { !moving.contains($0) }.count
        var rest = list.filter { !moving.contains($0) }
        rest.insert(contentsOf: moving, at: before)
        order = rest + order.filter { skipped.contains($0) }
    }

    /// The first exercise with no sets today after `current`, wrapping round; nil when all are done.
    public func next(after current: UUID?, done: Set<UUID>) -> UUID? {
        let list = remaining
        let start = min(current.flatMap { list.firstIndex(of: $0) }.map { $0 + 1 } ?? 0, list.count)
        return (list[start...] + list[..<start]).first { !done.contains($0) && $0 != current }
    }

    /// Stored as a JSON string in UserDefaults.
    public var encoded: String { (try? JSONEncoder().encode(self)).map { String(decoding: $0, as: UTF8.self) } ?? "" }
    public static func decode(_ text: String) -> RoutinePlan? { try? JSONDecoder().decode(RoutinePlan.self, from: Data(text.utf8)) }
}
