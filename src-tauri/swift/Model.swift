// Judgements from Apple's on-device language model (Foundation Models, macOS 26): whether a
// typed answer means the same as the card's, what may trouble a card being written, and why a
// card keeps being missed. It never writes cards. Rust calls skola_model with a JSON request
// and gets JSON back, or null where the model is missing, not ready, or fails.
// Everything runs on the device.

import Foundation
import FoundationModels

// Long cards are cut so a request stays well inside the model's context.
private func cut(_ text: String, _ limit: Int = 1200) -> String {
	text.count > limit ? String(text.prefix(limit)) + "…" : text
}

private struct Request: Decodable {
	let task: String
	var prompt = ""
	var answer = ""
	var typed = ""
	// For diagnose: answers given when the card was missed, with any mistake note.
	var misses: [String] = []
	// For diagnose: the closest other card, as "prompt — answer".
	var other = ""

	enum CodingKeys: String, CodingKey { case task, prompt, answer, typed, misses, other }

	init(from decoder: Decoder) throws {
		let c = try decoder.container(keyedBy: CodingKeys.self)
		task = try c.decode(String.self, forKey: .task)
		prompt = cut(try c.decodeIfPresent(String.self, forKey: .prompt) ?? "")
		answer = cut(try c.decodeIfPresent(String.self, forKey: .answer) ?? "")
		typed = cut(try c.decodeIfPresent(String.self, forKey: .typed) ?? "")
		misses = (try c.decodeIfPresent([String].self, forKey: .misses) ?? []).suffix(6).map {
			cut($0, 300)
		}
		other = cut(try c.decodeIfPresent(String.self, forKey: .other) ?? "", 400)
	}
}

@available(macOS 26, *)
@Generable
private enum Verdict {
	case same, incomplete, wrong
}

// Each judgement first thinks aloud: a small model judges far better with a reason in front of
// its verdict than without. The reason is not shown.
@available(macOS 26, *)
@Generable
private struct Check {
	@Guide(
		description:
			"Go through the reference part by part (each item, name, value) and say for each whether the typed answer has it. Synonyms and translations count as having it (Kammer = Ventrikel, heart = Herz); when the prompt asks for a form of a word (a plural, a case, a spelling), only the exact form does."
	)
	var reason: String
	@Guide(
		description:
			"same: the typed answer has every part of the reference, in any words. incomplete: what it says is right, but one or more parts of the reference are missing. wrong: it states something different, such as another value, side or name."
	)
	var verdict: Verdict
	@Guide(
		description:
			"Empty unless the verdict is incomplete. Then the missing parts, copied word for word from the reference and separated by commas."
	)
	var missing: String
}

// Separate yes-or-no questions: a small model mixes up the cases of one long list.
@available(macOS 26, *)
@Generable
private struct Reading {
	@Guide(description: "One sentence on what the prompt asks for.")
	var reason: String
	@Guide(description: "true only if the prompt is phrased so that it is answered with yes or no")
	var yesNo: Bool
	@Guide(
		description:
			"true only if the prompt asks what a single term or word means, or for its translation (\"What does tachycardia mean?\", \"Hund auf Englisch?\"). Questions about effects, causes, places or properties are false."
	)
	var definition: Bool
	@Guide(
		description:
			"true only if the answer is a figure or recommendation likely to change within a few years: guideline targets, recommended doses, statistics, versions, prices, current office holders. Anatomy, mechanisms and settled facts are false."
	)
	var changes: Bool
}

@available(macOS 26, *)
@Generable
private struct Diagnosis {
	@Guide(description: "One sentence on what the wrong answers have in common.")
	var reason: String
	@Guide(description: "true if most wrong answers are the answer of the other card")
	var otherCard: Bool
	@Guide(
		description:
			"true if most wrong answers would also be correct answers to the prompt as it is worded, only not the one the reference gives"
	)
	var fairAnswers: Bool
	@Guide(description: "true if most wrong answers name some, but not all, of the parts of the reference")
	var partOfIt: Bool
}

