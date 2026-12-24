import AppIntents
import SwiftUI
import WidgetKit

/// "WebNest App": a small Home Screen widget showing one saved app's icon and name.
/// Tapping it opens that app in WebNest (webnest://open?id=…). The person picks the app with
/// Edit Widget; the list comes from the snapshot the app keeps in the App Group.
@main
struct WebNestWidgetBundle: WidgetBundle {
  var body: some Widget {
    WebNestAppWidget()
  }
}

struct SelectWebNestAppIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Choose App"
  static var description = IntentDescription("Pick which of your WebNest apps this widget opens.")

  @Parameter(title: "App")
  var app: WebNestAppEntity?
}

struct WebNestAppEntry: TimelineEntry {
  let date: Date
  /// nil until the person picks an app (or when the picked app was removed).
  let app: WebNestSharedApps.App?
  let icon: UIImage?
}

struct WebNestAppProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> WebNestAppEntry {
    WebNestAppEntry(date: Date(), app: nil, icon: nil)
  }

  func snapshot(for configuration: SelectWebNestAppIntent, in context: Context) async -> WebNestAppEntry {
    // The widget gallery shows the first saved app as a preview.
    entry(for: configuration, fallbackToFirst: context.isPreview)
  }

  func timeline(for configuration: SelectWebNestAppIntent, in context: Context) async -> Timeline<WebNestAppEntry> {
    // The app reloads widgets whenever the Nest changes, so no refresh schedule is needed.
    Timeline(entries: [entry(for: configuration, fallbackToFirst: false)], policy: .never)
  }

  private func entry(for configuration: SelectWebNestAppIntent, fallbackToFirst: Bool) -> WebNestAppEntry {
    let apps = WebNestSharedApps.load()
    // Look the app up again so a renamed app or a new icon shows straight away.
    let picked = configuration.app.flatMap { entity in apps.first { $0.id == entity.id } }
    let app = picked ?? (fallbackToFirst ? apps.first : nil)
    let icon = app
      .flatMap(WebNestSharedApps.iconURL(for:))
      .flatMap { UIImage(contentsOfFile: $0.path) }
    return WebNestAppEntry(date: Date(), app: app, icon: icon)
  }
}

struct WebNestAppWidgetView: View {
  let entry: WebNestAppEntry

  var body: some View {
    Group {
      if let app = entry.app {
        VStack(spacing: 8) {
          tile(for: app)
            .frame(width: 72, height: 72)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .shadow(color: .black.opacity(0.12), radius: 6, y: 3)
          Text(app.name)
            .font(.system(size: 14, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundStyle(.primary)
        }
        .widgetURL(URL(string: app.link))
      } else {
        VStack(spacing: 6) {
          Image(systemName: "square.grid.2x2.fill")
            .font(.system(size: 30))
            .foregroundStyle(Color(red: 0.42, green: 0.30, blue: 1))
          Text("Touch and hold, then Edit Widget to choose an app")
            .font(.system(size: 12, weight: .medium))
            .multilineTextAlignment(.center)
            .foregroundStyle(.secondary)
        }
        .widgetURL(URL(string: "webnest://"))
      }
    }
    .containerBackground(for: .widget) {
      Color(uiColor: .secondarySystemBackground)
    }
  }

  @ViewBuilder
  private func tile(for app: WebNestSharedApps.App) -> some View {
    if let icon = entry.icon {
      Image(uiImage: icon).resizable().scaledToFill()
    } else {
      ZStack {
        Color(red: 0.42, green: 0.30, blue: 1)
        Text(String(app.name.prefix(1)).uppercased())
          .font(.system(size: 32, weight: .heavy))
          .foregroundStyle(.white)
      }
    }
  }
}

struct WebNestAppWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(
      kind: "WebNestAppWidget",
      intent: SelectWebNestAppIntent.self,
      provider: WebNestAppProvider()
    ) { entry in
      WebNestAppWidgetView(entry: entry)
    }
    .configurationDisplayName("WebNest App")
    .description("One of your WebNest apps, one tap away.")
    .supportedFamilies([.systemSmall])
  }
}
