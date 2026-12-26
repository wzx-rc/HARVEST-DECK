import Foundation

/// The app's own folder: farm, prices, history and Yakamon screenshots, kept on this device.
enum LocalFiles {
    private static let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]

    static func isSafe(_ name: String) -> Bool {
        !name.isEmpty && !name.hasPrefix("/") && !name.split(separator: "/", omittingEmptySubsequences: false).contains { $0 == ".." || $0 == "." || $0.isEmpty }
    }
    static func url(_ name: String) -> URL? { isSafe(name) ? folder.appendingPathComponent(name) : nil }

    static func read(_ name: String) -> String? {
        guard let u = url(name) else { return nil }
        return try? String(contentsOf: u, encoding: .utf8)
    }
    static func write(_ name: String, _ data: Data) throws {
        guard let u = url(name) else { throw CocoaError(.fileWriteInvalidFileName) }
        try FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: u, options: .atomic)
    }
    static func remove(_ name: String) {
        if let u = url(name) { try? FileManager.default.removeItem(at: u) }
    }
}
