import { beforeEach, expect, it } from 'vitest';
import { createCard, importData, reviewCard } from './actions';
import { exportData } from './db/queries';
import { db } from './db/schema';

const clear = () =>
	Promise.all([db.events.clear(), db.cards.clear(), db.meta.clear(), db.images.clear()]);

beforeEach(clear);

it('exports and imports cards and images, adding only what is missing', async () => {
	await db.images.add({
		id: 'img1',
		blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
		createdAt: 1,
		synced: 1
	});
	const id = await createCard({ prompt: 'Q? ![](image:img1)', answer: 'A' });
	await reviewCard(id, 'A', true);
	const card = await db.cards.get(id);
	const file = new Blob([JSON.stringify(await exportData())]);
	expect(JSON.stringify(await exportData())).not.toContain('synced');

	await clear();
	const other = await createCard({ prompt: 'Only here' });
	expect(await importData(file)).toBe(2);
	expect(await db.cards.get(id)).toEqual(card);
	expect(await db.cards.get(other)).toBeDefined();
	const image = await db.images.get('img1');
	expect(image?.synced).toBe(0);
	expect([...new Uint8Array(await image!.blob.arrayBuffer())]).toEqual([1, 2, 3]);

	expect(await importData(file)).toBe(0);
	expect(await db.events.count()).toBe(3);
});

it('refuses a file that is not a Skola export', async () => {
	await expect(importData(new Blob(['{"hello":1}']))).rejects.toThrow('not a Skola export');
	await expect(importData(new Blob(['not json']))).rejects.toThrow('not a Skola export');
});
