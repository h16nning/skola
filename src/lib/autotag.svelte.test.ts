import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addTagsToCards, createCard, dismissTagSuggestion } from './actions';
import { suggestTagsInBackground } from './autotag';
import { setMeta } from './db/meta';
import { db } from './db/schema';
import { openTagSuggestions } from './db/queries';
import * as model from './model';

vi.mock('./model', () => ({ suggestTags: vi.fn() }));
const ask = vi.mocked(model.suggestTags);

beforeEach(async () => {
	await Promise.all([db.events.clear(), db.cards.clear(), db.meta.clear(), db.images.clear()]);
	ask.mockReset();
});

// A model that files every card whose prompt mentions "Zelle" under bio/zelle.
function answerByKeyword() {
	ask.mockImplementation((_tags, cards) =>
		Promise.resolve(
			cards.map((card) => ({
				id: card.id,
				tags: card.prompt.includes('Zelle') ? ['bio/zelle'] : []
			}))
		)
	);
}

async function library() {
	await createCard({ prompt: 'Zelle: Kern?', tags: ['bio/zelle'] });
	const a = await createCard({ prompt: 'Zelle: Mitochondrium?' });
	const b = await createCard({ prompt: 'Zelle: Ribosom?' });
	const c = await createCard({ prompt: 'Hauptstadt von Frankreich?' });
	return { a, b, c };
}

describe('suggestTagsInBackground', () => {
	it('does nothing while no tag is in use', async () => {
		await createCard({ prompt: 'Zelle?' });
		expect(await suggestTagsInBackground()).toBe(0);
		expect(ask).not.toHaveBeenCalled();
	});

	it('suggests tags in use, without tagging any card, and asks about each card once', async () => {
		const { a, b, c } = await library();
		answerByKeyword();
		expect(await suggestTagsInBackground()).toBe(4);

		const groups = await openTagSuggestions();
		expect(groups).toHaveLength(1);
		expect(groups[0].tag).toBe('bio/zelle');
		expect(groups[0].cards.map((card) => card.id).sort()).toEqual([a, b].sort());
		expect((await db.cards.get(a))!.tags).toEqual([]);
		expect((await db.cards.get(c))!.tags).toEqual([]);

		// The tagged card is asked about too; none is asked again afterwards.
		expect(await suggestTagsInBackground()).toBe(0);
		expect(ask).toHaveBeenCalledTimes(1);
	});

	it('looks again later when there is no model, and records nothing', async () => {
		await library();
		ask.mockResolvedValue(null);
		expect(await suggestTagsInBackground()).toBe(0);
		expect(await db.events.where('cardId').equals('suggestions').count()).toBe(0);

		answerByKeyword();
		expect(await suggestTagsInBackground()).toBe(4);
	});

	it('closes a suggestion when it is added, and keeps a dismissed one closed', async () => {
		const { a, b } = await library();
		answerByKeyword();
		await suggestTagsInBackground();

		await addTagsToCards([a], ['bio/zelle']);
		await dismissTagSuggestion('bio/zelle', [b]);
		expect(await openTagSuggestions()).toEqual([]);
	});

	it('stops for the day once its batches are used', async () => {
		await library();
		answerByKeyword();
		await setMeta('tagBudget', { day: new Date().toLocaleDateString('sv'), used: 10 });
		expect(await suggestTagsInBackground()).toBe(0);
		expect(ask).not.toHaveBeenCalled();
	});
});