@available(macOS 26, *)
private enum Model {
	static let options = GenerationOptions(samplingMode: .greedy)
	// Cards on medicine, history or law trip the default guardrails; the learner's own notes
	// are not a risk to guard against.
	static let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)

	static var available: Bool {
		if case .available = model.availability { return true }
		return false
	}

	static func session(_ instructions: String) -> LanguageModelSession {
		LanguageModelSession(model: model, instructions: instructions)
	}

	// The guardrails pass harmless medicine (antidotes, doses, overdoses) only in plain text:
	// structured output is filtered more strictly, and instructions don't change it. So a
	// judgement that fails is asked again for one word, which is read back to one of `words`.
	// Any failure counts: the guardrail's error is named differently from one macOS to the next.
	static func oneWord(_ instructions: String, _ prompt: String, _ words: [String]) async throws
		-> String?
	{
		let reply = try await session(
			"\(instructions) Reply with one word: \(words.joined(separator: ", "))."
		).respond(to: prompt, options: options).content.lowercased()
		// The word that comes last, should the reply say more than one.
		return words
			.compactMap { word in reply.range(of: word, options: .backwards).map { (word, $0.lowerBound) } }
			.max { $0.1 < $1.1 }?.0
	}

	static func run(_ request: Request) async throws -> Any? {
		switch request.task {
		case "available":
			return available
		case "check":
			let instructions =
				"You compare a learner's typed answer with the reference answer of a flashcard. Judge meaning, not wording: synonyms, another word order, a translation of a term (Latin, German, English), articles and filler words do not matter. A different or missing fact, name, side, number, unit, or grammatical form the prompt asks for does matter."
			let prompt = "Prompt: \(request.prompt)\nReference: \(request.answer)\nTyped: \(request.typed)"
			let check: Check
			do {
				check = try await session(instructions).respond(
					to: prompt, generating: Check.self, options: options
				).content
			} catch {
				// Without the structured answer there are no missing parts to name.
				guard
					let verdict = try await oneWord(
						instructions
							+ " same: the typed answer says what the reference says, in any words. incomplete: it says part of it and nothing wrong. wrong: it names something else.",
						prompt, ["incomplete", "same", "wrong"])
				else { return nil }
				return ["verdict": verdict, "missing": [String]()]
			}
			let verdict = "\(check.verdict)"
			// Split as a list is written: "3,5" is one number, "Stase, Endothelschaden" two parts.
			let missing = check.missing
				.replacingOccurrences(of: #",\s+|;"#, with: "\u{1F}", options: .regularExpression)
				.components(separatedBy: "\u{1F}")
				.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
				.filter { !$0.isEmpty }
			return ["verdict": verdict, "missing": verdict == "incomplete" ? missing : []]
		case "read":
			let reading = try await session(
				"You look over a flashcard someone is writing, the way an experienced learner would. Be sparing: most cards are fine, and a problem is worth naming only when it is clear."
			).respond(
				to:
					"Prompt: \(request.prompt)\nAnswer: \(request.answer.isEmpty ? "(none yet)" : request.answer)",
				generating: Reading.self,
				options: options
			).content
			let issue = reading.yesNo ? "yesNo" : "none"
			return ["issue": issue, "definition": reading.definition, "changes": reading.changes]
		case "diagnose":
			let misses = request.misses.map { "- \($0)" }.joined(separator: "\n")
			let other = request.other.isEmpty ? "(none)" : request.other
			let instructions =
				"A learner keeps missing a flashcard. Compare their wrong answers with the reference and with one other card they have."
			let prompt =
				"Prompt: \(request.prompt)\nReference: \(request.answer)\nWrong answers:\n\(misses)\nOther card: \(other)"
			let cause: String
			do {
				let diagnosis = try await session(instructions).respond(
					to: prompt, generating: Diagnosis.self, options: options
				).content
				cause =
					diagnosis.otherCard && !request.other.isEmpty
					? "confused"
					: diagnosis.partOfIt ? "tooBig" : diagnosis.fairAnswers ? "ambiguous" : "notUnderstood"
			} catch {
				let word = try await oneWord(
					instructions
						+ " confused: the wrong answers are the other card's answer. partial: they get part of the reference. fair: they would also be fair answers to the prompt. unclear: none of these.",
					prompt, ["confused", "partial", "fair", "unclear"])
				let causes = [
					"confused": request.other.isEmpty ? "notUnderstood" : "confused",
					"partial": "tooBig", "fair": "ambiguous", "unclear": "notUnderstood",
				]
				guard let word, let found = causes[word] else { return nil }
				cause = found
			}
			return ["cause": cause]
		default:
			return nil
		}
	}
}

// Blocks until the model answers. Rust calls it off the main thread, one request per thread.
@_cdecl("skola_model")
public func skolaModel(_ input: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
	guard #available(macOS 26, *) else { return nil }
	let data = Data(String(cString: input).utf8)
	guard let request = try? JSONDecoder().decode(Request.self, from: data) else { return nil }
	if request.task != "available" && !Model.available { return nil }

	nonisolated(unsafe) var result: Any?
	let done = DispatchSemaphore(value: 0)
	Task.detached {
		do { result = try await Model.run(request) } catch {
			FileHandle.standardError.write(Data("skola_model \(request.task): \(error)\n".utf8))
		}
		done.signal()
	}
	done.wait()

	guard let result,
		let output = try? JSONSerialization.data(withJSONObject: result, options: .fragmentsAllowed)
	else { return nil }
	return strdup(String(decoding: output, as: UTF8.self))
}
