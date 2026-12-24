import Foundation
import Photos
import React
import UIKit
import WebKit
import WidgetKit

/// Links that open one saved app (webnest://open?id=…) from outside React Native: the
/// long-press quick actions on the WebNest icon and the "Open App in WebNest" action.
/// The link is passed to JS Linking right away, and also kept in the App Group until JS takes
/// it (src/services/homeShortcuts.ts), in case WebNest was still starting up.
enum WebNestLinkInbox {
  private static let pendingKey = "pendingOpenLink"

  static func deliver(_ url: URL) {
    UserDefaults(suiteName: WebNestSharedApps.appGroup)?.set(url.absoluteString, forKey: pendingKey)
    _ = RCTLinkingManager.application(UIApplication.shared, open: url, options: [:])
  }

  static func takePending() -> String? {
    let defaults = UserDefaults(suiteName: WebNestSharedApps.appGroup)
    let link = defaults?.string(forKey: pendingKey)
    defaults?.removeObject(forKey: pendingKey)
    return link
  }
}

/// Quick actions on the WebNest icon. Their type is checked in AppDelegate.
enum WebNestQuickActions {
  static let openType = "ing.webnest.open-app"
  static let linkKey = "link"

  @discardableResult
  static func handle(_ item: UIApplicationShortcutItem) -> Bool {
    guard item.type == openType,
          let link = item.userInfo?[linkKey] as? String,
          let url = URL(string: link)
    else {
      return false
    }
    WebNestLinkInbox.deliver(url)
    return true
  }
}

/// React Native module used by src/services/homeShortcuts.ts on iPhone.
@objc(WebNestShortcuts)
final class WebNestShortcuts: NSObject {
  private struct ShortcutApp {
    let id: String
    let name: String
    let link: String
    let iconUri: String?
    let fillsTile: Bool
    let letter: String
    let tileColor: UIColor
    let letterColor: UIColor
    let trash: Bool

    init?(_ value: Any?) {
      guard let map = value as? [String: Any],
            let id = map["id"] as? String,
            let link = map["link"] as? String
      else {
        return nil
      }
      let name = (map["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "WebNest"
      self.id = id
      self.name = name
      self.link = link
      iconUri = map["iconUri"] as? String
      fillsTile = (map["iconShape"] as? String) == "full"
      letter = (map["letter"] as? String) ?? String(name.prefix(1)).uppercased()
      tileColor = UIColor(hex: map["tileColor"] as? String) ?? UIColor(red: 0.42, green: 0.30, blue: 1, alpha: 1)
      letterColor = UIColor(hex: map["letterColor"] as? String) ?? .white
      trash = (map["trash"] as? Bool) ?? false
    }

    /// Changes whenever the tile picture would look different.
    var iconSignature: String {
      [iconUri ?? "", fillsTile ? "full" : "padded", letter, name].joined(separator: "|")
    }

    var iconFile: String {
      let safe = id.unicodeScalars.map { CharacterSet.alphanumerics.contains($0) ? Character($0) : "_" }
      return String(safe) + ".png"
    }
  }

  private static let signaturesKey = "iconSignatures"
  private static let tileSize: CGFloat = 256
  private static let paddedScale: CGFloat = 0.72

  @objc static func requiresMainQueueSetup() -> Bool { false }

  // MARK: - Sync

  @objc(sync:resolver:rejecter:)
  func sync(
    _ payload: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let apps = ((payload["apps"] as? [Any]) ?? []).compactMap(ShortcutApp.init)
    let quickIDs = (payload["quickActionIds"] as? [String]) ?? []

    Task.detached(priority: .utility) {
      do {
        try await Self.writeSnapshot(apps)
        await MainActor.run {
          Self.setQuickActions(quickIDs.compactMap { id in apps.first { $0.id == id && !$0.trash } })
        }
        if #available(iOS 14.0, *) {
          WidgetCenter.shared.reloadAllTimelines()
        }
        if #available(iOS 16.0, *) {
          WebNestAppShortcuts.updateAppShortcutParameters()
        }
        resolve(nil)
      } catch {
        reject("sync_failed", error.localizedDescription, error)
      }
    }
  }

