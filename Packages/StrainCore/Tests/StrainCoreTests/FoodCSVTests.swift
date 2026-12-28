import Testing
@testable import StrainCore

// web-tests/food-csv.test.js expects the same text from the same rows.
@Test func foodCSVSortsQuotesAndLeavesMissingNumbersEmpty() {
    let rows: [FoodCSV.Row] = [
        .init(day: "2026-03-01", meal: "other", food: "Two\nlines", amount: nil, isMl: false, kcal: 1200, proteinG: nil, carbsG: nil, fatG: nil),
        .init(day: "2026-03-01", meal: "breakfast", food: "Milk", amount: 250, isMl: true, kcal: 490.0 / 3, proteinG: 8.5, carbsG: 12, fatG: 8.75),
        .init(day: "2026-02-28", meal: "dinner", food: "Soup, \"thick\"", amount: 250.5, isMl: false, kcal: 100, proteinG: 4, carbsG: nil, fatG: 0),
        .init(day: "2026-03-01", meal: "breakfast", food: "Toast", amount: 60, isMl: false, kcal: 150.1, proteinG: nil, carbsG: nil, fatG: nil),
    ]
    #expect(FoodCSV.text(rows) == [
        "date,meal,food,grams,kcal,protein_g,carbs_g,fat_g,ml",
        "2026-02-28,dinner,\"Soup, \"\"thick\"\"\",250.5,100,4,,0,",
        "2026-03-01,breakfast,Milk,,163.333333,8.5,12,8.75,250",
        "2026-03-01,breakfast,Toast,60,150.1,,,,",
        "2026-03-01,snacks,\"Two\nlines\",,1200,,,,",
    ].joined(separator: "\n") + "\n")
    #expect(FoodCSV.text([]) == FoodCSV.header + "\n")
    #expect(FoodCSV.field("a\r\nb") == "\"a\r\nb\"")
}
