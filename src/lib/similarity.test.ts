import { describe, expect, it } from 'vitest';
import type { Card } from './core/types';
import { closeness, closestTo, stem, topicText, words } from './similarity';

const card = (id: string, prompt: string): Card => ({
	id,
	prompt,
	tags: [],
	parentId: null,
	answers: [],
	answerId: null,
	intervalDays: 0,
	stability: 0,
	difficulty: 0,
	reps: 0,
	lapses: 0,
	state: 0,
	dueAt: 0,
	lastReviewedAt: null,
	missDays: 0,
	lastMissedAt: null,
	retired: 0,
	key: false,
	createdAt: 0
});

describe('words', () => {
	it('drops markdown, short words and stopwords in German and English', () => {
		expect(words('**Die** Niere and the `kidney` ist rot')).toEqual(['niere', 'kidney', 'rot']);
	});

	it('splits hyphenated compounds', () => {
		expect(words('Glomerulum-Filter')).toEqual(['glomerulum', 'filter']);
	});
});

describe('stem', () => {
	it('lets inflected forms meet', () => {
		expect(stem('kammern')).toBe(stem('kammer'));
		expect(stem('glomeruläre')).toBe(stem('glomerulum'));
	});
});

describe('closeness', () => {
	it('links cards that share distinctive words and names those words', () => {
		const links = closeness([
			card('a', 'Niere Glomerulum Filtration'),
			card('b', 'Glomerulum Filtration Rate'),
			card('c', 'Herz Vorhof Kammer')
		]);

		expect(links).toHaveLength(1);
		expect(links[0]).toMatchObject({ a: 'a', b: 'b' });
		expect(links[0].words.sort()).toEqual(['filtration', 'glomerulum']);
	});

	it('ignores words that most cards share', () => {
		const cards = Array.from({ length: 20 }, (_, i) => card(`${i}`, `Symptomatik Thema${i}`));
		cards.push(card('x', 'Symptomatik Thema1'));
		const links = closeness(cards);
		expect(links).toHaveLength(1);
		expect(links[0].words).toEqual(['thema1']);
	});

	it('keeps only the closest few per card', () => {
		const cards = ['a', 'b', 'c', 'd', 'e'].map((id) => card(id, `shared ${id}word`));
		const links = closeness(cards, { perCard: 1, minScore: 0 });
		expect(links.length).toBeLessThanOrEqual(5);
	});

	describe('with vectors', () => {
		// Four cards: two pairs on two topics. Centering removes what all four share.
		const cards = [
			card('lasmiditan', 'Wirkung Lasmiditan'),
			card('triptan', 'Wie wirken Triptane?'),
			card('apraxie', 'Definition Apraxie'),
			card('sepsis', 'Definition Sepsis')
		];
		const vectors = new Map([
			['lasmiditan', [1, 1, 0, 0]],
			['triptan', [1, 0.9, 0, 0]],
			['apraxie', [0, 0, 1, 0]],
			['sepsis', [0, 0, 0, 1]]
		]);

		it('links cards that mean the same without sharing a word', () => {
			const links = closeness(cards, {}, vectors);
			const pair = links.find((link) => link.a === 'lasmiditan' && link.b === 'triptan');
			expect(pair?.score).toBeGreaterThan(0.4);
			expect(pair?.score).toBeLessThanOrEqual(0.5);
			expect(pair?.words).toEqual([]);
		});

		it('never lowers what shared words found', () => {
			const pair = (links: ReturnType<typeof closeness>) =>
				links.find((link) => link.a === 'apraxie' && link.b === 'sepsis')?.score;
			expect(pair(closeness(cards, { minScore: 0 }, vectors))).toBe(
				pair(closeness(cards, { minScore: 0 }))
			);
		});

		it('falls back to words for a card without a vector', () => {
			const partial = new Map([...vectors].filter(([id]) => id !== 'sepsis'));
			const withWords = closeness(cards, { minScore: 0 });
			const mixed = closeness(cards, { minScore: 0 }, partial);
			const score = (links: typeof mixed) =>
				links.find((link) => link.a === 'apraxie' && link.b === 'sepsis')?.score;
			expect(score(mixed)).toBe(score(withWords));
		});
	});
});

describe('topicText', () => {
	it('keeps what the card is about and drops the question form', () => {
		expect(topicText(card('a', 'Was ist **Morbus Parkinson**?'))).toBe('morbus parkinson');
	});
});

describe('closestTo', () => {
	// A seeded random collection with a vocabulary used unevenly, so some words are common
	// enough to be dropped and most are shared by only a few cards.
	function collection(size: number, seed: number) {
		const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
		const vocabulary = Array.from({ length: 300 }, (_, i) => `wort${i.toString(36)}abc`);
		const text = () =>
			Array.from(
				{ length: 2 + Math.floor(random() * 8) },
				() => vocabulary[Math.floor(vocabulary.length * random() ** 2)]
			).join(' ');
		const cards = Array.from({ length: size }, (_, i) => card(`c${i}`, text()));
		const vector = () => Array.from({ length: 16 }, () => random() - 0.5);
		const vectors = new Map(cards.filter(() => random() < 0.8).map((c) => [c.id, vector()]));
		return { cards, target: card('target', text()), vectors, vector };
	}

	// What closeness() makes of the target's pairs, which closestTo must match.
	function viaCloseness(target: Card, cards: Card[], minScore: number, vectors = new Map()) {
		const best = closeness([target, ...cards], { minScore }, vectors)
			.filter((link) => link.a === target.id || link.b === target.id)
			.sort((x, y) => y.score - x.score)[0];
		return best && { id: best.a === target.id ? best.b : best.a, score: round(best.score) };
	}
	const round = (score: number) => Math.round(score * 1e9) / 1e9;
	const summary = (found: ReturnType<typeof closestTo>) =>
		found && { id: found.card.id, score: round(found.score) };
	let compared = 0;

	it('finds the card closeness() would, with the same score', () => {
		for (let seed = 1; seed <= 40; seed++) {
			const { cards, target } = collection(60, seed);
			const expected = viaCloseness(target, cards, 0.1);
			const found = closestTo(target, cards, { minScore: 0.1 });
			expect(summary(found)?.score).toBe(expected?.score);
			if (expected) compared++;
		}
	});

	it('matches closeness() with vectors too', () => {
		for (let seed = 1; seed <= 40; seed++) {
			const { cards, target, vectors, vector } = collection(60, seed);
			vectors.set(target.id, vector());
			const expected = viaCloseness(target, cards, 0.1, vectors);
			const found = closestTo(target, cards, { minScore: 0.1 }, vectors);
			expect(summary(found)?.score).toBe(expected?.score);
			if (expected) compared++;
		}
		// Most seeds find a close card, so the comparison isn't only of empty results.
		expect(compared).toBeGreaterThan(40);
	});

	it('finds nothing below minScore', () => {
		const cards = [card('a', 'Nierenkörperchen filtrieren Blut')];
		expect(closestTo(card('t', 'Hauptstadt Frankreich Paris'), cards)).toBeUndefined();
	});
});
