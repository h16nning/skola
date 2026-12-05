import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardEvent } from './core/types';
import { createCard, reviewCard, saveSettings, saveSyncServer } from './actions';
import { configureScheduler, DEFAULT_SCHEDULER_SETTINGS } from './core/scheduler';
import { SETTINGS_ID } from './core/types';
import { getMeta, setMeta } from './db/meta';
import { db } from './db/schema';
import { pullEvents, pushEvents, sync, type SyncServer } from './sync';

const server: SyncServer = { url: 'http://skola.test', token: 't' };

// An in-memory copy of the server API. `pageSize` makes paging easy to test,
// and `loseNextResponse` stores a push but fails before answering, as a dropped connection would.
function fakeServer(pageSize = 500) {
	const log: CardEvent[] = [];
	const images = new Map<string, Blob>();
	const state = { log, images, posts: [] as CardEvent[][], loseNextResponse: false };

	function handle(input: URL, init: RequestInit = {}) {
		const url = new URL(input);
		if (new Headers(init.headers).get('authorization') !== 'Bearer t')
			return new Response(null, { status: 401 });
		const imageId = url.pathname.match(/^\/api\/images\/(.+)$/)?.[1];
		if (imageId && init.method === 'PUT') {
			images.set(
				imageId,
				new Blob([init.body as Blob], { type: new Headers(init.headers).get('content-type')! })
			);
			return new Response(null, { status: 204 });
		}
		if (imageId) {
			const image = images.get(imageId);
			return image
				? new Response(image, { headers: { 'content-type': image.type } })
				: new Response(null, { status: 404 });
		}
		if (init.method === 'POST') {
			const { events } = JSON.parse(init.body as string) as { events: CardEvent[] };
			state.posts.push(events);
			for (const event of events) if (!log.some((e) => e.id === event.id)) log.push(event);
			if (state.loseNextResponse) {
				state.loseNextResponse = false;
				throw new TypeError('Failed to fetch');
			}
			return Response.json({ accepted: events.map((e) => e.id) });
		}
		const after = Number(url.searchParams.get('after'));
		const limit = Math.min(Number(url.searchParams.get('limit')), pageSize);
		const page = log.slice(after, after + limit);
		return Response.json({
			events: page,
			cursor: after + page.length,
			more: after + limit < log.length
		});
	}
	vi.stubGlobal('fetch', (input: URL, init?: RequestInit) =>
		Promise.resolve().then(() => handle(input, init))
	);
	return state;
}

const clearLocal = () =>
	Promise.all([db.events.clear(), db.cards.clear(), db.meta.clear(), db.images.clear()]);

beforeEach(clearLocal);
afterEach(() => vi.unstubAllGlobals());

describe('push', () => {
	it('sends unsynced events without the synced flag and marks them synced', async () => {
		const remote = fakeServer();
		const id = await createCard({ prompt: 'Q?', answer: 'A' });
		await reviewCard(id, 'A', true);
		await pushEvents(server);

		expect(remote.log.map((e) => e.type)).toEqual(['card_created', 'card_reviewed']);
		expect(remote.log.every((e) => !('synced' in e))).toBe(true);
		expect(await db.events.where('synced').equals(0).count()).toBe(0);
		await pushEvents(server);
		expect(remote.posts.length).toBe(1);
	});

	it('retries after a lost response without creating duplicates', async () => {
		const remote = fakeServer();
		await createCard({ prompt: 'Q?' });
		remote.loseNextResponse = true;
		await expect(pushEvents(server)).rejects.toThrow();
		expect(await db.events.where('synced').equals(0).count()).toBe(1);

		await pushEvents(server);
		expect(remote.posts.length).toBe(2);
		expect(remote.log.length).toBe(1);

		await pullEvents(server);
		expect(await db.events.count()).toBe(1);
	});
});

describe('pull', () => {
	it('brings in another device’s card page by page and advances the cursor', async () => {
		const remote = fakeServer(2);
		const id = await createCard({ prompt: 'Q?', answer: 'A' });
		for (const recalled of [true, false, true, true]) await reviewCard(id, 'A', recalled);
		await pushEvents(server);
		const card = await db.cards.get(id);

		await clearLocal();
		const added = await pullEvents(server);
		expect(added.length).toBe(5);
		expect(await getMeta('syncCursor')).toBe(5);
		expect(await db.cards.get(id)).toEqual(card);
		expect(await db.events.where('synced').equals(0).count()).toBe(0);

		remote.log.push({
			id: 'remote',
			cardId: id,
			at: Date.now(),
			type: 'card_reviewed',
			answer: 'B',
			recalled: true
		});
		expect((await pullEvents(server)).map((e) => e.id)).toEqual(['remote']);
		expect(await getMeta('syncCursor')).toBe(6);
		expect((await db.cards.get(id))?.answers.at(-1)?.text).toBe('B');
	});

	it('keeps events for a card whose creation has not arrived and builds it once it does', async () => {
		const remote = fakeServer();
		const created: CardEvent = {
			id: 'c',
			cardId: 'x',
			at: 1,
			type: 'card_created',
			prompt: 'Q?',
			answer: null,
			tags: [],
			parentId: null
		};
		remote.log.push({
			id: 'r',
			cardId: 'x',
			at: 2,
			type: 'card_reviewed',
			answer: 'A',
			recalled: true
		});
		await pullEvents(server);
		expect(await db.cards.get('x')).toBeUndefined();
		expect(await db.events.count()).toBe(1);

		remote.log.push(created);
		await pullEvents(server);
		expect((await db.cards.get('x'))?.answers.length).toBe(1);
	});
});

