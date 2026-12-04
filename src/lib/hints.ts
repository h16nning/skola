import { NEW_CARD_MEMORY } from './core/scheduler';
import type { Card } from './core/types';
import { toPlainText } from './markdown';
import { embedCards } from './embedding';
import type { Reading } from './model';
import { closestTo, type Vectors } from './similarity';

// Hints while writing a card, after the twenty rules of formulating knowledge: one at a
// time, the one most likely to cost a memory later first.
export type Hint = { text: string; card?: Card };

type Draft = { prompt: string; answer: string };

const DRAFT_ID = '\0draft';
// High: a hint should only name a card that is truly close.
const CLOSE_SCORE = 0.45;
const LONG_ANSWER_WORDS = 20;

const wordCount = (text: string) => toPlainText(text).split(/\s+/).filter(Boolean).length;

// An answer that is a list or runs long: one worth splitting when it is missed.
export function isBig(answer: string) {
	return isList(answer) || wordCount(answer) > LONG_ANSWER_WORDS;
}

// Three or more list lines, or four or more short items separated by commas or semicolons.
export function isList(answer: string) {
	const items = answer.split('\n').filter((line) => /^\s*([-*+]|\d+[.)])\s+\S/.test(line));
	if (items.length >= 3) return true;
	const parts = toPlainText(answer)
		.split(/[,;]/)
		.map((part) => part.trim())
		.filter(Boolean);
	return parts.length >= 4 && parts.every((part) => wordCount(part) <= 3);
}

// The draft as a card, so it is measured like one.
function draftCard(draft: Draft): Card {
	return {
		id: DRAFT_ID,
		prompt: `${draft.prompt} ${draft.answer}`.trim(),
		tags: [],
		parentId: null,
		answers: [],
		answerId: null,
		intervalDays: 0,
		...NEW_CARD_MEMORY,
		dueAt: 0,
		lastReviewedAt: null,
		missDays: 0,
		lastMissedAt: null,
		retired: 0,
		key: false,
		createdAt: 0
	};
}

// Vectors for the draft and the cards, where the desktop app has them (see embedding.ts).
export function hintVectors(draft: Draft, cards: Card[]) {
	return embedCards([draftCard(draft), ...cards.filter((card) => !card.retired)]);
}

// The cards still in use, kept per cards array so the index behind closestTo is built once
// and reused while the same cards are typed against.
const liveCache = new WeakMap<Card[], Card[]>();

function liveCards(cards: Card[]) {
	let live = liveCache.get(cards);
	if (!live) {
		live = cards.filter((card) => !card.retired);
		liveCache.set(cards, live);
	}
	return live;
}

export function closestCard(draft: Draft, cards: Card[], vectors?: Vectors) {
	const card = draftCard(draft);
	if (!card.prompt) return undefined;
	return closestTo(card, liveCards(cards), { minScore: CLOSE_SCORE }, vectors)?.card;
}

// The prompt already holds every word of the answer that carries meaning.
export function givesAway(draft: Draft) {
	const words = (text: string) =>
		toPlainText(text)
			.toLowerCase()
			.split(/[^\p{L}\p{N}]+/u)
			.filter((word) => word.length >= 4);
	const answer = words(draft.answer);
	const prompt = new Set(words(draft.prompt));
	return answer.length > 0 && answer.every((word) => prompt.has(word));
}

// `reading` is the language model's, where there is one (see model.ts). What can be told for
// certain comes first; the model's judgement, which can be wrong, after it.
export function writingHint(
	draft: Draft,
	cards: Card[],
	vectors?: Vectors,
	reading?: Reading | null
): Hint | null {
	const close = closestCard(draft, cards, vectors);
	if (close) return { text: 'Close to a card you have. Similar cards get mixed up:', card: close };
	if ((toPlainText(draft.prompt).match(/\?/g) ?? []).length >= 2)
		return { text: 'Two questions in one prompt. One per card is easier to keep.' };
	if (givesAway(draft)) return { text: 'The prompt gives the answer away.' };
	if (reading?.issue === 'yesNo')
		return { text: 'Yes or no is easy to guess. Asking for the thing itself is harder to fake.' };
	if (isList(draft.answer))
		return { text: 'Lists are hard to remember. One card per item is easier to keep.' };
	if (wordCount(draft.answer) > LONG_ANSWER_WORDS)
		return { text: 'Long answers are hard to keep. Could it be shorter, or two cards?' };
	if (reading?.definition)
		return { text: 'A definition. A second card the other way round helps it stick.' };
	return null;
}
