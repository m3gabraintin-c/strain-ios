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

    /// Saves in "On My iPhone", replacing the file an earlier run left there.
    private func saveInFilePicker() {
        let save = app.buttons["Save"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 20))
        if !save.isEnabled { openOnMyIPhone() }
        save.tap()
        let replace = app.buttons["Replace"].firstMatch
        if replace.waitForExistence(timeout: 3) { replace.tap() }
        XCTAssertTrue(save.waitForNonExistence(timeout: 10))
    }

    private func restoreBackup(expecting message: String) {
        tap(app.buttons["Restore from backup"])
        let choose = app.buttons["Choose backup file"].firstMatch
        XCTAssertTrue(choose.waitForExistence(timeout: 5))
        choose.tap()
        let file = app.cells.matching(NSPredicate(format: "label BEGINSWITH 'Strain-Backup-'")).firstMatch
        if !file.waitForExistence(timeout: 10) { openOnMyIPhone() }
        XCTAssertTrue(file.waitForExistence(timeout: 10))
        // The Files picker doesn't always react to a plain tap in the simulator, so try each way of opening a file.
        let alert = app.alerts["Backup"]
        let ways: [(String, (XCUIElement) -> Void)] = [
            ("tap", { $0.tap() }),
            ("tap the name", { $0.staticTexts.firstMatch.tap() }),
            ("short press", { $0.press(forDuration: 0.2) }),
            ("double tap", { $0.doubleTap() }),
            ("tap in Recents", { [app] cell in
                app!.buttons["Recents"].firstMatch.tap()
                if cell.waitForExistence(timeout: 5) { cell.tap() }
            }),
        ]
        for (name, open) in ways {
            if file.exists { open(file) }
            let opened = alert.waitForExistence(timeout: 8)
            print("Files picker: \(name) \(opened ? "worked" : "did nothing")")
            if opened { break }
        }
        XCTAssertTrue(alert.exists)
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

    private func launch(welcome: Bool = false) {
        app.launchArguments = ["--ui-testing", "-AppleLanguages", "(en)", "-AppleLocale", "en_AU"]
        if welcome { app.launchArguments.append("--show-welcome") }
        app.launch()
    }

    /// iPhone shows four of the six tabs; the rest are in the More list.
    private func openTab(_ name: String) {
        let tab = app.tabBars.buttons[name]
        if tab.waitForExistence(timeout: 10) {
            tab.tap()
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
