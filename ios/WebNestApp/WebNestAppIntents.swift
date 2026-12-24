import AppIntents
import Foundation

/// "Open App in WebNest": a Shortcuts action (also in Siri and Spotlight) that opens one
/// saved app. Added to the Home Screen from the Shortcuts app, it gives an icon-sized
/// shortcut that opens the app in one tap.
@available(iOS 16.0, *)
struct OpenWebNestAppIntent: AppIntent {
  static var title: LocalizedStringResource = "Open App in WebNest"
  static var description = IntentDescription("Opens one of your saved apps in WebNest.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "App")
  var app: WebNestAppEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Open \(\.$app) in WebNest")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    if let url = URL(string: app.link) {
      WebNestLinkInbox.deliver(url)
    }
    return .result()
  }
}

@available(iOS 16.0, *)
struct WebNestAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OpenWebNestAppIntent(),
      phrases: [
        "Open \(\.$app) in \(.applicationName)",
        "Open \(\.$app) with \(.applicationName)",
      ]
    )
  }
}
