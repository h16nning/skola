import { m } from '#lib/paraglide/messages.js';
import { desktop } from './desktop';
import { request, type SyncServer } from './sync';

// Signing in to a Skola account: the hosted sync service mails a one-time link, the app trades
// it for a token of its own and then syncs with that token like any other server. Self-hosters
// keep entering a server and token instead. A dev build can point this at a local server.
const override = import.meta.env.VITE_SKOLA_ACCOUNT_SERVER as string | undefined;
export const ACCOUNT_SERVER = (override || 'https://sync.skola.cards').replace(/\/+$/, '');

export type Device = {
	id: string;
	label: string;
	created_at: number;
	last_used_at: number | null;
	current: boolean;
};

async function call(path: string, init: RequestInit, token?: string) {
	const response = await request(new URL(path, ACCOUNT_SERVER), {
		...init,
		headers: {
			'content-type': 'application/json',
			...(token ? { authorization: `Bearer ${token}` } : {})
		}
	}).catch(() => {
		throw new Error(m.lib_server_unreachable());
	});
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		throw new Error(body?.error ?? m.lib_server_answered({ status: response.status }));
	}
	return response;
}

// The server answers the same whether or not the address has an account.
export async function requestSignInLink(email: string) {
	await call('/auth/request', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
}

// The token from a pasted link, or a pasted token on its own.
export function loginToken(link: string) {
	const text = link.trim();
	try {
		return new URL(text).searchParams.get('token') ?? '';
	} catch {
		return text;
	}
}

// Shown in the account's list of devices, so the owner can tell which one to sign out.
export function deviceLabel(agent = navigator.userAgent) {
	if (desktop) return 'Skola for Mac';
	const system = /iPhone/.test(agent)
		? 'iPhone'
		: /iPad/.test(agent)
			? 'iPad'
			: /Android/.test(agent)
				? 'Android'
				: /Mac OS X/.test(agent)
					? 'Mac'
					: /Windows/.test(agent)
						? 'Windows'
						: /Linux/.test(agent)
							? 'Linux'
							: '';
	const browser = /Edg\//.test(agent)
		? 'Edge'
		: /Firefox\/|FxiOS/.test(agent)
			? 'Firefox'
			: /Chrome\/|CriOS/.test(agent)
				? 'Chrome'
				: /Safari\//.test(agent)
					? 'Safari'
					: m.lib_device_browser();
	return system ? m.lib_device_on({ browser, system }) : browser;
}

export async function exchangeSignInToken(token: string) {
	if (!token) throw new Error(m.lib_not_sign_in_link());
	const response = await call('/auth/exchange', {
		method: 'POST',
		body: JSON.stringify({ token, label: deviceLabel() })
	});
	const body = (await response.json()) as { token: string; email: string };
	return { url: ACCOUNT_SERVER, token: body.token, email: body.email } satisfies SyncServer;
}

// What the account has used of its plan: bytes stored, and calls to the shared model today
// (limit null where there is none; the count starts over at `resetsAt`).
export type Usage = {
	plan: string;
	storage: { used: number; limit: number };
	model: { used: number; limit: number | null; resetsAt: number };
};

export async function accountUsage(server: SyncServer) {
	return (await (await call('/auth/usage', {}, server.token)).json()) as Usage;
}

export async function listDevices(server: SyncServer) {
	const response = await call('/auth/devices', {}, server.token);
	return ((await response.json()) as { devices: Device[] }).devices;
}

export async function revokeDevice(server: SyncServer, id: string) {
	await call(`/auth/devices?id=${encodeURIComponent(id)}`, { method: 'DELETE' }, server.token);
}
