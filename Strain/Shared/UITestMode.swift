#if DEBUG && targetEnvironment(simulator)
import Foundation

/// How StrainUITests starts the app: an empty log kept in memory, default settings and sample data.
/// The simulator's own log on disk is never opened. Not compiled into device or Release builds.
enum UITestMode {
    static let isOn = ProcessInfo.processInfo.arguments.contains("--ui-testing")

    /// Runs before anything reads a setting. Clears the simulator's Strain settings, so each test starts the same.
    static func resetSettings() {
        let defaults = UserDefaults.standard
        if let id = Bundle.main.bundleIdentifier { defaults.removePersistentDomain(forName: id) }
        defaults.set(true, forKey: Prefs.sampleData)
        defaults.set(!ProcessInfo.processInfo.arguments.contains("--show-welcome"), forKey: Prefs.didWelcome)
    }
}
#endif
