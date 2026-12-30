import CryptoKit
import ExpoModulesCore

public class ExpoBergamotTranslatorModule: Module {
  /// One per process: it can hold hundreds of megabytes.
  private static let engine = BergamotEngine()

  /// Of its own, so that a translation does not hold up other modules' calls.
  private static let queue = DispatchQueue(
    label: "xyz.blueskyweb.bergamot-translator",
    qos: .userInitiated
  )

  public func definition() -> ModuleDefinition {
    Name("ExpoBergamotTranslator")

    Constant("isAvailable") { true }

    Function("splitSentences") { (text: String, language: String) -> [String] in
      let string = text as NSString
      let tokenizer = CFStringTokenizerCreate(
        nil,
        string,
        CFRange(location: 0, length: string.length),
        kCFStringTokenizerUnitSentence,
        Locale(identifier: language) as CFLocale
      )
      var sentences: [String] = []
      while !CFStringTokenizerAdvanceToNextToken(tokenizer).isEmpty {
        let range = CFStringTokenizerGetCurrentTokenRange(tokenizer)
        sentences.append(
          string.substring(with: NSRange(location: range.location, length: range.length))
        )
      }
      return sentences
    }

    AsyncFunction("sha256Async") { (url: URL) -> String in
      let file = try FileHandle(forReadingFrom: url)
      defer { try? file.close() }
      var hash = SHA256()
      while let chunk = try file.read(upToCount: 1 << 20), !chunk.isEmpty {
        hash.update(data: chunk)
      }
      return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
    .runOnQueue(Self.queue)

    AsyncFunction("translateAsync") { (route: [ModelFiles], sentences: [String]) -> [String] in
      try Self.engine.translate(sentences, paths: route.flatMap { try $0.paths() })
    }
    .runOnQueue(Self.queue)

    AsyncFunction("unloadAsync") {
      Self.engine.unload()
    }
    .runOnQueue(Self.queue)
  }
}

/// `file://` URLs of one language direction's files.
struct ModelFiles: Record {
  @Field var model: URL?
  @Field var lex: URL?
  @Field var sourceVocab: URL?
  @Field var targetVocab: URL?

  func paths() throws -> [String] {
    try [model, lex, sourceVocab, targetVocab].map { url in
      guard let url else { throw MissingModelFileException() }
      return url.path
    }
  }
}

final class MissingModelFileException: Exception {
  override var reason: String {
    "A model file is missing from the route"
  }
}
