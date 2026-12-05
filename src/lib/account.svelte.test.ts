import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCard, saveSyncServer, signIn, signOut } from './actions';
import { ACCOUNT_SERVER, deviceLabel, loginToken } from './account';
import { getMeta, setMeta } from './db/meta';
import { db } from './db/schema';
import { sync } from './sync';

// The account endpoints of the hosted server, with an empty sync log behind them.
function fakeAccounts() {
	const state = {
		exchanges: [] as unknown[],
		revoked: [] as string[],
		tokens: new Set(['device-1'])
	};
	function handle(input: URL, init: RequestInit = {}) {
		const url = new URL(input);
		const bearer = new Headers(init.headers).get('authorization')?.replace('Bearer ', '');
		if (url.pathname === '/auth/exchange') {
			const body = JSON.parse(init.body as string) as { token: string };
			state.exchanges.push(body);
			return body.token === 'link-token'
				? Response.json({ token: 'device-1', email: 'me@example.com' })
				: Response.json({ error: 'This link is invalid or has expired.' }, { status: 400 });
		}
		if (!bearer || !state.tokens.has(bearer)) return new Response(null, { status: 401 });
		if (url.pathname === '/auth/devices' && init.method === 'DELETE') {
			state.revoked.push(url.searchParams.get('id')!);
			state.tokens.delete(bearer);
			return new Response(null, { status: 204 });
		}
		if (url.pathname === '/auth/devices')
			return Response.json({
				devices: [
					{ id: 'a', label: 'Safari on iPhone', created_at: 1, last_used_at: 2, current: false },
					{ id: 'b', label: 'Chrome on Mac', created_at: 3, last_used_at: 4, current: true }
				]
			});
		if (url.pathname === '/api/events' && init.method === 'POST') {
			const { events } = JSON.parse(init.body as string) as { events: { id: string }[] };
			return Response.json({ accepted: events.map((event) => event.id) });
		}
		return Response.json({ events: [], cursor: 0, more: false });
	}
	vi.stubGlobal('fetch', (input: URL, init?: RequestInit) =>
		Promise.resolve().then(() => handle(input, init))
	);
	return state;
}

beforeEach(() =>
	Promise.all([db.events.clear(), db.cards.clear(), db.meta.clear(), db.images.clear()])
);
afterEach(() => vi.unstubAllGlobals());

describe('loginToken', () => {
	it('reads the token from a pasted link or takes a bare token', () => {
		expect(loginToken(' https://app.skola.cards/login?token=abc123 ')).toBe('abc123');
		expect(loginToken('abc123')).toBe('abc123');
		expect(loginToken('https://app.skola.cards/login')).toBe('');
	});
});

describe('deviceLabel', () => {
	it('names the browser and system', () => {
		const iphone =
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
		const mac =
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
		expect(deviceLabel(iphone)).toBe('Safari on iPhone');
		expect(deviceLabel(mac)).toBe('Chrome on Mac');
	});
});

describe('signIn', () => {
	it('trades the link for a device token and syncs local cards to the account', async () => {
		const server = fakeAccounts();
		await createCard({ prompt: 'Q?' });
		await signIn(`${ACCOUNT_SERVER.replace('sync.', 'app.')}/login?token=link-token`);

		expect(server.exchanges).toEqual([{ token: 'link-token', label: deviceLabel() }]);
		expect(await getMeta('syncServer')).toEqual({
			url: ACCOUNT_SERVER,
			token: 'device-1',
			email: 'me@example.com'
		});
		expect(await getMeta('lastSyncError')).toBeNull();
		expect(await db.events.where('synced').equals(0).count()).toBe(0);
	});

	it('fails on a used or wrong link and keeps the server as it was', async () => {
		fakeAccounts();
		await expect(signIn('old-token')).rejects.toThrow('invalid or has expired');
		expect(await getMeta('syncServer')).toBeUndefined();
	});

	it('reads another account on the same server from the start', async () => {
		fakeAccounts();
		await saveSyncServer({ url: ACCOUNT_SERVER, token: 'device-1', email: 'me@example.com' });
		await setMeta('syncCursor', 7);
		await saveSyncServer({ url: ACCOUNT_SERVER, token: 'device-1', email: 'other@example.com' });
		expect(await getMeta('syncCursor')).toBe(0);
	});
});

describe('signOut', () => {
	it('revokes this device on the server, forgets the server and keeps the cards', async () => {
		const server = fakeAccounts();
		await createCard({ prompt: 'Q?' });
		await signIn('link-token');
		await signOut();

		expect(server.revoked).toEqual(['b']);
		expect(await getMeta('syncServer')).toBeNull();
		expect(await db.cards.count()).toBe(1);
	});

	it('says so when the server no longer accepts this device', async () => {
		const server = fakeAccounts();
		await signIn('link-token');
		server.tokens.clear();
		await sync();
		expect(await getMeta('lastSyncError')).toBe(
			'This device is no longer signed in. Sign in again.'
		);
	});
});
