import { m } from '#lib/paraglide/messages.js';
import { getMeta } from './db/meta';
import { askServerModel, type SyncServer } from './sync';

// Judgements from a language model: whether a typed answer means the same as the card's,
// what may trouble a card being written, and why a card keeps being missed. It never writes
// a card. They come from Gemini on the sync server (src/lib/server/model.ts), the same on every
// device. Where there is no server, it has no key, or it can't be reached, every answer is
// null and Skola carries on without it.

// The model's own judgement, before checkLine has tested it.
export type Check = {
	verdict: 'same' | 'incomplete' | 'wrong';
	// For incomplete: the parts of the reference it says are missing, in the reference's words.
	missing: readonly string[];
};

export type Reading = {
	issue: 'none' | 'yesNo';
	// Asks what a term means, or for a translation: worth a card the other way round.
	definition: boolean;
	// A figure or recommendation that is likely to change within a few years.
	changes: boolean;
};

export type TagChoice = { tag: string; prompts: string[] };
export type TagCard = { id: string; prompt: string; answer: string; tags: string[] };

export type Cause = 'confused' | 'ambiguous' | 'tooBig' | 'notUnderstood';

type Request =
	| { task: 'check'; prompt: string; answer: string; typed: string }
	| { task: 'read'; prompt: string; answer: string }
	| { task: 'diagnose'; prompt: string; answer: string; misses: string[]; other: string }
	| { task: 'tag'; tags: TagChoice[]; cards: TagCard[] };

// Undefined where the server has no model or can't be reached.
async function server(request: Request) {
	const sync = await getMeta<SyncServer>('syncServer').catch(() => undefined);
	if (!sync?.url || !sync.token) return undefined;
	return (await askServerModel(sync, request)) ?? undefined;
}

// Answers by request, so the same card asked twice in a session costs one call. Failures are
// not kept: the model may be ready on the next try.
const cache = new Map<string, Promise<unknown>>();

async function ask<T>(request: Request): Promise<T | null> {
	const key = JSON.stringify(request);
	let result = cache.get(key);
	if (!result) {
		result = server(request)
			.then((value) => value ?? null)
			.catch(() => null);
		cache.set(key, result);
	}
	const value = (await result) as T | null;
	if (value === null) cache.delete(key);
	return value;
}

export function checkAnswer(prompt: string, answer: string, typed: string) {
	return ask<Check>({ task: 'check', prompt, answer, typed });
}

export function readCard(prompt: string, answer: string) {
	return ask<Reading>({ task: 'read', prompt, answer });
}

// `misses` are the answers given when the card was missed, each with its mistake note;
// `other` the closest other card, as "prompt — answer", or empty.
export async function diagnose(prompt: string, answer: string, misses: string[], other: string) {
	const result = await ask<{ cause: Cause }>({ task: 'diagnose', prompt, answer, misses, other });
	return result?.cause ?? null;
}

// Which of the tags in use fit each of the cards, an entry for every card; null where there is
// no model to ask. Not kept in the cache: each batch is asked once.
export async function suggestTags(tags: TagChoice[], cards: TagCard[]) {
	const result = (await server({ task: 'tag', tags, cards }).catch(() => undefined)) as {
		cards?: { id: string; tags: string[] }[];
	} | null;
	return result?.cards ?? null;
}

// The parts of an answer written as a list: "Stase, Endothelschaden und Hyperkoagulabilität"
// has three, "3,5–5,0 mmol/l" one.
export function answerParts(text: string) {
	return text
		.split(/\n|,\s+|;|\s+(?:und|and|sowie)\s+/)
		.map((part) => part.replace(/^\s*([-*+]|\d+[.)])\s+/, '').trim())
		.filter(Boolean);
}

