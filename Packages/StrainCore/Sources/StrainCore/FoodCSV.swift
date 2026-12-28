import Foundation

/// The food log as a spreadsheet file, one row per thing eaten. The web version's engine.js writes the same text.
public enum FoodCSV {
    public static let header = "date,meal,food,grams,kcal,protein_g,carbs_g,fat_g,ml"
    static let meals = ["breakfast", "lunch", "dinner", "snacks"]

    public struct Row: Equatable, Sendable {
        public var day: String
        /// "breakfast", "lunch", "dinner" or "snacks"; anything else counts as snacks, as on the Food tab.
        public var meal: String
        public var food: String
        /// How much was eaten, in grams, or in mL when `isMl`; nil for a quick add.
        public var amount: Double?
        public var isMl: Bool
        public var kcal: Double
        public var proteinG: Double?
        public var carbsG: Double?
        public var fatG: Double?

        public init(day: String, meal: String, food: String, amount: Double?, isMl: Bool, kcal: Double,
                    proteinG: Double?, carbsG: Double?, fatG: Double?) {
            (self.day, self.meal, self.food, self.amount, self.isMl) = (day, meal, food, amount, isMl)
            (self.kcal, self.proteinG, self.carbsG, self.fatG) = (kcal, proteinG, carbsG, fatG)
        }
    }

    /// Rows by day, then meal, then the order given (pass them in the order eaten). Missing numbers are left empty, never 0.
    public static func text(_ rows: [Row]) -> String {
        let sorted = rows.enumerated().map { (row: $0.element, meal: meals.firstIndex(of: $0.element.meal) ?? 3, offset: $0.offset) }
            .sorted { ($0.row.day, $0.meal, $0.offset) < ($1.row.day, $1.meal, $1.offset) }
        let lines = sorted.map { r, meal, _ in
            [r.day, meals[meal], field(r.food), r.isMl ? "" : number(r.amount), number(r.kcal),
             number(r.proteinG), number(r.carbsG), number(r.fatG), r.isMl ? number(r.amount) : ""].joined(separator: ",")
        }
        return ([header] + lines).joined(separator: "\n") + "\n"
    }

    /// Up to 6 decimals, so a day's rows add up to the total the app shows, with a dot and no thousands separator.
    static func number(_ x: Double?) -> String {
        guard let x else { return "" }
        var s = String(format: "%.6f", x)
        while s.hasSuffix("0") { s.removeLast() }
        if s.hasSuffix(".") { s.removeLast() }
        return s
    }

    /// Quoted when needed. Looks at scalars because Swift reads "\r\n" as one character.
    static func field(_ s: String) -> String {
        s.unicodeScalars.contains { ",\"\n\r".unicodeScalars.contains($0) } ? "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\"" : s
    }
}
