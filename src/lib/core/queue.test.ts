import { describe, expect, it } from 'vitest';
import { interleave, related } from './queue';
import type { Card } from './types';

const hour = 60 * 60_000;
let n = 0;
const card = (tags: string[], createdAt: number, parentId: string | null = null) =>
	({ id: `c${n++}`, tags, createdAt, parentId }) as Card;

const seeded = (seed: number) => () => {
	seed = (seed * 16807) % 2147483647;
	return seed / 2147483647;
};

describe('related', () => {
	it('joins cards written in one sitting or split from one another', () => {
		const a = card([], 0);
		expect(related(a, card([], 10 * 60_000))).toBe(true);
		expect(related(a, card([], 2 * hour))).toBe(false);
		expect(related(card([], 5 * hour, a.id), card([], 9 * hour, a.id))).toBe(true);
	});
});

describe('interleave', () => {
	const bio = Array.from({ length: 6 }, (_, i) => card(['bio/cell'], i * 60_000));
	const chem = Array.from({ length: 6 }, (_, i) => card(['chem'], 10 * hour + i * 60_000));

	it('keeps every card', () => {
		const order = interleave([...bio, ...chem], seeded(1));
		expect(new Set(order)).toEqual(new Set([...bio, ...chem]));
	});

	it('never puts two cards from one sitting or topic side by side when it can help it', () => {
		for (let seed = 1; seed < 20; seed++) {
			const order = interleave([...bio, ...chem], seeded(seed));
			for (let i = 1; i < order.length; i++) expect(related(order[i - 1], order[i])).toBe(false);
		}
	});
});