  private static func writeSnapshot(_ apps: [ShortcutApp]) async throws {
    guard let iconsFolder = WebNestSharedApps.iconsFolder,
          let snapshotURL = WebNestSharedApps.snapshotURL
    else {
      throw NSError(domain: "WebNestShortcuts", code: 1, userInfo: [NSLocalizedDescriptionKey: "App Group unavailable"])
    }
    let files = FileManager.default
    try files.createDirectory(at: iconsFolder, withIntermediateDirectories: true)

    let defaults = UserDefaults(suiteName: WebNestSharedApps.appGroup)
    var signatures = (defaults?.dictionary(forKey: signaturesKey) as? [String: String]) ?? [:]
    let active = apps.filter { !$0.trash }

    for app in active {
      let fileURL = iconsFolder.appendingPathComponent(app.iconFile)
      if signatures[app.id] == app.iconSignature, files.fileExists(atPath: fileURL.path) {
        continue
      }
      let source = await loadImage(app.iconUri)
      if let data = renderTile(app, source: source).pngData() {
        try data.write(to: fileURL, options: .atomic)
        signatures[app.id] = app.iconSignature
      }
    }

    // Forget pictures of apps that are gone or in Trash.
    let keep = Set(active.map(\.iconFile))
    for file in (try? files.contentsOfDirectory(atPath: iconsFolder.path)) ?? [] where !keep.contains(file) {
      try? files.removeItem(at: iconsFolder.appendingPathComponent(file))
    }
    let activeIDs = Set(active.map(\.id))
    signatures = signatures.filter { activeIDs.contains($0.key) }
    defaults?.set(signatures, forKey: signaturesKey)

    let snapshot = active.map {
      WebNestSharedApps.App(id: $0.id, name: $0.name, link: $0.link, iconFile: $0.iconFile)
    }
    try JSONEncoder().encode(snapshot).write(to: snapshotURL, options: .atomic)
  }

  @MainActor
  private static func setQuickActions(_ apps: [ShortcutApp]) {
    UIApplication.shared.shortcutItems = apps.map { app in
      UIApplicationShortcutItem(
        type: WebNestQuickActions.openType,
        localizedTitle: app.name,
        localizedSubtitle: nil,
        icon: UIApplicationShortcutIcon(systemImageName: "globe"),
        userInfo: [WebNestQuickActions.linkKey: app.link as NSString]
      )
    }
  }

  // MARK: - Separate sign-ins per app (src/services/webSessions.ts)

  // An app with its own session uses its own website data store (cookies and site data),
  // which WebKit offers from iOS 17. The store is fixed when a WKWebView is created, so
  // JS names it here first and the patched react-native-webview reads it when it builds
  // the next web view (see patches/react-native-webview+*.patch). An environment variable
  // carries the id so the app and the library need no compile-time link to each other.
  private static let webSessionVariable = "WEBNEST_WEB_SESSION"

