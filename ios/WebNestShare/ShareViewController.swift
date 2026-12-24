import UIKit
import UniformTypeIdentifiers

/// "Add to WebNest" in the iOS share sheet (Safari, Chrome, Arc, Firefox, Edge, Brave, DuckDuckGo…).
/// It saves the shared link to the App Group inbox and confirms on the spot; WebNest adds it
/// (with name and icon) the next time it opens, or right away if "Open WebNest" is tapped.
final class ShareViewController: UIViewController {
  private static let appGroup = "group.ing.webnest"
  private static let pendingKey = "pendingSharedLinks"

  private let card = UIView()
  private let iconView = UIImageView()
  private let titleLabel = UILabel()
  private let detailLabel = UILabel()
  private let openButton = UIButton(type: .system)
  private let doneButton = UIButton(type: .system)
  private var autoCloseTimer: Timer?

  override func viewDidLoad() {
    super.viewDidLoad()
    buildCard()
    titleLabel.text = "Adding to WebNest…"
    detailLabel.text = " "
    findSharedLink { [weak self] link in
      DispatchQueue.main.async { self?.handle(link: link) }
    }
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    card.transform = CGAffineTransform(translationX: 0, y: 40)
    card.alpha = 0
    UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.8, initialSpringVelocity: 0.5) {
      self.card.transform = .identity
      self.card.alpha = 1
    }
  }

  // MARK: - Link handling

  private func handle(link: URL?) {
    guard let link = link else {
      titleLabel.text = "No link found"
      detailLabel.text = "Share a web page to add it to WebNest."
      iconView.image = UIImage(systemName: "exclamationmark.circle.fill")
      iconView.tintColor = .systemOrange
      openButton.isHidden = true
      return
    }

    save(link: link)
    UINotificationFeedbackGenerator().notificationOccurred(.success)
    titleLabel.text = "Added to WebNest"
    detailLabel.text = link.host?.replacingOccurrences(of: "www.", with: "") ?? link.absoluteString
    iconView.image = UIImage(systemName: "checkmark.circle.fill")
    iconView.tintColor = UIColor(red: 0.42, green: 0.30, blue: 1.0, alpha: 1)
    autoCloseTimer = Timer.scheduledTimer(withTimeInterval: 2.6, repeats: false) { [weak self] _ in
      self?.close()
    }
  }

  private func save(link: URL) {
    guard let defaults = UserDefaults(suiteName: Self.appGroup) else { return }
    var pending = defaults.stringArray(forKey: Self.pendingKey) ?? []
    if !pending.contains(link.absoluteString) {
      pending.append(link.absoluteString)
    }
    defaults.set(pending, forKey: Self.pendingKey)
  }

  /// Browsers share a URL item; some share plain text that contains the link.
  private func findSharedLink(completion: @escaping (URL?) -> Void) {
    let providers = (extensionContext?.inputItems as? [NSExtensionItem])?
      .flatMap { $0.attachments ?? [] } ?? []

    if let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }) {
      provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { item, _ in
        if let url = item as? URL, url.scheme?.hasPrefix("http") == true {
          completion(url)
        } else if let data = item as? Data, let url = URL(dataRepresentation: data, relativeTo: nil) {
          completion(url)
        } else {
          completion(nil)
        }
      }
      return
    }

    if let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) }) {
      provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { item, _ in
        completion((item as? String).flatMap(Self.firstLink(in:)))
      }
      return
    }

    completion(nil)
  }

  private static func firstLink(in text: String) -> URL? {
    let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    let range = NSRange(text.startIndex..., in: text)
    return detector?.firstMatch(in: text, options: [], range: range)?.url
  }

  // MARK: - Actions

  @objc private func openWebNest() {
    autoCloseTimer?.invalidate()
    // The app reads the inbox when it opens; this link just brings it to the front.
    if let url = URL(string: "webnest://inbox") {
      var responder: UIResponder? = self
      while let current = responder {
        if let application = current as? UIApplication {
          application.open(url, options: [:], completionHandler: nil)
          break
        }
        responder = current.next
      }
    }
    close()
  }

  @objc private func close() {
    autoCloseTimer?.invalidate()
    UIView.animate(withDuration: 0.2, animations: {
      self.card.alpha = 0
      self.card.transform = CGAffineTransform(translationX: 0, y: 30)
    }, completion: { _ in
      self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    })
  }

  // MARK: - Layout

  private func buildCard() {
    // Tapping outside the card closes it (a sibling view, so it never swallows button taps).
    let backdrop = UIView(frame: view.bounds)
    backdrop.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    backdrop.backgroundColor = UIColor.black.withAlphaComponent(0.25)
    backdrop.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(close)))
    view.addSubview(backdrop)

    card.backgroundColor = .secondarySystemGroupedBackground
    card.layer.cornerRadius = 28
    card.layer.cornerCurve = .continuous
    card.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)

    iconView.image = UIImage(systemName: "square.grid.2x2.fill")
    iconView.tintColor = UIColor(red: 0.42, green: 0.30, blue: 1.0, alpha: 1)
    iconView.contentMode = .scaleAspectFit
    iconView.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 34, weight: .semibold)

    titleLabel.font = .systemFont(ofSize: 20, weight: .bold)
    titleLabel.textColor = .label
    titleLabel.textAlignment = .center
    detailLabel.font = .systemFont(ofSize: 15, weight: .medium)
    detailLabel.textColor = .secondaryLabel
    detailLabel.textAlignment = .center
    detailLabel.numberOfLines = 2

    style(openButton, title: "Open WebNest", filled: true, action: #selector(openWebNest))
    style(doneButton, title: "Done", filled: false, action: #selector(close))

    let buttons = UIStackView(arrangedSubviews: [doneButton, openButton])
    buttons.axis = .horizontal
    buttons.spacing = 10
    buttons.distribution = .fillEqually

    let stack = UIStackView(arrangedSubviews: [iconView, titleLabel, detailLabel, buttons])
    stack.axis = .vertical
    stack.alignment = .fill
    stack.spacing = 8
    stack.setCustomSpacing(18, after: detailLabel)
    stack.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(stack)

    NSLayoutConstraint.activate([
      card.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
      card.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
      card.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
      card.widthAnchor.constraint(lessThanOrEqualToConstant: 520),
      stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
      stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
      stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -20),
      buttons.heightAnchor.constraint(equalToConstant: 50),
      iconView.heightAnchor.constraint(equalToConstant: 40),
    ])
  }

  private func style(_ button: UIButton, title: String, filled: Bool, action: Selector) {
    let violet = UIColor(red: 0.42, green: 0.30, blue: 1.0, alpha: 1)
    button.setTitle(title, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
    button.setTitleColor(filled ? .white : violet, for: .normal)
    button.backgroundColor = filled ? violet : violet.withAlphaComponent(0.12)
    button.layer.cornerRadius = 25
    button.layer.cornerCurve = .continuous
    button.addTarget(self, action: action, for: .touchUpInside)
  }
}
