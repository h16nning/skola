import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { foldEvents } from '../core/project';
import type { Card, CardEvent } from '../core/types';

export type StoredEvent = CardEvent & { synced: 0 | 1 };

export function withoutSynced(stored: StoredEvent) {
	const event: Partial<StoredEvent> = { ...stored };
	delete event.synced;
	return event as CardEvent;
}

type Meta = { key: string; value: unknown };

export type StoredImage = { id: string; blob: Blob; createdAt: number; synced: 0 | 1 };

export const db = new Dexie('skola') as Dexie & {
	events: EntityTable<StoredEvent, 'id'>;
	cards: EntityTable<Card, 'id'>;
	meta: EntityTable<Meta, 'key'>;
	images: EntityTable<StoredImage, 'id'>;
};

db.version(1).stores({
	events: 'id, cardId, synced',
	cards: 'id, [retired+dueAt], *tags, parentId, lastReviewedAt',
	meta: 'key'
});

db.version(2).stores({
	images: 'id'
});

db.version(3)
	.stores({ images: 'id, synced' })
	.upgrade((tx) =>
		tx
			.table('images')
			.toCollection()
			.modify((image: StoredImage) => {
				image.synced = 0;
			})
	);

// Cards cached under an older scheduler are folded again from their events.
async function refoldCards(tx: Transaction) {
	const events = (await tx.table('events').toArray()) as StoredEvent[];
	const byCard = new Map<string, StoredEvent[]>();
	for (const event of events)
		byCard.set(event.cardId, [...(byCard.get(event.cardId) ?? []), event]);
	const cards = [...byCard.values()].map((list) => foldEvents(list)).filter((card) => !!card);
	await tx.table('cards').bulkPut(cards);
}

// v4: difficulty was added. v5: scheduling moved to FSRS. v6: miss days were added.
// v7: key cards were added.
db.version(4).stores({}).upgrade(refoldCards);
db.version(5).stores({}).upgrade(refoldCards);
db.version(6).stores({}).upgrade(refoldCards);
db.version(7).stores({}).upgrade(refoldCards);
