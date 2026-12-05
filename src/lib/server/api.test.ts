import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CardEvent } from '../core/types';
import { getEvents, getImage, postEvents, putImage } from './api';
import { createStore, type Store } from './store';

const TOKEN = 'secret';
let dir: string;
let store: Store;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'skola-'));
	store = createStore(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const event = (n: number): CardEvent => ({
	id: `e${n}`,
	cardId: 'c1',
	at: n,
	type: 'card_reviewed',
	answer: 'a',
	recalled: true
});

const request = (path: string, init: RequestInit = {}, token = TOKEN) =>
	new Request(`http://skola.test${path}`, {
		...init,
		headers: { authorization: `Bearer ${token}`, ...init.headers }
	});

const post = (events: CardEvent[], token = TOKEN) =>
	postEvents(
		request('/api/events', { method: 'POST', body: JSON.stringify({ events }) }, token),
		store,
		TOKEN
	);

const list = async (after: number, limit: number) =>
	(await getEvents(request(`/api/events?after=${after}&limit=${limit}`), store, TOKEN).json()) as {
		events: CardEvent[];
		cursor: number;
		more: boolean;
	};

describe('events', () => {
	it('ignores duplicates but still reports them as accepted', async () => {
		await post([event(1), event(2)]);
		const response = await post([event(2), event(3)]);
		expect(await response.json()).toEqual({ accepted: ['e2', 'e3'] });
		const page = await list(0, 500);
		expect(page.events.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
	});

	it('pages by seq', async () => {
		await post([1, 2, 3, 4, 5].map(event));
		const first = await list(0, 2);
		expect(first.events.map((e) => e.id)).toEqual(['e1', 'e2']);
		expect(first.more).toBe(true);
		const second = await list(first.cursor, 2);
		expect(second.events.map((e) => e.id)).toEqual(['e3', 'e4']);
		const last = await list(second.cursor, 2);
		expect(last.events.map((e) => e.id)).toEqual(['e5']);
		expect(last.more).toBe(false);
		const empty = await list(last.cursor, 2);
		expect(empty).toEqual({ events: [], cursor: last.cursor, more: false });
	});

	it('rejects a wrong or missing token', async () => {
		expect((await post([event(1)], 'wrong')).status).toBe(401);
		const noHeader = new Request('http://skola.test/api/events');
		expect(getEvents(noHeader, store, TOKEN).status).toBe(401);
	});

	it('rejects malformed bodies', async () => {
		const response = await postEvents(
			request('/api/events', { method: 'POST', body: JSON.stringify({ events: [{ id: 1 }] }) }),
			store,
			TOKEN
		);
		expect(response.status).toBe(400);
	});

	it('says so when the server has no token set', async () => {
		const response = getEvents(request('/api/events'), store, undefined);
		expect(response.status).toBe(503);
		expect(((await response.json()) as { error: string }).error).toMatch('SKOLA_SYNC_TOKEN');
	});
});

describe('images', () => {
	const put = (id: string, bytes: number[], token = TOKEN) =>
		putImage(
			request(
				`/api/images/${id}`,
				{ method: 'PUT', body: new Uint8Array(bytes), headers: { 'content-type': 'image/jpeg' } },
				token
			),
			id,
			store,
			TOKEN
		);

	it('stores an image once and returns it', async () => {
		expect((await put('img1', [1, 2, 3])).status).toBe(204);
		expect((await put('img1', [1, 2, 3])).status).toBe(204);
		const response = getImage(request('/api/images/img1'), 'img1', store, TOKEN);
		expect(response.headers.get('content-type')).toBe('image/jpeg');
		expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1, 2, 3]);
	});

	it('answers 404, 400 and 401', async () => {
		expect(getImage(request('/api/images/none'), 'none', store, TOKEN).status).toBe(404);
		expect(getImage(request('/api/images/x'), '../x', store, TOKEN).status).toBe(400);
		expect((await put('img1', [1], 'wrong')).status).toBe(401);
	});
});
