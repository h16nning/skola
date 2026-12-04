import { getChosenAnswer } from './core/project';
import type { Card } from './core/types';
import { toPlainText } from './markdown';

export type Closeness = { a: string; b: string; score: number; words: string[] };

const STOPWORDS = new Set(
	`
	the and for are but not you all any can had her was one our out has his how its may new now
	see who did get let say she too use that with have this will your from they been were what
	when which their there than then them these those into some such only also very just more most
	other about would could should after before where while because does each both being over
	under again between through image
	der die das und oder aber nicht ein eine einer eines einem einen ist sind war waren wird werden
	wurde wurden hat haben hatte mit von zum zur bei aus auf für über unter nach vor durch gegen
	ohne sich sie ihr ihre ihren ihm ihn uns wir ich du er es man dem den des als auch noch nur
	wie was wer wo wann warum welche welcher welches dass weil wenn dann doch sehr mehr kann können
	muss müssen soll sollen bzw z.b usw etc ggf dies diese dieser dieses jede jeder jedes alle
	keine kein immer meist meistens
	`
		.split(/\s+/)
		.filter(Boolean)
);

export function words(text: string) {
	return (
		toPlainText(text)
			.toLowerCase()
			.match(/\p{L}[\p{L}\p{N}]*/gu) ?? []
	).filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

// Crude stem so inflections meet: Kammern and Kammer, Glomerulum and glomeruläre.
export function stem(word: string) {
	let base = word;
	while (base.length > 5 && /(en|er|es|e|n|s)$/.test(base)) {
		base = base.replace(/(en|er|es|e|n|s)$/, '');
	}
	return base.slice(0, 7);
}

// What a card is about, for both measures: prompt and chosen answer without filler words.
// Embedding this instead of the raw text keeps "Was ist …?" from matching every "Was ist …?".
export function topicText(card: Card) {
	return words(`${card.prompt} ${getChosenAnswer(card)?.text ?? ''}`).join(' ');
}

export type Vectors = ReadonlyMap<string, ArrayLike<number>>;

// Meaning from the on-device model, where there are vectors (see embedding.ts). Its cosine is
// mapped so that unrelated cards score 0 and near-paraphrases 1. Calibrated on German
// medical cards, where related topics land around 0.6 to 0.8 and chance pairs below 0.55.
const MEANING_FLOOR = 0.5;
const MEANING_SPAN = 0.4;
// Meaning alone counts half: enough to rank a card among its neighbours, and for a writing
// hint only when two cards say nearly the same thing in other words.
const MEANING_WEIGHT = 0.5;

// TF-IDF over prompt and chosen answer, compared by cosine. A word found in more than
// commonShare of all cards (and at least commonCount of them) is ignored, like a stopword.
// With vectors for both cards, meaning can raise a pair's score but never lower it: the model
// knows little of rare medical terms, so it misses pairs that share one, and it shouldn't
// overrule them. What it adds are pairs about the same thing in different words.
export function closeness(
	cards: Card[],
	{ perCard = 3, minScore = 0.1, commonShare = 0.05, commonCount = 10 } = {},
	vectors: Vectors = new Map()
): Closeness[] {
	const shown = new Map<string, string>();
	const counts = cards.map((card) => {
		const map = new Map<string, number>();
		for (const word of topicText(card).split(' ').filter(Boolean)) {
			const key = stem(word);
			if (!shown.has(key)) shown.set(key, word);
			map.set(key, (map.get(key) ?? 0) + 1);
		}
		return map;
	});

	const postings = new Map<string, number[]>();
	counts.forEach((map, i) => {
		for (const key of map.keys()) {
			if (!postings.has(key)) postings.set(key, []);
			postings.get(key)!.push(i);
		}
	});
	const common = Math.max(commonCount, cards.length * commonShare);
	for (const [key, found] of postings) if (found.length > common) postings.delete(key);

	// Smoothed so a word two cards share still counts when there are only two cards.
	const idf = (key: string) => Math.log(1 + cards.length / postings.get(key)!.length);
	const termVectors = counts.map((map) => {
		const vector = new Map<string, number>();
		for (const [key, n] of map)
			if (postings.has(key)) vector.set(key, (1 + Math.log(n)) * idf(key));
		const length = Math.hypot(...vector.values()) || 1;
		for (const [key, weight] of vector) vector.set(key, weight / length);
		return vector;
	});
	const meanings = meaningVectors(cards, vectors);

	const best = new Map<string, Closeness>();
	termVectors.forEach((vector, i) => {
		const shared = new Map<number, [string, number][]>();
		for (const [key, weight] of vector) {
			for (const j of postings.get(key)!) {
				if (j === i) continue;
				if (!shared.has(j)) shared.set(j, []);
				shared.get(j)!.push([key, weight * termVectors[j].get(key)!]);
			}
		}
		const candidates = new Set(shared.keys());
		if (meanings[i]) meanings.forEach((m, j) => m && j !== i && candidates.add(j));

		const ranked = [...candidates]
			.map((j) => {
				const parts = shared.get(j) ?? [];
				const terms = parts.reduce((sum, [, s]) => sum + s, 0);
				const a = meanings[i];
				const b = meanings[j];
				const score = a && b ? Math.max(terms, MEANING_WEIGHT * meaning(a, b)) : terms;
				return { j, parts, score };
			})
			.filter(({ score }) => score >= minScore)
			.sort((x, y) => y.score - x.score)
			.slice(0, perCard);

		for (const { j, parts, score } of ranked) {
			const [a, b] = [cards[i].id, cards[j].id].sort();
			const top = parts.sort((x, y) => y[1] - x[1]).slice(0, 3);
			best.set(`${a} ${b}`, { a, b, score, words: top.map(([key]) => shown.get(key)!) });
		}
	});

	return [...best.values()];
}

// The card closest to `target`, scored exactly as closeness() scores the pair when `target`
// is one of the cards, but without comparing every card with every other: only the target's
// pairs are worked out, from an index of the cards that is built once per cards array. Meant
// for the writing hint, which asks again after every pause in typing over the same cards.
export function closestTo(
	target: Card,
	cards: Card[],
	{ minScore = 0.1, commonShare = 0.05, commonCount = 10 } = {},
	vectors: Vectors = new Map()
): { card: Card; score: number } | undefined {
	const { postings } = cardIndex(cards);
	const own = termCounts(target);
	// As if the target were among the cards: one more card, and one more for each of its words.
	const total = cards.length + 1;
	const found = (key: string) => (postings.get(key)?.length ?? 0) + (own.has(key) ? 1 : 0);
	const common = Math.max(commonCount, total * commonShare);
	const kept = (key: string) => found(key) <= common;
	const idf = (key: string) => Math.log(1 + total / found(key));
	const termVector = (counts: Map<string, number>) => {
		const vector = new Map<string, number>();
		for (const [key, n] of counts) if (kept(key)) vector.set(key, (1 + Math.log(n)) * idf(key));
		const length = Math.hypot(...vector.values()) || 1;
		for (const [key, weight] of vector) vector.set(key, weight / length);
		return vector;
	};

	const mine = termVector(own);
	const terms = new Map<number, number>();
	for (const key of mine.keys()) for (const j of postings.get(key) ?? []) terms.set(j, 0);
	for (const j of terms.keys()) {
		const theirs = termVector(termCounts(cards[j]));
		let sum = 0;
		for (const [key, weight] of mine) sum += weight * (theirs.get(key) ?? 0);
		terms.set(j, sum);
	}

	const meanings = meaningVectors([target, ...cards], vectors);
	const a = meanings[0];
	let best: { card: Card; score: number } | undefined;
	const consider = (j: number, score: number) => {
		if (score >= minScore && (!best || score > best.score)) best = { card: cards[j], score };
	};
	if (a) {
		for (let j = 0; j < cards.length; j++) {
			const b = meanings[j + 1];
			const words = terms.get(j);
			if (b) consider(j, Math.max(words ?? 0, MEANING_WEIGHT * meaning(a, b)));
			else if (words !== undefined) consider(j, words);
		}
	} else {
		for (const [j, words] of terms) consider(j, words);
	}
	return best;
}

// A card's stemmed words with how often each occurs. Cards are never changed in place (an edit
// folds a new object), so the counts are kept for as long as the card object lives.
const countsCache = new WeakMap<Card, Map<string, number>>();

function termCounts(card: Card) {
	let counts = countsCache.get(card);
	if (!counts) {
		counts = new Map();
		for (const word of topicText(card).split(' ').filter(Boolean)) {
			const key = stem(word);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		countsCache.set(card, counts);
	}
	return counts;
}

// Which cards each stemmed word occurs in, by index into `cards`.
const indexCache = new WeakMap<Card[], { postings: Map<string, number[]> }>();

function cardIndex(cards: Card[]) {
	let index = indexCache.get(cards);
	if (!index) {
		const postings = new Map<string, number[]>();
		cards.forEach((card, i) => {
			for (const key of termCounts(card).keys()) {
				const list = postings.get(key);
				if (list) list.push(i);
				else postings.set(key, [i]);
			}
		});
		index = { postings };
		indexCache.set(cards, index);
	}
	return index;
}

// The cards' vectors less their mean, unit length, so what all cards share (the language,
// the subject as a whole) drops out and what tells them apart remains.
function meaningVectors(cards: Card[], vectors: Vectors) {
	const found = cards.map((card) => vectors.get(card.id));
	const present = found.filter((v): v is ArrayLike<number> => v !== undefined);
	if (present.length < 2) return cards.map(() => undefined);
	const mean = new Float64Array(present[0].length);
	for (const v of present) for (let k = 0; k < mean.length; k++) mean[k] += v[k] / present.length;
	return found.map((v) => {
		if (!v || v.length !== mean.length) return undefined;
		const centered = new Float64Array(mean.length);
		for (let k = 0; k < mean.length; k++) centered[k] = v[k] - mean[k];
		const length = Math.hypot(...centered) || 1;
		for (let k = 0; k < mean.length; k++) centered[k] /= length;
		return centered;
	});
}

function meaning(a: Float64Array, b: Float64Array) {
	let dot = 0;
	for (let k = 0; k < a.length; k++) dot += a[k] * b[k];
	return Math.min(1, Math.max(0, (dot - MEANING_FLOOR) / MEANING_SPAN));
}
