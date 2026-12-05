import { describe, expect, it } from 'vitest';
import { withCors } from './cors.ts';

describe('withCors', () => {
	it('answers a preflight without calling the route', async () => {
		const response = await withCors(
			new Request('http://x/api/events', { method: 'OPTIONS' }),
			() => {
				throw new Error('should not resolve');
			}
		);
		expect(response.status).toBe(204);
		expect(response.headers.get('access-control-allow-headers')).toContain('authorization');
	});

	it('adds the headers to other answers', async () => {
		const response = await withCors(new Request('http://x/api/events'), () =>
			Promise.resolve(Response.json({}, { status: 401 }))
		);
		expect(response.status).toBe(401);
		expect(response.headers.get('access-control-allow-origin')).toBe('*');
	});
});
