import SwiftUI

/// The same screens as the PC app (harvest-desk/src/ui), shown in a web view. Swift brings what a page
/// cannot do: the keychain, the game's API, the files, the notifications and the widget.
@main
struct HarvestDeskApp: App {
    /// CI screenshots: `-tab <name>` opens that screen, `-tab gallery` the widget's faces.
    private var tab: String? {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-tab"), i + 1 < args.count else { return nil }
        return args[i + 1]
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if tab == "gallery" { WidgetGallery() } else { WebScreen(tab: tab).ignoresSafeArea() }
            }
            .background(Theme.ground.ignoresSafeArea())
            .preferredColorScheme(.dark)
        }
    }
}
