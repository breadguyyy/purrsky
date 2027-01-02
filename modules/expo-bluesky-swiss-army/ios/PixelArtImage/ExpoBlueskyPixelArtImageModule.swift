import ExpoModulesCore
import UIKit

public class ExpoBlueskyPixelArtImageModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoBlueskyPixelArtImage")

    View(PixelArtImageView.self) {
      Prop("uri") { (view: PixelArtImageView, prop: String) in
        view.setUri(prop)
      }
    }
  }
}

class PixelArtImageView: ExpoView {
  private static let cache = NSCache<NSString, UIImage>()
  private let imageView = UIImageView()
  private var currentUri: String = ""
  private var activeTask: URLSessionDataTask?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    imageView.contentMode = .scaleToFill
    imageView.isUserInteractionEnabled = false
    imageView.layer.magnificationFilter = .nearest
    imageView.layer.minificationFilter = .nearest
    addSubview(imageView)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    imageView.frame = bounds
  }

  func setUri(_ uri: String) {
    if uri == currentUri { return }
    currentUri = uri
    activeTask?.cancel()
    activeTask = nil

    if uri.isEmpty {
      imageView.image = nil
      return
    }

    if let cached = Self.cache.object(forKey: uri as NSString) {
      imageView.image = cached
      return
    }

    imageView.image = nil

    if uri.hasPrefix("http://") || uri.hasPrefix("https://"), let url = URL(string: uri) {
      let requestedUri = uri
      let task = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
        guard let data = data, let image = UIImage(data: data) else { return }
        Self.cache.setObject(image, forKey: requestedUri as NSString)
        DispatchQueue.main.async {
          guard let self = self, self.currentUri == requestedUri else { return }
          self.imageView.image = image
        }
      }
      activeTask = task
      task.resume()
      return
    }

    let localImage: UIImage?
    if uri.hasPrefix("file://"), let url = URL(string: uri) {
      localImage = UIImage(contentsOfFile: url.path)
    } else {
      localImage = UIImage(named: uri) ?? UIImage(contentsOfFile: uri)
    }

    if let image = localImage {
      Self.cache.setObject(image, forKey: uri as NSString)
      imageView.image = image
    }
  }
}
