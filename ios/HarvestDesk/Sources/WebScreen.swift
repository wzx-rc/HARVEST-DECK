import SwiftUI
import UniformTypeIdentifiers
import WebKit

struct WebScreen: UIViewRepresentable {
    var tab: String?

    func makeCoordinator() -> WebCoordinator { WebCoordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppFiles(), forURLScheme: AppFiles.scheme)
        config.userContentController.addScriptMessageHandler(Bridge(), contentWorld: .page, name: "harvest")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = UIColor(Theme.ground)
        web.scrollView.backgroundColor = UIColor(Theme.ground)
        // The page handles the notch and scrolls inside itself.
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif
        web.load(URLRequest(url: URL(string: "\(AppFiles.scheme)://app/index.html\(tab.map { "#\($0)" } ?? "")")!))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// Keeps the web view on the app's own page: every other address opens outside.
final class WebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
    @MainActor
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if url.scheme == AppFiles.scheme { return .allow }
        Self.open(url)
        return .cancel
    }

    /// Links with target="_blank".
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { Self.open(url) }
        return nil
    }

    /// iOS can stop the page while the app is in the background.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    @MainActor
    static func open(_ url: URL) {
        guard url.scheme == "https" else { return }
        UIApplication.shared.open(url)
    }
}

/// Serves harvest://app/…: the page (folder Web of the bundle) and, under files/yakamon/, the person's screenshots.
final class AppFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "harvest"

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let file = Self.file(for: url.path), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type.hasPrefix("text/") ? "\(type); charset=utf-8" : type,
                       "Content-Length": "\(data.count)", "Access-Control-Allow-Origin": "\(Self.scheme)://app"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private static func file(for path: String) -> URL? {
        let name = String(path.drop { $0 == "/" })
        if name.hasPrefix("files/yakamon/") { return LocalFiles.url(String(name.dropFirst("files/".count))) }
        guard LocalFiles.isSafe(name) else { return nil }
        return Bundle.main.resourceURL?.appendingPathComponent("Web").appendingPathComponent(name)
    }
}
