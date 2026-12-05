import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { self } from '$app/service-worker';

const CACHE = `skola-${version}`;
// '/' is the app shell: with ssr off, every page renders from it.
const SHELL = '/';
const PRECACHE = [...immutable, ...assets]
	.map((file) => `/${file.path.replace(/^\//, '')}`)
	.concat(SHELL);

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
			)
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	if (request.mode === 'navigate') {
		event.respondWith(fetch(request).catch(() => fromCache(SHELL)));
		return;
	}

	const url = new URL(request.url);
	if (url.origin === self.location.origin && PRECACHE.includes(url.pathname)) {
		event.respondWith(fromCache(url.pathname).catch(() => fetch(request)));
	}
});

async function fromCache(path: string) {
	const cached = await caches.match(path);
	if (!cached) throw new Error(`${path} is not cached`);
	return cached;
}
