import type { Handle } from '@sveltejs/kit/hooks';
import { withCors } from '#lib/server/cors.ts';

export const handle: Handle = ({ event, resolve }) =>
	event.url.pathname.startsWith('/api/')
		? withCors(event.request, () => resolve(event))
		: resolve(event);
