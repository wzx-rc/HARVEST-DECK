import Foundation
import os
import UserNotifications
import WebKit
import WidgetKit

/// Answers the page's calls (harvest-desk/src/mobile/phone.ts). Every answer is a text or nil;
/// an error rejects the page's promise with its message.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    private static let keyAccount = "sfl-api-key"
    private static let log = Logger(subsystem: "com.wzx.harvestdesk", category: "page")
    private let alerts = Alerts()

    @MainActor
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, let args = message.body as? [String: Any], let op = args["op"] as? String else {
            return (nil, "Appel inconnu")
        }
        do { return (try await run(op, args), nil) } catch { return (nil, error.localizedDescription) }
    }

    @MainActor
    private func run(_ op: String, _ args: [String: Any]) async throws -> String? {
        let name = args["name"] as? String ?? "", text = args["text"] as? String ?? ""
        switch op {
        case "read": return LocalFiles.read(name)
        case "write": try LocalFiles.write(name, Data(text.utf8))
        case "writeData": try LocalFiles.write(name, Data(base64Encoded: args["base64"] as? String ?? "") ?? Data())
        case "remove": LocalFiles.remove(name)
        case "hasKey": return Keychain.get(Self.keyAccount) == nil ? "0" : "1"
        case "setKey": Keychain.set(Self.keyAccount, text.trimmingCharacters(in: CharacterSet(charactersIn: "<>").union(.whitespacesAndNewlines)))
        case "farm": return try await client().farm(args["id"] as? String ?? "")
        case "market": return try await client().marketplace()
        case "remote": return await SFLClient.reading(name)
        case "open": if let url = URL(string: args["url"] as? String ?? "") { WebCoordinator.open(url) }
        case "widget":
            SharedStore.save(try JSONDecoder().decode(WidgetSnapshot.self, from: Data(text.utf8)))
            WidgetCenter.shared.reloadAllTimelines()
        case "alerts": await alerts.schedule(try JSONDecoder().decode([Alerts.Item].self, from: Data(text.utf8)))
        case "askAlerts": await alerts.ask()
        case "log": Self.log.error("\(args["where"] as? String ?? "", privacy: .public): \(args["message"] as? String ?? "", privacy: .public)")
        default: throw SFLClient.Failure.unknown(op)
        }
        return nil
    }

    private func client() throws -> SFLClient {
        guard let key = Keychain.get(Self.keyAccount) else { throw SFLClient.Failure.badKey }
        return SFLClient(key: key)
    }
}

/// "Moutons : tout est prêt", planned ahead so they ring with the app closed.
final class Alerts: NSObject, UNUserNotificationCenterDelegate {
    struct Item: Decodable { var id: String; var at: Double; var title: String; var body: String }
    private let center = UNUserNotificationCenter.current()

    override init() {
        super.init()
        center.delegate = self
    }

    func ask() async { _ = try? await center.requestAuthorization(options: [.alert, .sound]) }

    /// Replaces what was planned: the farm was read again.
    func schedule(_ items: [Item]) async {
        center.removeAllPendingNotificationRequests()
        for item in items {
            let wait = item.at / 1000 - Date().timeIntervalSince1970
            guard wait > 1 else { continue }
            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default
            try? await center.add(UNNotificationRequest(identifier: item.id, content: content,
                                                        trigger: UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)))
        }
    }

    /// Also shown while the app is open.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}
