import Foundation
import SwiftData

/// Optional weekly backup into a folder the person picked once. Local files only: no network.
enum AutoBackup {
    static let keep = 8
    static let staleDays = 14.0
    static let prefix = "Strain-AutoBackup-"

    /// Due on a Sunday when no backup was written yet that day.
    static func isDue(last: Date?, now: Date, calendar: Calendar = .autoupdatingCurrent) -> Bool {
        calendar.component(.weekday, from: now) == 1 && !(last.map { calendar.isDate($0, inSameDayAs: now) } ?? false)
    }

    static func isStale(last: Date?, now: Date) -> Bool {
        last.map { now.timeIntervalSince($0) > staleDays * 86_400 } ?? true
    }

    /// Automatic files beyond the newest `keep`. Names carry the day as YYYY-MM-DD, so they sort by date.
    /// Other files in the folder are never touched.
    static func filesToDelete(_ names: [String], keep: Int = keep) -> [String] {
        Array(names.filter { $0.hasPrefix(prefix) && $0.hasSuffix(".json") }.sorted(by: >).dropFirst(keep))
    }

    /// Writes the backup for `now`'s day (replacing one from earlier that day), then prunes old automatic files.
    @discardableResult
    static func write(_ data: Data, to folder: URL, now: Date, calendar: Calendar = .autoupdatingCurrent) throws -> URL {
        let file = folder.appending(path: prefix + calendar.dayKey(now) + ".json")
        try data.write(to: file, options: .atomic)
        let names = try FileManager.default.contentsOfDirectory(atPath: folder.path(percentEncoded: false))
        for name in filesToDelete(names) {
            try? FileManager.default.removeItem(at: folder.appending(path: name))
        }
        return file
    }

    // MARK: - Folder bookmark and app hook

    static let bookmarkKey = "autoBackupFolderBookmark"
    static let lastKey = "autoBackupLast"   // seconds since 2001; 0 = never

    static func lastBackup(_ d: UserDefaults = .standard) -> Date? {
        let t = d.double(forKey: lastKey)
        return t > 0 ? Date(timeIntervalSinceReferenceDate: t) : nil
    }

    /// Saves a bookmark to a folder from the document picker, so later launches can write there.
    static func setFolder(_ url: URL, defaults d: UserDefaults = .standard) throws {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        d.set(try url.bookmarkData(), forKey: bookmarkKey)
    }

    static func folderName(_ d: UserDefaults = .standard) -> String? {
        guard let data = d.data(forKey: bookmarkKey) else { return nil }
        var stale = false
        return (try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale))?.lastPathComponent
    }

    static func turnOff(_ d: UserDefaults = .standard) {
        d.removeObject(forKey: bookmarkKey)
        d.removeObject(forKey: lastKey)
    }

    /// Backs up now if a folder is set and (unless `force`) it's due. Throws when the folder can't be reached.
    @MainActor
    static func run(context: ModelContext, defaults d: UserDefaults = .standard, now: Date = .now, force: Bool = false) throws {
        guard let bookmark = d.data(forKey: bookmarkKey), force || isDue(last: lastBackup(d), now: now) else { return }
        var stale = false
        let folder = try URL(resolvingBookmarkData: bookmark, bookmarkDataIsStale: &stale)
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        if stale { d.set(try folder.bookmarkData(), forKey: bookmarkKey) }
        let target = d.object(forKey: Prefs.sleepTarget) as? Double ?? 8.5
        try write(Backup.make(from: context, sleepTargetHours: target, now: now).encoded(), to: folder, now: now)
        d.set(now.timeIntervalSinceReferenceDate, forKey: lastKey)
    }
}
