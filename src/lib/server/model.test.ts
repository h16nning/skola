import { describe, expect, it } from 'vitest';
import { postModel } from './api';

const TOKEN = 'secret';
const GEMINI = { key: 'k', model: 'm' };

const request = (body: unknown, token = TOKEN) =>
	new Request('http://skola.test/api/model', {
		method: 'POST',
		headers: { authorization: `Bearer ${token}` },
		body: JSON.stringify(body)
	});

// A stand-in for Gemini that answers with `value` as its JSON text, and keeps what was sent.
function fakeGemini(value: unknown) {
	const sent: { url: string; body: Record<string, unknown> }[] = [];
	const fetcher = ((url: string, init: RequestInit) => {
		sent.push({ url, body: JSON.parse(init.body as string) as Record<string, unknown> });
		return Promise.resolve(
			Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] })
		);
	}) as unknown as typeof fetch;
	return { fetcher, sent };
}

const check = {
	task: 'check',
	prompt: 'Antidot bei Heparin?',
	answer: 'Protamin',
	typed: 'Vitamin K'
};

describe('postModel', () => {
	it('refuses without the sync token, and without a key', async () => {
		const { fetcher, sent } = fakeGemini({});
		expect((await postModel(request(check, 'wrong'), TOKEN, GEMINI, fetcher)).status).toBe(401);
		expect(
			(await postModel(request(check), TOKEN, { key: undefined, model: 'm' }, fetcher)).status
		).toBe(503);
		expect(sent).toHaveLength(0);
	});

	it('asks Gemini with filters off and answers in the app’s shape', async () => {
		const { fetcher, sent } = fakeGemini({ verdict: 'wrong', missing: ['x'] });
		const response = await postModel(request(check), TOKEN, GEMINI, fetcher);
		expect(await response.json()).toEqual({ verdict: 'wrong', missing: [] });
		expect(sent[0].url).toContain('/m:generateContent');
		expect(JSON.stringify(sent[0].body)).toContain('BLOCK_NONE');
	});

	it('answers null for a judgement that does not fit', async () => {
		const { fetcher } = fakeGemini({ verdict: 'maybe' });
		expect(await (await postModel(request(check), TOKEN, GEMINI, fetcher)).json()).toBeNull();
	});

	it('turns a confusion with no other card into not understood', async () => {
		const { fetcher } = fakeGemini({ cause: 'confused' });
		const body = { task: 'diagnose', prompt: 'p', answer: 'a', misses: ['b'], other: '' };
		expect(await (await postModel(request(body), TOKEN, GEMINI, fetcher)).json()).toEqual({
			cause: 'notUnderstood'
		});
	});

	describe('tagging', () => {
		const body = {
			task: 'tag',
			tags: [
				{ tag: 'bio/zelle', prompts: ['Was macht das Mitochondrium?'] },
				{ tag: 'chem', prompts: [] }
			],
			cards: [
				{ id: 'a', prompt: 'Atmungskette?', answer: 'Innere Membran', tags: ['chem'] },
				{ id: 'b', prompt: 'Hauptstadt?', answer: 'Paris', tags: [] }
			]
		};

		it('lets Gemini choose only from the tags in use', async () => {
			const { fetcher, sent } = fakeGemini({ cards: [] });
			await postModel(request(body), TOKEN, GEMINI, fetcher);
			const schema = JSON.stringify(sent[0].body);
			expect(schema).toContain('"enum":["bio/zelle","chem"]');
		});

		it('drops invented tags and ones the card has, and answers for every card', async () => {
			const { fetcher } = fakeGemini({
				cards: [{ id: 'a', tags: ['bio/zelle', 'chem', 'made-up'] }]
			});
			const response = await postModel(request(body), TOKEN, GEMINI, fetcher);
			expect(await response.json()).toEqual({
				cards: [
					{ id: 'a', tags: ['bio/zelle'] },
					{ id: 'b', tags: [] }
				]
			});
		});

		it('refuses a request with no tags or no cards', async () => {
			const { fetcher } = fakeGemini({});
			const empty = { ...body, tags: [] };
			expect((await postModel(request(empty), TOKEN, GEMINI, fetcher)).status).toBe(400);
		});
	});
});