  @objc(isWebSessionSupported:rejecter:)
  func isWebSessionSupported(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    if #available(iOS 17.0, *) {
      resolve(true)
    } else {
      resolve(false)
    }
  }

  @objc(setNextWebSession:resolver:rejecter:)
  func setNextWebSession(
    _ sessionId: NSString?,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    if let id = sessionId as String?, UUID(uuidString: id) != nil {
      setenv(Self.webSessionVariable, id, 1)
    } else {
      unsetenv(Self.webSessionVariable)
    }
    resolve(nil)
  }

  @objc(deleteWebSessions:resolver:rejecter:)
  func deleteWebSessions(
    _ sessionIds: NSArray,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard #available(iOS 17.0, *) else {
      resolve(nil)
      return
    }
    let identifiers = sessionIds.compactMap { ($0 as? String).flatMap { UUID(uuidString: $0) } }
    DispatchQueue.main.async {
      let group = DispatchGroup()
      for identifier in identifiers {
        group.enter()
        // Fails while a web view still uses the store; nothing to erase in that case.
        WKWebsiteDataStore.remove(forIdentifier: identifier) { _ in group.leave() }
      }
      group.notify(queue: .main) { resolve(nil) }
    }
  }

  // MARK: - Pending links

  @objc(takePendingOpen:rejecter:)
  func takePendingOpen(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    resolve(WebNestLinkInbox.takePending())
  }

  // MARK: - Save icon to Photos (to use as a Shortcuts Home Screen icon)

  @objc(saveIconToPhotos:resolver:rejecter:)
  func saveIconToPhotos(
    _ value: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let app = ShortcutApp(value as? [String: Any]) else {
      resolve(false)
      return
    }
    Task.detached(priority: .userInitiated) {
      let image = Self.renderTile(app, source: await Self.loadImage(app.iconUri))
      PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
        guard status == .authorized || status == .limited else {
          resolve(false)
          return
        }
        PHPhotoLibrary.shared().performChanges({
          PHAssetChangeRequest.creationRequestForAsset(from: image)
        }) { success, _ in
          resolve(success)
        }
      }
    }
  }

  // MARK: - Drawing the tile (like src/components/SiteIcon.tsx)

  private static func loadImage(_ uri: String?) async -> UIImage? {
    guard let uri, let url = URL(string: uri) else {
      return nil
    }
    if url.isFileURL {
      return UIImage(contentsOfFile: url.path)
    }
    if uri.hasPrefix("data:"), let comma = uri.firstIndex(of: ",") {
      return Data(base64Encoded: String(uri[uri.index(after: comma)...])).flatMap(UIImage.init(data:))
    }
    guard url.scheme == "http" || url.scheme == "https" else {
      return nil
    }
    var request = URLRequest(url: url)
    request.timeoutInterval = 8
    guard let result = try? await URLSession.shared.data(for: request),
          let http = result.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode)
    else {
      return nil
    }
    return UIImage(data: result.0) // SVG and unreadable icons fall back to the letter tile
  }

  private static func renderTile(_ app: ShortcutApp, source: UIImage?) -> UIImage {
    let size = CGSize(width: tileSize, height: tileSize)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      let bounds = CGRect(origin: .zero, size: size)
      guard let source, source.size.width > 0, source.size.height > 0 else {
        app.tileColor.setFill()
        context.fill(bounds)
        let font = UIFont.systemFont(ofSize: tileSize * 0.42, weight: .heavy)
        let text = NSAttributedString(string: app.letter, attributes: [.font: font, .foregroundColor: app.letterColor])
        let textSize = text.size()
        text.draw(at: CGPoint(x: (tileSize - textSize.width) / 2, y: (tileSize - textSize.height) / 2))
        return
      }

      UIColor.white.setFill()
      context.fill(bounds)
      let box = app.fillsTile ? tileSize : tileSize * paddedScale
      let scale = app.fillsTile
        ? max(box / source.size.width, box / source.size.height)
        : min(box / source.size.width, box / source.size.height)
      let drawSize = CGSize(width: source.size.width * scale, height: source.size.height * scale)
      context.cgContext.clip(to: bounds.insetBy(dx: (tileSize - box) / 2, dy: (tileSize - box) / 2))
      source.draw(in: CGRect(
        x: (tileSize - drawSize.width) / 2,
        y: (tileSize - drawSize.height) / 2,
        width: drawSize.width,
        height: drawSize.height
      ))
    }
  }
}

private extension UIColor {
  convenience init?(hex: String?) {
    guard var value = hex?.trimmingCharacters(in: .whitespaces), value.hasPrefix("#") else {
      return nil
    }
    value.removeFirst()
    guard value.count == 6, let rgb = UInt32(value, radix: 16) else {
      return nil
    }
    self.init(
      red: CGFloat((rgb >> 16) & 0xFF) / 255,
      green: CGFloat((rgb >> 8) & 0xFF) / 255,
      blue: CGFloat(rgb & 0xFF) / 255,
      alpha: 1
    )
  }
}
