import { beforeEach, describe, expect, it } from 'vitest';
import { getChosenAnswer } from './core/project';
import { db } from './db/schema';
import {
	allTags,
	cardHistory,
	childrenOf,
	getCard,
	getImages,
	pinnedTags,
	searchCards,
	todaysQueue,
	unusedImages
} from './db/queries';
import {
	addImage,
	addTagsToCards,
	deleteTag,
	renameTag,
	removeTagsFromCards,
	chooseAnswer,
	createCard,
	removeUnusedImages,
	editCard,
	extendCard,
	retireCard,
	retireCards,
	unretireCard,
	unretireCards,
	reviewCard,
	savePinnedTags,
	splitCard
} from './actions';

beforeEach(() =>
	Promise.all([db.events.clear(), db.cards.clear(), db.meta.clear(), db.images.clear()])
);

describe('actions', () => {
	it('creates a card that is due today', async () => {
		const id = await createCard({ prompt: 'Q?', answer: 'A', tags: ['x'] });
		const queue = await todaysQueue();
		expect(queue.map((c) => c.id)).toEqual([id]);
	});

	it('limits the queue to cards with a pinned tag', async () => {
		const neuro = await createCard({ prompt: 'Q?', tags: ['neuro'] });
		const cardio = await createCard({ prompt: 'R?', tags: ['cardio'] });
		await createCard({ prompt: 'S?', tags: ['renal'] });
		await savePinnedTags(['neuro', 'cardio', 'neuro']);
		expect(await pinnedTags()).toEqual(['neuro', 'cardio']);
		const queue = await todaysQueue(await pinnedTags());
		expect(queue.map((c) => c.id).sort()).toEqual([neuro, cardio].sort());
		await savePinnedTags([]);
		expect(await todaysQueue(await pinnedTags())).toHaveLength(3);
	});

	it('stores an empty answer as no answer', async () => {
		const id = await createCard({ prompt: 'Q?', answer: '  ' });
		expect((await getCard(id))?.answerId).toBeNull();
	});

	it('reviewCard returns the id of the answer it wrote', async () => {
		const id = await createCard({ prompt: 'Q?', answer: 'A' });
		const answerId = await reviewCard(id, 'better', true);
		await chooseAnswer(id, answerId);
		const card = (await getCard(id))!;
		expect(getChosenAnswer(card)?.text).toBe('better');
		expect(await todaysQueue()).toEqual([]);
		const history = await cardHistory(id);
		expect(history.map((e) => e.type)).toEqual(['card_created', 'card_reviewed', 'answer_chosen']);
	});

	it('edits and retires', async () => {
		const id = await createCard({ prompt: 'Q?' });
		await editCard(id, { prompt: 'Q2?', tags: ['t'] });
		await retireCard(id);
		const card = (await getCard(id))!;
		expect(card.prompt).toBe('Q2?');
		expect(card.tags).toEqual(['t']);
		expect(card.retired).toBe(1);
		expect(await todaysQueue()).toEqual([]);
	});

	it('unretires back into the queue', async () => {
		const id = await createCard({ prompt: 'Q?' });
		await retireCard(id);
		await unretireCard(id);
		expect((await getCard(id))?.retired).toBe(0);
		expect((await todaysQueue()).map((c) => c.id)).toEqual([id]);
	});

	it('extends with the parent tags', async () => {
		const id = await createCard({ prompt: 'Q?', tags: ['t'] });
		const childId = await extendCard(id, { prompt: 'Why?', answer: 'Because' });
		const children = await childrenOf(id);
		expect(children.map((c) => c.id)).toEqual([childId]);
		expect(children[0].tags).toEqual(['t']);
	});

	it('splits into children and retires the original', async () => {
		const id = await createCard({ prompt: 'A and B?', answer: 'a, b' });
		await splitCard(
			id,
			[
				{ prompt: 'A?', answer: 'a' },
				{ prompt: 'B?', answer: 'b' }
			],
			['t']
		);
		expect((await childrenOf(id)).length).toBe(2);
		expect((await getCard(id))?.retired).toBe(1);
	});
});

describe('renaming and deleting tags', () => {
	it('renames a tag and the tags under it on every card, with its pins', async () => {
		const a = await createCard({ prompt: 'A', tags: ['bio', 'other'] });
		const b = await createCard({ prompt: 'B', tags: ['bio/zelle', 'biochemie'] });
		await savePinnedTags(['bio/zelle']);
		expect(await renameTag('bio', 'biologie')).toBe('biologie');
		expect((await getCard(a))?.tags).toEqual(['biologie', 'other']);
		expect((await getCard(b))?.tags).toEqual(['biologie/zelle', 'biochemie']);
		expect(await pinnedTags()).toEqual(['biologie/zelle']);
	});

	it('merges into a tag that is already there', async () => {
		const a = await createCard({ prompt: 'A', tags: ['a', 'b'] });
		await renameTag('a', 'b');
		expect((await getCard(a))?.tags).toEqual(['b']);
	});

	it('refuses a name that is empty or reads as several tags', async () => {
		expect(await renameTag('a', ' / ')).toBeNull();
		expect(await renameTag('a', 'b c')).toBeNull();
	});

	it('deletes a tag and the tags under it, keeping the cards', async () => {
		const a = await createCard({ prompt: 'A', tags: ['bio', 'bio/zelle', 'biochemie'] });
		await deleteTag('bio');
		expect((await getCard(a))?.tags).toEqual(['biochemie']);
	});
});

