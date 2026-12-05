// Judgements from Gemini for every device that syncs with this server: whether a typed answer
// means the same as the card's, what may trouble a card being written, why a card keeps being
// missed, and which of the learner's existing tags fit a card. It never writes cards.

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

type Request =
	| { task: 'check'; prompt: string; answer: string; typed: string }
	| { task: 'read'; prompt: string; answer: string }
	| { task: 'diagnose'; prompt: string; answer: string; misses: string[]; other: string }
	| { task: 'tag'; tags: TagChoice[]; cards: TagCard[] };

// A tag the learner already uses, with a few prompts of cards that carry it.
export type TagChoice = { tag: string; prompts: string[] };
export type TagCard = { id: string; prompt: string; answer: string; tags: string[] };

export const MAX_TAGS = 300;
export const MAX_TAG_CARDS = 20;

// Long cards are cut: a judgement needs the gist, not a chapter.
const cut = (value: unknown, limit = 1200) => {
	const text = typeof value === 'string' ? value : '';
	return text.length > limit ? `${text.slice(0, limit)}…` : text;
};

export function parseRequest(body: unknown): Request | null {
	const b = (body ?? {}) as Record<string, unknown>;
	const [prompt, answer] = [cut(b.prompt), cut(b.answer)];
	if (b.task === 'check') return { task: 'check', prompt, answer, typed: cut(b.typed) };
	if (b.task === 'read') return { task: 'read', prompt, answer };
	if (b.task === 'diagnose') {
		const misses = Array.isArray(b.misses) ? b.misses.slice(-6).map((m) => cut(m, 300)) : [];
		return { task: 'diagnose', prompt, answer, misses, other: cut(b.other, 400) };
	}
	if (b.task === 'tag') {
		const list = (value: unknown): Record<string, unknown>[] =>
			Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
		const tags = list(b.tags)
			.slice(0, MAX_TAGS)
			.map((t) => ({
				tag: cut(t?.tag, 100),
				prompts: list(t?.prompts)
					.slice(0, 3)
					.map((p) => cut(p, 120))
			}))
			.filter((t) => t.tag);
		const cards = list(b.cards)
			.slice(0, MAX_TAG_CARDS)
			.map((c) => ({
				id: cut(c?.id, 64),
				prompt: cut(c?.prompt, 600),
				answer: cut(c?.answer, 400),
				tags: list(c?.tags).map((t) => cut(t, 100))
			}))
			.filter((c) => c.id);
		return tags.length && cards.length ? { task: 'tag', tags, cards } : null;
	}
	return null;
}

type Task = { instructions: string; input: string; schema: object };

function task(request: Request): Task {
	switch (request.task) {
		case 'check':
			return {
				instructions:
					"You check a learner's typed answer to a flashcard against the card's reference answer. Judge meaning, not wording: synonyms, abbreviations in common use (ACC for Acetylcystein), translations of a term (Latin, German, English), another order and filler words do not matter. A different or missing fact, name, side, number or unit does matter, and so does the form of a word when the prompt asks for that form (a plural, a case).",
				input: `Prompt: ${request.prompt}\nReference: ${request.answer}\nTyped: ${request.typed}`,
				schema: {
					type: 'object',
					properties: {
						verdict: {
							type: 'string',
							enum: ['same', 'incomplete', 'wrong'],
							description:
								'same: the typed answer has every part of the reference, in any words. incomplete: what it says is right, but parts of the reference are missing. wrong: it states something else.'
						},
						missing: {
							type: 'array',
							items: { type: 'string' },
							description:
								'For incomplete only: each missing part, copied word for word from the reference. Empty otherwise.'
						}
					},
					required: ['verdict', 'missing']
				}
			};
		case 'read':
			return {
				instructions:
					'You look over a flashcard someone is writing, the way an experienced learner would. Be sparing: most cards are fine.',
				input: `Prompt: ${request.prompt}\nAnswer: ${request.answer || '(none yet)'}`,
				schema: {
					type: 'object',
					properties: {
						yesNo: {
							type: 'boolean',
							description: 'true only if the prompt is phrased to be answered with yes or no'
						},
						definition: {
							type: 'boolean',
							description:
								'true only if the prompt asks what a single term or word means, or for its translation'
						},
						changes: {
							type: 'boolean',
							description:
								'true only if the answer is a figure or recommendation likely to change within a few years: guideline targets, recommended doses, statistics, versions, prices, office holders'
						}
					},
					required: ['yesNo', 'definition', 'changes']
				}
			};
		case 'diagnose':
			return {
				instructions:
					'A learner keeps missing a flashcard. Compare their wrong answers with the reference, and with one other card they have, to judge why.',
				input: `Prompt: ${request.prompt}\nReference: ${request.answer}\nWrong answers:\n${request.misses.map((m) => `- ${m}`).join('\n')}\nOther card: ${request.other || '(none)'}`,
				schema: {
					type: 'object',
					properties: {
						cause: {
							type: 'string',
							enum: ['confused', 'ambiguous', 'tooBig', 'notUnderstood'],
							description:
								'confused: the wrong answers are what the other card asks for. ambiguous: they would also be fair answers to the prompt as worded. tooBig: they get some of the parts of the reference and leave out others. notUnderstood: none of these.'
						}
					},
					required: ['cause']
				}
			};
		case 'tag': {
			const tags = request.tags.map((t) => t.tag);
			return {
				instructions:
					'You file flashcards under the tags their learner already uses. For each card, choose the tags from the list that clearly say what the card is about; none if none do. Choose the most specific tag that fits, and do not add one only because the card is loosely related. A card that already has tags may still get another that fits. Never use a tag that is not in the list, and give each card at most three.',
				input: `Tags (with example cards):\n${request.tags.map((t) => `- ${t.tag}${t.prompts.length ? ` (e.g. ${t.prompts.map((p) => JSON.stringify(p)).join('; ')})` : ''}`).join('\n')}\n\nCards:\n${request.cards.map((c) => `[${c.id}] ${c.prompt} — ${c.answer || '(no answer yet)'}${c.tags.length ? ` (already tagged: ${c.tags.join(', ')})` : ''}`).join('\n')}`,
				schema: {
					type: 'object',
					properties: {
						cards: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									id: { type: 'string' },
									tags: {
										type: 'array',
										items: { type: 'string', enum: tags },
										maxItems: 3
									}
								},
								required: ['id', 'tags']
							}
						}
					},
					required: ['cards']
				}
			};
		}
	}
}

