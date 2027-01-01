import XCTest

/// The main flows, driven through the real screens. Every test starts with an empty log and sample data (UITestMode).
@MainActor
final class MainFlowTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
    }

    /// The screen as text goes in the log, because CI has no other view of what went wrong.
    nonisolated override func record(_ issue: XCTIssue) {
        MainActor.assumeIsolated {
            if let app, app.state == .runningForeground { print("----- screen at failure -----\n\(app.debugDescription)\n----- end -----") }
        }
        super.record(issue)
    }

    // MARK: - Tests

    func testFirstRunWelcome() {
        launch(welcome: true)
        XCTAssertTrue(app.navigationBars["Welcome to Strain"].waitForExistence(timeout: 20))
        app.buttons["No"].firstMatch.tap()
        XCTAssertTrue(text(containing: "answer three quick questions").waitForExistence(timeout: 5))
        tap(app.buttons["Start"])
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.navigationBars["Welcome to Strain"].exists)
    }

    /// Text that isn't looked up in the string catalog would show without marks.
    func testRecommendationHasNoHardCodedEnglish() {
        launch(pseudoLanguage: true)
        let card = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Recommendation: '")).firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 20))
        XCTAssertTrue(card.label.contains("[#"), "The pseudo-language is off: \(card.label)")
        XCTAssertNil(unmarked(card.label).rangeOfCharacter(from: .letters), card.label)
    }

    func testDailyCheckIn() {
        launch()
        let card = button(startingWith: "How do you feel?")
        tap(card)
        XCTAssertTrue(app.navigationBars["Check-in"].waitForExistence(timeout: 5))
        tap(app.buttons["Great"])
        tap(app.buttons["Very high"])
        app.navigationBars["Check-in"].buttons["Save"].tap()
        XCTAssertTrue(app.navigationBars["Check-in"].waitForNonExistence(timeout: 5))
        XCTAssertTrue(card.label.contains("Sleep great · energy very high · soreness none"), card.label)
    }

    func testLogThreeSetsAndUndoADelete() {
        launch()
        logThreeSets()
        deleteSet(reps: 12)
        app.buttons["Undo"].tap()
        XCTAssertTrue(setRow(reps: 12).waitForExistence(timeout: 5))
        XCTAssertEqual(setRows.count, 3)
    }

    /// A typed weight counts even while the keyboard is still up, and doesn't carry over to an exercise with no sets.
    func testTypedWeightIsLoggedAndStaysWithItsExercise() {
        launch()
        openTab("Log")
        let weight = app.textFields["Added weight in kilograms"]
        XCTAssertTrue(weight.waitForExistence(timeout: 5))
        weight.tap()
        weight.typeText("25")
        let typed = weight.value as? String ?? ""   // 25 or 250: the tap can put the cursor before the 0
        XCTAssertTrue(typed.contains("25"), typed)
        app.buttons["Add set"].tap()
        app.buttons["Pull-ups"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Add set"].waitForExistence(timeout: 5))
        XCTAssertEqual(weight.value as? String, "0")
        let row = button(startingWith: "Push-ups · 10 reps")
        XCTAssertTrue(row.waitForExistence(timeout: 5))   // the keyboard covers it, so it can't be scrolled to
        XCTAssertTrue(row.label.contains("+\(typed) kg"), row.label)
    }

    func testExportBackupAndRestoreWithoutDuplicates() {
        launch()
        logThreeSets()
        openTab("Settings")
        tap(app.buttons["Export full backup (JSON)"])
        saveInFilePicker()

        openTab("Log")
        deleteSet(reps: 12)
        XCTAssertEqual(setRows.count, 2)

        // The first restore brings back the deleted set; the second finds everything already there.
        openTab("Settings")
        restoreBackup(expecting: "Restore complete. 1 new entries added")
        restoreBackup(expecting: "Restore complete. 0 new entries added")

        openTab("Log")
        scrollTo(app.buttons["Past sessions"])
        XCTAssertTrue(setRow(reps: 12).waitForExistence(timeout: 5))
        XCTAssertEqual(setRows.count, 3)
    }

    func testAddFood() {
        launch()
        openTab("Food")
        type("70", into: app.textFields["Weight (kg)"])
        type("175", into: app.textFields["Height (cm)"])
        tap(app.buttons["Save and start"])

        tap(app.buttons["Add to Breakfast"])
        type("banana cavendish", into: app.searchFields["Search foods"])
        let result = button(startingWith: "Banana, cavendish, peeled, raw")
        XCTAssertTrue(result.waitForExistence(timeout: 10))
        result.tap()
        tap(app.cells.buttons["Add to breakfast"])   // the back button has the same label

        XCTAssertTrue(app.navigationBars["Food"].waitForExistence(timeout: 5))
        let entry = button(startingWith: "Banana, cavendish, peeled, raw")
        scrollTo(entry)
        XCTAssertTrue(entry.exists)

        // Copy it to yesterday, then undo. Today is the only day with breakfast, so the sheet starts there.
        let previous = app.buttons["Previous day"]
        for _ in 0..<5 where !(previous.exists && previous.isHittable) { app.swipeDown() }
        previous.tap()
        XCTAssertTrue(entry.waitForNonExistence(timeout: 5))
        tap(app.buttons["Copy to Breakfast"])
        let fromDate = app.buttons["Copy from a date"]
        XCTAssertTrue(fromDate.waitForExistence(timeout: 5))
        fromDate.tap()
        tap(app.buttons["Copy 1 food to breakfast"])
        XCTAssertTrue(app.staticTexts["Copied 1 food to breakfast"].waitForExistence(timeout: 5))
        XCTAssertTrue(entry.exists)
        app.buttons["Undo"].tap()
        XCTAssertTrue(entry.waitForNonExistence(timeout: 5))
    }

    // MARK: - Log

    /// Logs 10, 11 and 12 push-ups.
    private func logThreeSets() {
        openTab("Log")
        let add = app.buttons["Add set"]
        XCTAssertTrue(add.waitForExistence(timeout: 5))
        add.tap()
        for _ in 0..<2 {
            app.steppers.firstMatch.buttons["Increment"].firstMatch.tap()
            add.tap()
        }
        scrollTo(app.buttons["Past sessions"])
        for reps in 10...12 { XCTAssertTrue(setRow(reps: reps).waitForExistence(timeout: 5), "\(reps) reps") }
        XCTAssertEqual(setRows.count, 3)
    }

    private func deleteSet(reps: Int) {
        tap(setRow(reps: reps))
        tap(app.buttons["Delete set"])
        XCTAssertTrue(app.staticTexts["Deleted Push-ups, \(reps) reps"].waitForExistence(timeout: 5))
        XCTAssertFalse(setRow(reps: reps).exists)
    }

    private var setRows: XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Push-ups · '"))
    }
    private func setRow(reps: Int) -> XCUIElement { button(startingWith: "Push-ups · \(reps) reps") }

    // MARK: - Backup files

    /// Saves in "On My iPhone", next to any file an earlier run left there.
    private func saveInFilePicker() {
        let save = app.buttons["Save"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 60), "The file picker didn't open")   // slow the first time on a busy CI Mac
        if !save.isEnabled { openOnMyIPhone() }
        save.tap()
        // Save turns into a spinner while the file is written, so wait for the picker itself to close.
        let picker = app.navigationBars["FullDocumentManagerViewControllerNavigationBar"]
        // A slow simulator can drop the tap while the picker is still loading. Only tap again if Save never became a spinner.
        if !picker.waitForNonExistence(timeout: 10), save.exists, save.isHittable { save.tap() }
        XCTAssertTrue(picker.waitForNonExistence(timeout: 30), "The file picker didn't close")
    }

    private func restoreBackup(expecting message: String) {
        tap(app.buttons["Restore from backup"])
        let choose = app.buttons["Choose backup file"].firstMatch
        XCTAssertTrue(choose.waitForExistence(timeout: 5))
        choose.tap()
        let files = app.cells.matching(NSPredicate(format: "label BEGINSWITH 'Strain-Backup-'"))
        let file = files.firstMatch
        XCTAssertTrue(app.buttons["Browse"].firstMatch.waitForExistence(timeout: 15))
        openOnMyIPhone()   // Recents can lag behind and show only an earlier run's file
        XCTAssertTrue(file.waitForExistence(timeout: 10))
        // Names end in the date and time, so the last one in order is the backup this run saved.
        let names = files.allElementsBoundByIndex.map(\.identifier)
        app.cells[names.max() ?? ""].tap()
        let alert = app.alerts["Backup"]
        XCTAssertTrue(alert.waitForExistence(timeout: 15))
        let result = alert.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Restore'")).firstMatch.label
        XCTAssertTrue(result.hasPrefix(message), result)
        alert.buttons["OK"].tap()
    }

    private func openOnMyIPhone() {
        let browse = app.buttons["Browse"].firstMatch
        if browse.exists { browse.tap() }
        let place = app.cells.matching(NSPredicate(format: "label BEGINSWITH 'On My iPhone'")).firstMatch
        if place.waitForExistence(timeout: 5) { place.tap() }
    }

    // MARK: - Helpers

    /// What's left of `label` outside the system's "[# #]" marks, which it puts around every string it looks up.
    private func unmarked(_ label: String) -> String {
        var rest = label
        while let end = rest.range(of: "#]"), let start = rest.range(of: "[#", options: .backwards, range: rest.startIndex..<end.lowerBound) {
            rest.removeSubrange(start.lowerBound..<end.upperBound)
        }
        return rest
    }

    private func launch(welcome: Bool = false, pseudoLanguage: Bool = false) {
        app.launchArguments = ["--ui-testing", "-AppleLanguages", "(en)", "-AppleLocale", "en_AU"]
        if welcome { app.launchArguments.append("--show-welcome") }
        if pseudoLanguage { app.launchArguments += ["-NSSurroundLocalizedStrings", "YES"] }   // Xcode's bounded string pseudo-language
        app.launch()
    }

    /// iPhone shows four of the six tabs; the rest are in the More list.
    private func openTab(_ name: String) {
        let tab = app.tabBars.buttons[name]
        if tab.waitForExistence(timeout: 10) {
            tab.tap()
            // A slow simulator can drop a tap while the app is still starting. Only tap again if the tab never changed.
            if !app.navigationBars[name].waitForExistence(timeout: 10), !tab.isSelected { tab.tap() }
        } else {
            app.tabBars.buttons["More"].tap()
            let row = app.staticTexts[name].firstMatch
            if !app.navigationBars[name].exists, row.waitForExistence(timeout: 5) { row.tap() }
        }
        XCTAssertTrue(app.navigationBars[name].waitForExistence(timeout: 10), "\(name) didn't open")
    }

    private func button(startingWith label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    private func text(containing words: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    private func type(_ words: String, into field: XCUIElement) {
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(words)
    }

    private func tap(_ element: XCUIElement) {
        scrollTo(element)
        element.tap()
    }

    /// Lists only build the rows on screen, so scroll down until the element is there.
    private func scrollTo(_ element: XCUIElement) {
        if element.waitForExistence(timeout: 3), element.isHittable { return }
        for _ in 0..<8 {
            app.swipeUp(velocity: .slow)
            if element.exists, element.isHittable { return }
        }
        XCTFail("Couldn't scroll to \(element)")
    }
}