// What to say about a typed answer: the model's verdict, worded by how far the text bears it
// out. A small model errs, and its worst error is calling a partial answer the same, so a
// "same" for an answer with fewer parts than the card's is told as a doubt, and only missing
// parts the card has and the answer lacks are named. Empty without a verdict.
export function checkLine(check: Check | null, reference: string, typed: string) {
	if (!check) return '';
	const has = (text: string, part: string) => text.toLowerCase().includes(part.toLowerCase());
	const fewer = answerParts(typed).length < answerParts(reference).length;
	if (check.verdict === 'same')
		return fewer ? m.lib_check_same_part_missing() : m.lib_check_same_meaning();
	if (check.verdict === 'wrong') return m.lib_check_wrong();
	// A part said to be missing that was typed shows the model misread, and is dropped.
	const missing = check.missing.filter((part) => has(reference, part) && !has(typed, part));
	if (!missing.length || missing.length >= answerParts(reference).length)
		return m.lib_check_part_missing();
	return m.lib_missing_list({ parts: missing.join(', ') });
}

// Edits between two words, a swap of neighbouring letters counting as one ("flaciparum").
function editDistance(a: string, b: string) {
	const d = Array.from({ length: a.length + 1 }, (_, i) =>
		Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
	);
	for (let i = 1; i <= a.length; i++) {
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
		}
	}
	return d[a.length][b.length];
}

// An answer that differs from the card's only by slips of spelling, word for word, said as
// the right spelling: "falciparum, not flaciparum". No model is needed, and none is asked,
// for it is not a judgement: whether the spelling matters ("Kammern, not Kammer") is the
// learner's to decide. Empty for anything more than a slip.
export function spellingLine(reference: string, typed: string) {
	const words = (text: string) =>
		text.split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
	const [want, got] = [words(reference), words(typed)];
	if (want.length !== got.length) return '';
	const slips: string[] = [];
	for (let i = 0; i < want.length; i++) {
		const [a, b] = [want[i].toLowerCase(), got[i].toLowerCase()];
		if (a === b) continue;
		// One slip in a short word, two in a long one; a short word changed is another word.
		const allowed = a.length >= 8 ? 2 : a.length >= 4 ? 1 : 0;
		if (editDistance(a, b) > allowed) return '';
		slips.push(m.lib_spelled_not({ right: want[i], wrong: got[i] }));
	}
	return slips.length ? m.lib_spelled({ slips: slips.join('; ') }) : '';
}

// What code can settle about a typed answer by itself, and what is left for the model. A list
// is matched part by part, in any order, as text or up to a slip of spelling, so the model
// only weighs the parts that differ: "Obstruktive Ventilationsstörungen" against
// "Obstruktive Atemwegserkrankungen", not three lines against three.
export type Plan = { line: string } | { reference: string; typed: string; ofMany: boolean };

export function planCheck(reference: string, typed: string): Plan {
	if (sameText(reference, typed)) return { line: m.lib_same_as_card() };
	const want = answerParts(reference);
	if (want.length < 2) {
		const spelled = spellingLine(reference, typed);
		return spelled ? { line: spelled } : { reference, typed, ofMany: false };
	}
	const left = answerParts(typed);
	const open: string[] = [];
	const slips: string[] = [];
	for (const part of want) {
		const i = left.findIndex((got) => sameText(part, got) || spellingLine(part, got));
		if (i < 0) {
			open.push(part);
			continue;
		}
		if (!sameText(part, left[i])) slips.push(spellingLine(part, left[i]));
		left.splice(i, 1);
	}
	const spelled = slips.join(' ');
	if (!open.length) return { line: spelled || m.lib_same_as_card() };
	if (!left.length) {
		const parts = open.join(', ');
		return {
			line: spelled
				? m.lib_missing_list_spelled({ parts, spelled })
				: m.lib_missing_list_end({ parts })
		};
	}
	return { reference: open.join(', '), typed: left.join(', '), ofMany: true };
}

// The line for a plan: settled by code, or the model's verdict on what was left to it. For a
// list, a wrong verdict concerns only the parts that differ, so those are named.
export function planLine(plan: Plan, check: Check | null) {
	if ('line' in plan) return plan.line;
	if (plan.ofMany && check?.verdict === 'wrong')
		return m.lib_differs_from_card({ parts: plan.reference });
	return checkLine(check, plan.reference, plan.typed);
}

// "Four." and "four" are the same answer, and need no model to say so.
export function sameText(a: string, b: string) {
	const normalize = (text: string) =>
		text
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, ' ')
			.trim();
	return normalize(a) === normalize(b);
}
