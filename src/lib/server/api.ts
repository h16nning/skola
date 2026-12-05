import { timingSafeEqual } from 'node:crypto';
import type { CardEvent } from '../core/types';
import { askGemini, parseRequest } from './model';
import { MAX_PAGE, type Store } from './store';

// Route handlers take the store and token as arguments so tests can call them directly.

const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (status: number, message: string) => json({ error: message }, status);

const IMAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function refuse(request: Request, token: string | undefined) {
	if (!token) return fail(503, 'Sync is not set up on this server: SKOLA_SYNC_TOKEN is not set');
	const given = Buffer.from(request.headers.get('authorization') ?? '');
	const expected = Buffer.from(`Bearer ${token}`);
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
		return fail(401, 'Wrong token');
	}
}

const isEvent = (value: unknown): value is CardEvent => {
	const event = value as CardEvent;
	return (
		typeof event === 'object' &&
		event !== null &&
		typeof event.id === 'string' &&
		typeof event.cardId === 'string' &&
		typeof event.type === 'string' &&
		typeof event.at === 'number'
	);
};

export async function postEvents(request: Request, store: Store, token: string | undefined) {
	const refused = refuse(request, token);
	if (refused) return refused;
	const body = (await request.json().catch(() => null)) as { events?: unknown } | null;
	const events = body?.events;
	if (!Array.isArray(events) || events.length > MAX_PAGE || !events.every(isEvent)) {
		return fail(400, `Expected { events: CardEvent[] } with at most ${MAX_PAGE} events`);
	}
	return json({ accepted: store.addEvents(events) });
}

export function getEvents(request: Request, store: Store, token: string | undefined) {
	const refused = refuse(request, token);
	if (refused) return refused;
	const params = new URL(request.url).searchParams;
	const after = Number(params.get('after') ?? 0);
	const limit = Number(params.get('limit') ?? MAX_PAGE);
	if (!Number.isInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1) {
		return fail(400, 'Expected integer after >= 0 and limit >= 1');
	}
	return json(store.listEvents(after, Math.min(limit, MAX_PAGE)));
}

export async function putImage(
	request: Request,
	id: string,
	store: Store,
	token: string | undefined
) {
	const refused = refuse(request, token);
	if (refused) return refused;
	if (!IMAGE_ID.test(id)) return fail(400, 'Bad image id');
	const type = request.headers.get('content-type') ?? 'application/octet-stream';
	store.putImage(id, type, new Uint8Array(await request.arrayBuffer()));
	return new Response(null, { status: 204 });
}

export function getImage(request: Request, id: string, store: Store, token: string | undefined) {
	const refused = refuse(request, token);
	if (refused) return refused;
	if (!IMAGE_ID.test(id)) return fail(400, 'Bad image id');
	const image = store.getImage(id);
	if (!image) return fail(404, 'No such image');
	return new Response(image.bytes, {
		headers: { 'content-type': image.type, 'cache-control': 'no-store' }
	});
}

// Only for apps holding the sync token, so the key is not spent by strangers. Answers null
// where Gemini gives no judgement; the app then says nothing, or asks its own model.
export async function postModel(
	request: Request,
	token: string | undefined,
	gemini: { key: string | undefined; model: string },
	fetcher: typeof fetch = fetch
) {
	const refused = refuse(request, token);
	if (refused) return refused;
	if (!gemini.key) return fail(503, 'No model on this server: GEMINI_API_KEY is not set');
	const parsed = parseRequest(await request.json().catch(() => null));
	if (!parsed) return fail(400, 'Expected { task: "check" | "read" | "diagnose", ... }');
	try {
		return json(await askGemini(parsed, gemini.key, gemini.model, fetcher));
	} catch (error) {
		console.error(error);
		return json(null);
	}
}