// The answer as the app expects it, or null where Gemini gave none that fits.
function shape(request: Request, value: Record<string, unknown>) {
	switch (request.task) {
		case 'check': {
			const verdict = value.verdict;
			if (verdict !== 'same' && verdict !== 'incomplete' && verdict !== 'wrong') return null;
			const missing = Array.isArray(value.missing) ? value.missing.map(String) : [];
			return { verdict, missing: verdict === 'incomplete' ? missing : [] };
		}
		case 'read':
			return {
				issue: value.yesNo === true ? 'yesNo' : 'none',
				definition: value.definition === true,
				changes: value.changes === true
			};
		case 'diagnose': {
			const causes = ['confused', 'ambiguous', 'tooBig', 'notUnderstood'];
			if (!causes.includes(value.cause as string)) return null;
			// Without another card there is nothing to be confused with.
			return {
				cause: value.cause === 'confused' && !request.other ? 'notUnderstood' : value.cause
			};
		}
		case 'tag': {
			if (!Array.isArray(value.cards)) return null;
			const allowed = new Set(request.tags.map((t) => t.tag));
			const found = new Map<string, unknown[]>();
			for (const item of value.cards as { id?: unknown; tags?: unknown }[])
				if (typeof item?.id === 'string' && Array.isArray(item.tags)) found.set(item.id, item.tags);
			// Every card asked about gets an answer, so none is asked about again for want of one.
			// A tag the model made up, or the card has already, is dropped.
			return {
				cards: request.cards.map((card) => ({
					id: card.id,
					tags: [...new Set(found.get(card.id) ?? [])]
						.filter((tag): tag is string => typeof tag === 'string')
						.filter((tag) => allowed.has(tag) && !card.tags.includes(tag))
						.slice(0, 3)
				}))
			};
		}
	}
}

// Study cards on medicine name doses, poisons and overdoses; the learner's own notes are not
// what the filters are for.
const SAFETY = [
	'HARM_CATEGORY_HARASSMENT',
	'HARM_CATEGORY_HATE_SPEECH',
	'HARM_CATEGORY_SEXUALLY_EXPLICIT',
	'HARM_CATEGORY_DANGEROUS_CONTENT'
].map((category) => ({ category, threshold: 'BLOCK_NONE' }));

export async function askGemini(
	request: Request,
	key: string,
	model: string,
	fetcher: typeof fetch = fetch
) {
	const { instructions, input, schema } = task(request);
	const response = await fetcher(`${API}/${model}:generateContent`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
		body: JSON.stringify({
			systemInstruction: { parts: [{ text: instructions }] },
			contents: [{ role: 'user', parts: [{ text: input }] }],
			safetySettings: SAFETY,
			generationConfig: {
				temperature: 0,
				responseMimeType: 'application/json',
				responseJsonSchema: schema,
				thinkingConfig: { thinkingLevel: 'MINIMAL' }
			}
		}),
		signal: AbortSignal.timeout(15_000)
	});
	if (!response.ok) throw new Error(`Gemini answered ${response.status}: ${await response.text()}`);
	const body = (await response.json()) as {
		candidates?: { content?: { parts?: { text?: string }[] } }[];
	};
	const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
	if (!text) return null;
	return shape(request, JSON.parse(text) as Record<string, unknown>);
}
