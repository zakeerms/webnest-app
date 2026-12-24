import Foundation
import AppIntents

/// The saved apps as the app last wrote them to the App Group (see WebNestShortcuts.swift).
/// Read by the WebNest widget and by the "Open App in WebNest" Shortcuts action.
/// This file is part of both the WebNestApp and WebNestWidget targets.
enum WebNestSharedApps {
  static let appGroup = "group.ing.webnest"

  struct App: Codable, Hashable {
    let id: String
    let name: String
    /// webnest://open?id=…&url=…
    let link: String
    /// File name of the app's tile picture in the icons folder, if one was drawn.
    let iconFile: String?
  }

  static var folder: URL? {
    FileManager.default
      .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent("WebNestApps", isDirectory: true)
  }

  static var snapshotURL: URL? { folder?.appendingPathComponent("apps.json") }

  static var iconsFolder: URL? { folder?.appendingPathComponent("icons", isDirectory: true) }

  /// Apps in Nest order, without the ones in Trash.
  static func load() -> [App] {
    guard let url = snapshotURL, let data = try? Data(contentsOf: url) else {
      return []
    }
    return (try? JSONDecoder().decode([App].self, from: data)) ?? []
  }

  static func app(withID id: String) -> App? {
    load().first { $0.id == id }
  }

  static func iconURL(for app: App) -> URL? {
    guard let file = app.iconFile, let url = iconsFolder?.appendingPathComponent(file) else {
      return nil
    }
    return FileManager.default.fileExists(atPath: url.path) ? url : nil
  }
}

/// A saved app, as Shortcuts, Siri, Spotlight and the widget's "Choose App" list show it.
@available(iOS 16.0, *)
struct WebNestAppEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "WebNest App"
  static var defaultQuery = WebNestAppQuery()

  let id: String
  let name: String
  let link: String
  let iconURL: URL?

  init(_ app: WebNestSharedApps.App) {
    id = app.id
    name = app.name
    link = app.link
    iconURL = WebNestSharedApps.iconURL(for: app)
  }

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(
      title: "\(name)",
      image: iconURL.map { DisplayRepresentation.Image(url: $0) }
    )
  }
}

@available(iOS 16.0, *)
struct WebNestAppQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [WebNestAppEntity] {
    let apps = WebNestSharedApps.load()
    return identifiers.compactMap { id in
      apps.first { $0.id == id }.map(WebNestAppEntity.init)
    }
  }

  func entities(matching string: String) async throws -> [WebNestAppEntity] {
    WebNestSharedApps.load()
      .filter { $0.name.localizedCaseInsensitiveContains(string) }
      .map(WebNestAppEntity.init)
  }

  func suggestedEntities() async throws -> [WebNestAppEntity] {
    WebNestSharedApps.load().map(WebNestAppEntity.init)
  }
}
