import { beforeEach, describe, expect, it } from 'vitest';
import type { CardEvent } from '../core/types';
import { db } from './schema';
import { rebuildCard, writeEvent } from './write';

beforeEach(() => Promise.all([db.events.clear(), db.cards.clear()]));

const cardId = 'c1';
const events: CardEvent[] = [
	{
		id: 'a1',
		cardId,
		at: 100,
		type: 'card_created',
		prompt: 'Q?',
		answer: 'A',
		tags: [],
		parentId: null
	},
	// Same `at` as each other, as two devices can produce.
	{ id: 'b2', cardId, at: 200, type: 'card_reviewed', answer: 'from B', recalled: true },
	{ id: 'a2', cardId, at: 200, type: 'card_reviewed', answer: 'from A', recalled: false },
	{ id: 'a3', cardId, at: 300, type: 'answer_chosen', answerId: 'b2' },
	{ id: 'b3', cardId, at: 400, type: 'card_edited', prompt: 'Q2?', tags: ['t'] },
	{ id: 'b4', cardId, at: 90_000_000, type: 'card_reviewed', answer: 'later', recalled: true }
];

// In order, reversed, and mixed up.
const shuffles = (list: CardEvent[]) => [
	list,
	[...list].reverse(),
	[list[3], list[1], list[5], list[0], list[4], list[2]]
];

async function rebuiltFrom(order: CardEvent[]) {
	await db.events.clear();
	await db.cards.clear();
	await db.events.bulkAdd(order.map((event) => ({ ...event, synced: 1 as const })));
	await rebuildCard(cardId);
	return db.cards.get(cardId);
}

describe('rebuildCard', () => {
	it('gives the same card whatever order the events arrived in', async () => {
		const expected = await rebuiltFrom(events);
		expect(expected?.prompt).toBe('Q2?');
		expect(expected?.answers.map((a) => a.id)).toEqual(['a1', 'a2', 'b2', 'b4']);
		for (const order of shuffles(events)) expect(await rebuiltFrom(order)).toEqual(expected);
	});

	it('puts creation first even when a review has an earlier clock', async () => {
		const skewed = [{ ...events[1], at: 50 }, events[0]];
		const card = await rebuiltFrom(skewed);
		expect(card?.answers.map((a) => a.id)).toEqual(['a1', 'b2']);
	});

	it('skips a card whose card_created has not arrived and keeps its events', async () => {
		expect(await rebuiltFrom(events.slice(1))).toBeUndefined();
		expect(await db.events.count()).toBe(events.length - 1);
		await db.events.add({ ...events[0], synced: 1 });
		expect(await rebuildCard(cardId)).toBe(true);
		expect((await db.cards.get(cardId))?.prompt).toBe('Q2?');
	});
});

describe('writeEvent', () => {
	it('folds a local write in order with events already pulled', async () => {
		await rebuiltFrom([events[0], events[5]]);
		await writeEvent(events[1]);
		expect(await db.cards.get(cardId)).toEqual(
			await rebuiltFrom([events[0], events[1], events[5]])
		);
	});

	it('still refuses an event for an unknown card', async () => {
		await expect(writeEvent(events[1])).rejects.toThrow('not found');
	});
});