describe('searchCards', () => {
	it('matches prompt and chosen answer, filters by tag and retired', async () => {
		const a = await createCard({ prompt: 'Capital of France?', answer: 'Paris', tags: ['geo'] });
		const b = await createCard({ prompt: 'Boiling point?', answer: '100 °C', tags: ['physics'] });
		await retireCard(b);
		expect((await searchCards('paris')).map((c) => c.id)).toEqual([a]);
		expect(await searchCards('boiling')).toEqual([]);
		expect((await searchCards('boiling', { includeRetired: true })).map((c) => c.id)).toEqual([b]);
		expect((await searchCards('', { tags: ['geo'] })).map((c) => c.id)).toEqual([a]);
		expect(await allTags()).toEqual(['geo', 'physics']);
	});
});

describe('svelte state', () => {
	it('accepts tags from a $state proxy', async () => {
		const tags = new Proxy(['t'], {});
		const id = await createCard({ prompt: 'Q?', tags });
		await editCard(id, { tags });
		await splitCard(
			id,
			[
				{ prompt: 'A?', answer: '' },
				{ prompt: 'B?', answer: '' }
			],
			tags
		);
		expect((await childrenOf(id)).length).toBe(2);
	});
});

describe('images', () => {
	function png(width: number, height: number) {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		return new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
	}

	it('stores small images as they are', async () => {
		const blob = await png(10, 10);
		const id = await addImage(blob);
		const [image] = await getImages([id, 'missing']);
		expect(image.id).toBe(id);
		expect(image.blob.size).toBe(blob.size);
	});

	it('shrinks large images to at most 1600 px', async () => {
		const id = await addImage(await png(3200, 1000));
		const [image] = await getImages([id]);
		const bitmap = await createImageBitmap(image.blob);
		expect([bitmap.width, bitmap.height]).toEqual([1600, 500]);
	});

	it('removes only images no card refers to', async () => {
		const blob = await png(10, 10);
		const [inPrompt, inOldAnswer, unused] = await Promise.all([
			addImage(blob),
			addImage(blob),
			addImage(blob)
		]);
		const id = await createCard({ prompt: `Q ![](image:${inPrompt})` });
		await reviewCard(id, `old ![](image:${inOldAnswer})`, true);
		expect((await unusedImages()).map((image) => image.id)).toEqual([unused]);
		expect(await removeUnusedImages()).toBe(0);
		expect(await removeUnusedImages(0)).toBe(1);
		expect((await getImages([inPrompt, inOldAnswer, unused])).length).toBe(2);
	});

	it('retires and unretires several cards at once', async () => {
		const a = await createCard({ prompt: 'A?' });
		const b = await createCard({ prompt: 'B?' });
		const c = await createCard({ prompt: 'C?' });
		await retireCards([a, b]);
		expect((await searchCards('')).map((card) => card.id)).toEqual([c]);
		await unretireCards([a, b]);
		expect((await searchCards('')).map((card) => card.id).sort()).toEqual([a, b, c].sort());
	});

	it('adds tags to several cards, keeping the tags they have', async () => {
		const a = await createCard({ prompt: 'A?', tags: ['x'] });
		const b = await createCard({ prompt: 'B?', tags: ['y', 'z'] });
		const before = await db.events.count();
		await addTagsToCards([a, b], ['z', '/new//tag/']);
		expect((await getCard(a))?.tags).toEqual(['x', 'z', 'new/tag']);
		expect((await getCard(b))?.tags).toEqual(['y', 'z', 'new/tag']);
		await addTagsToCards([a], ['x']);
		expect(await db.events.count()).toBe(before + 2);
	});

	it('removes tags from several cards, leaving nested and other tags', async () => {
		const a = await createCard({ prompt: 'A?', tags: ['x', 'x/y', 'z'] });
		const b = await createCard({ prompt: 'B?', tags: ['z'] });
		const c = await createCard({ prompt: 'C?', tags: ['w'] });
		const before = await db.events.count();
		await removeTagsFromCards([a, b, c], ['x', 'z']);
		expect((await getCard(a))?.tags).toEqual(['x/y']);
		expect((await getCard(b))?.tags).toEqual([]);
		expect((await getCard(c))?.tags).toEqual(['w']);
		expect(await db.events.count()).toBe(before + 2);
	});
});
