// Text embeddings from Apple's on-device NaturalLanguage model, for finding cards about the
// same thing. Rust calls skola_embed with a JSON array of strings and gets a JSON array back:
// one vector (the mean of the token vectors) per string, or null where there is none.
// Everything runs on the device; nothing is downloaded but Apple's own model assets.

import Foundation
import NaturalLanguage

@available(macOS 14, *)
private final class Embedder {
	static let shared = Embedder()

	// One model covers every Latin-script language, so German and English cards compare.
	private let model = NLContextualEmbedding(script: .latin)
	private var loaded = false
	private var requested = false

	func vectors(for texts: [String]) -> [[Float]?] {
		guard let model, ready(model) else { return texts.map { _ in nil } }
		return texts.map { text in
			guard !text.isEmpty, let result = try? model.embeddingResult(for: text, language: nil)
			else { return nil }
			var sum = [Double](repeating: 0, count: model.dimension)
			var count = 0.0
			result.enumerateTokenVectors(in: text.startIndex..<text.endIndex) { vector, _ in
				for i in vector.indices { sum[i] += vector[i] }
				count += 1
				return true
			}
			return count > 0 ? sum.map { Float($0 / count) } : nil
		}
	}

	// The assets come with macOS but may not be on disk yet: ask once, answer nothing until then.
	private func ready(_ model: NLContextualEmbedding) -> Bool {
		if loaded { return true }
		if !model.hasAvailableAssets {
			if !requested {
				requested = true
				model.requestAssets { _, _ in }
			}
			return false
		}
		loaded = (try? model.load()) != nil
		return loaded
	}
}

private let lock = NSLock()

@_cdecl("skola_embed")
public func skolaEmbed(_ input: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
	let data = Data(String(cString: input).utf8)
	guard let texts = try? JSONSerialization.jsonObject(with: data) as? [String] else { return nil }
	var vectors: [[Float]?] = texts.map { _ in nil }
	if #available(macOS 14, *) {
		lock.lock()
		vectors = Embedder.shared.vectors(for: texts)
		lock.unlock()
	}
	let json = vectors.map { vector in vector.map { $0 as Any } ?? NSNull() }
	guard let output = try? JSONSerialization.data(withJSONObject: json) else { return nil }
	return strdup(String(decoding: output, as: UTF8.self))
}

@_cdecl("skola_free")
public func skolaFree(_ pointer: UnsafeMutablePointer<CChar>?) {
	free(pointer)
}
