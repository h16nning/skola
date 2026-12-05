import { m } from '#lib/paraglide/messages.js';
import type { CardEvent } from './core/types';
import { getMeta, setMeta } from './db/meta';
import { desktop } from './desktop';
import { db, withoutSynced } from './db/schema';
import { applyStoredSettings, rebuildCard, refoldAllCards } from './db/write';
import { EXAMS_ID, SETTINGS_ID } from './core/types';
import { imageIds } from './markdown';

export const BATCH = 500;

// `email` is set when the token came from signing in to a Skola account (see account.ts).
export type SyncServer = { url: string; token: string; email?: string };

// The desktop app sends requests through Tauri, so CORS does not apply to it. The web app does
// go through the browser; servers allow any origin (see lib/server/cors.ts).
export async function request(url: URL, init: RequestInit) {
	if (!desktop) return fetch(url, init);
	const http = await import('@tauri-apps/plugin-http');
	return http.fetch(url, init);
}

async function api(server: SyncServer, path: string, init: RequestInit = {}) {
	const response = await request(new URL(path, server.url), {
		...init,
		headers: { authorization: `Bearer ${server.token}`, ...init.headers }
	}).catch(() => {
		throw new Error(m.lib_sync_unreachable());
	});
	if (response.status === 401)
		throw new Error(
			server.email ? m.lib_sync_signed_out() : m.lib_sync_token_rejected({ url: server.url })
		);
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		throw new Error(body?.error ?? m.lib_sync_server_answered({ status: response.status, path }));
	}
	return response;
}

// The server's language model (src/routes/api/model): its answer, null where it gave no
// judgement, or undefined where it has none or can't be reached.
export async function askServerModel(server: SyncServer, body: unknown): Promise<unknown> {
	const response = await request(new URL('/api/model', server.url), {
		method: 'POST',
		headers: { authorization: `Bearer ${server.token}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	}).catch(() => null);
	if (!response?.ok) return undefined;
	return (await response.json().catch(() => null)) as unknown;
}

export async function pushEvents(server: SyncServer) {
	for (;;) {
		const unsynced = await db.events.where('synced').equals(0).sortBy('at');
		const batch = unsynced.slice(0, BATCH).map(withoutSynced);
		if (batch.length === 0) return;

		const response = await api(server, '/api/events', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ events: batch })
		});
		const { accepted } = (await response.json()) as { accepted: string[] };
		const ids = new Set(batch.map((event) => event.id));
		const marked = await db.events
			.where('id')
			.anyOf(accepted.filter((id) => ids.has(id)))
			.modify({ synced: 1 });
		// Guards against looping forever if the server stores nothing.
		if (marked === 0) throw new Error(m.lib_sync_no_events_accepted());
	}
}

export async function pushImages(server: SyncServer) {
	const unsynced = await db.images.where('synced').equals(0).toArray();
	for (const image of unsynced) {
		await api(server, `/api/images/${image.id}`, {
			method: 'PUT',
			headers: { 'content-type': image.blob.type || 'application/octet-stream' },
			body: image.blob
		});
		await db.images.update(image.id, { synced: 1 });
	}
}

const textsOf = (event: CardEvent) => {
	switch (event.type) {
		case 'card_created':
			return [event.prompt, event.answer ?? ''];
		case 'card_reviewed':
			return [event.answer];
		case 'answer_edited':
			return [event.text];
		case 'mistake_noted':
			return [event.note];
		case 'card_edited':
			return [event.prompt ?? ''];
		default:
			return [];
	}
};

// Images that failed to download are kept in meta and tried again on the next sync.
// They don't count as a sync error: the card shows without them until they arrive.
export async function pullImages(server: SyncServer, events: CardEvent[]) {
	const wanted = new Set((await getMeta<string[]>('missingImages')) ?? []);
	for (const event of events)
		for (const text of textsOf(event)) for (const id of imageIds(text)) wanted.add(id);

	const missing: string[] = [];
	for (const id of wanted) {
		if (await db.images.get(id)) continue;
		try {
			const blob = await (await api(server, `/api/images/${id}`)).blob();
			await db.images.put({ id, blob, createdAt: Date.now(), synced: 1 });
		} catch {
			missing.push(id);
		}
	}
	await setMeta('missingImages', missing);
}

// Returns the events that were new to this device.
export async function pullEvents(server: SyncServer) {
	const added: CardEvent[] = [];
	let cursor = (await getMeta<number>('syncCursor')) ?? 0;

	for (;;) {
		const response = await api(server, `/api/events?after=${cursor}&limit=${BATCH}`);
		const page = (await response.json()) as { events: CardEvent[]; cursor: number; more: boolean };

		await db.transaction('rw', db.events, db.cards, db.meta, async () => {
			const stored = await db.events.bulkGet(page.events.map((event) => event.id));
			const fresh = page.events.filter((_, i) => !stored[i]);
			await db.events.bulkAdd(fresh.map((event) => ({ ...event, synced: 1 as const })));
			for (const cardId of new Set(fresh.map((event) => event.cardId))) await rebuildCard(cardId);
			if (fresh.some((event) => event.cardId === SETTINGS_ID)) await applyStoredSettings();
			if (fresh.some((event) => event.cardId === EXAMS_ID)) await refoldAllCards();
			await setMeta('syncCursor', page.cursor);
			added.push(...fresh);
		});

		cursor = page.cursor;
		if (!page.more) return added;
	}
}

let running: Promise<void> | undefined;
let again = false;

// Only one sync runs at a time. A call during a sync makes it go round once more,
// so a write made while it runs isn't left waiting for the next trigger.
export function sync() {
	if (running) {
		again = true;
		return running;
	}
	running = (async () => {
		do {
			again = false;
			await runSync();
		} while (again);
	})().finally(() => (running = undefined));
	return running;
}

async function runSync() {
	const server = await getMeta<SyncServer>('syncServer');
	if (!server?.url || !server.token) return;
	try {
		// Images go first so the server has them before any event that refers to them.
		await pushImages(server);
		await pushEvents(server);
		await pullImages(server, await pullEvents(server));
		await setMeta('lastSyncedAt', Date.now());
		await setMeta('lastSyncError', null);
	} catch (error) {
		await setMeta('lastSyncError', error instanceof Error ? error.message : String(error));
	}
}

const AFTER_WRITE_MS = 2000;
const EVERY_MS = 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;

function syncSoon() {
	clearTimeout(timer);
	timer = setTimeout(() => void sync(), AFTER_WRITE_MS);
}

let started = false;

export function startAutoSync() {
	if (started) return;
	started = true;
	// Local writes are the only events added with synced 0; pulled ones are added with 1.
	db.events.hook('creating', (_, event) => {
		if (event.synced === 0) syncSoon();
	});
	window.addEventListener('online', () => void sync());
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') void sync();
	});
	setInterval(() => {
		if (document.visibilityState === 'visible') void sync();
	}, EVERY_MS);
	void sync();
}
