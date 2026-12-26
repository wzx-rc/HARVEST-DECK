import Foundation

/// Sunflower Land community API and the GitHub readings. The page spaces the calls (about one every 5 s).
struct SFLClient {
    var key: String
    private static let api = "https://api.sunflower-land.com"
    private static let readings = "https://raw.githubusercontent.com/wzx-rc/HARVEST-DECK/procs-data"

    enum Failure: LocalizedError {
        case http(Int), badKey, badFarm, unknown(String)
        var errorDescription: String? {
            switch self {
            case .badKey: return "Clé API refusée. Vérifie-la dans les réglages (VIP actif et niveau 50 requis)."
            case .badFarm: return "Le numéro de ferme ne contient que des chiffres."
            case .http(let c): return "Sunflower Land a répondu \(c). Réessaie dans un instant."
            case .unknown(let op): return "Appel inconnu : \(op)"
            }
        }
    }

    /// The farm as JSON text ({ farm, id, … }).
    func farm(_ id: String) async throws -> String {
        guard !id.isEmpty, id.allSatisfy({ $0.isASCII && $0.isNumber }) else { throw Failure.badFarm }
        return try await get("/community/farms/\(id)")
    }

    func marketplace() async throws -> String { try await get("/community/data?type=marketplaceActivity") }

    private func get(_ path: String) async throws -> String {
        var req = URLRequest(url: URL(string: Self.api + path)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        req.setValue(key, forHTTPHeaderField: "x-api-key")
        for attempt in 0..<3 {
            let (data, res) = try await URLSession.shared.data(for: req)
            let code = (res as? HTTPURLResponse)?.statusCode ?? 0
            if code == 429 && attempt < 2 { try await Task.sleep(for: .seconds(10)); continue }
            if code == 401 || code == 403 { throw Failure.badKey }
            guard (200..<300).contains(code) else { throw Failure.http(code) }
            return String(decoding: data, as: UTF8.self)
        }
        throw Failure.http(429)
    }

    /// A file of the procs-data branch. nil when offline or missing.
    static func reading(_ file: String) async -> String? {
        guard ["reads.jsonl", "snapshots.json", "global.json"].contains(file),
              let url = URL(string: "\(readings)/\(file)?t=\(Int(Date().timeIntervalSince1970))"),
              let (data, res) = try? await URLSession.shared.data(from: url),
              (res as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}