describe('images', () => {
	const blob = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });

	it('uploads new images and downloads the ones new events refer to', async () => {
		const remote = fakeServer();
		await setMeta('syncServer', server);
		await db.images.add({ id: 'img1', blob: blob(), createdAt: 1, synced: 0 });
		await createCard({ prompt: 'See ![](image:img1)' });
		await sync();
		expect(remote.images.get('img1')?.type).toBe('image/jpeg');
		expect((await db.images.get('img1'))?.synced).toBe(1);

		await clearLocal();
		await setMeta('syncServer', server);
		await sync();
		const image = await db.images.get('img1');
		expect(image?.synced).toBe(1);
		expect([...new Uint8Array(await image!.blob.arrayBuffer())]).toEqual([1, 2, 3]);
	});

	it('tries a failed download again on the next sync', async () => {
		const remote = fakeServer();
		await setMeta('syncServer', server);
		remote.log.push({
			id: 'c',
			cardId: 'x',
			at: 1,
			type: 'card_created',
			prompt: '![](image:late)',
			answer: null,
			tags: [],
			parentId: null
		});
		await sync();
		expect(await db.images.get('late')).toBeUndefined();
		expect(await getMeta('missingImages')).toEqual(['late']);
		expect(await getMeta('lastSyncError')).toBeNull();

		remote.images.set('late', blob());
		await sync();
		expect(await db.images.get('late')).toBeDefined();
		expect(await getMeta('missingImages')).toEqual([]);
	});
});

describe('sync', () => {
	it('does nothing until a server is set', async () => {
		const remote = fakeServer();
		await createCard({ prompt: 'Q?' });
		await sync();
		expect(remote.posts.length).toBe(0);
	});

	it('records success and errors in meta', async () => {
		fakeServer();
		await setMeta('syncServer', server);
		await createCard({ prompt: 'Q?' });
		await sync();
		expect(await getMeta('lastSyncedAt')).toBeTypeOf('number');
		expect(await getMeta('lastSyncError')).toBeNull();

		await setMeta('syncServer', { ...server, token: 'wrong' });
		await createCard({ prompt: 'Q2?' });
		await sync();
		expect(await getMeta('lastSyncError')).toMatch('token');
		expect(await db.events.where('synced').equals(0).count()).toBe(1);
	});
});

describe('saveSyncServer', () => {
	it('sends everything again and reads from the start when the server changes', async () => {
		const remote = fakeServer();
		await saveSyncServer(server);
		await createCard({ prompt: 'Q?' });
		await sync();
		expect(await getMeta('syncCursor')).toBe(1);

		await saveSyncServer({ ...server, token: ' t ' });
		expect(await getMeta('syncCursor')).toBe(1);

		remote.log.length = 0;
		await saveSyncServer({ url: 'http://other.test/', token: 't' });
		expect(await getMeta('syncServer')).toEqual({ url: 'http://other.test', token: 't' });
		expect(remote.log.length).toBe(1);
		expect(await getMeta('syncCursor')).toBe(1);
	});
});

describe('settings', () => {
	afterEach(() => configureScheduler(DEFAULT_SCHEDULER_SETTINGS, { persist: false }));

	it('reach another device and schedule its cards anew', async () => {
		const remote = fakeServer();
		const id = await createCard({ prompt: 'Q?', answer: 'A' });
		await reviewCard(id, 'A', true);
		await pushEvents(server);
		const before = (await db.cards.get(id))!.dueAt;

		remote.log.push({
			id: 'remote-settings',
			cardId: SETTINGS_ID,
			at: Date.now(),
			type: 'settings_changed',
			settings: { retention: 0.97 }
		});
		await pullEvents(server);
		expect((await db.cards.get(id))!.dueAt).toBeLessThan(before);
	});

	it('are pushed like any other change', async () => {
		const remote = fakeServer();
		await saveSettings({ maximumInterval: 30 });
		await saveSettings({ maximumInterval: 30 });
		await pushEvents(server);
		expect(remote.log).toEqual([
			expect.objectContaining({ type: 'settings_changed', settings: { maximumInterval: 30 } })
		]);
	});
});
