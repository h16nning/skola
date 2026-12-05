import { describe, it, expect } from 'vitest';
import {
	applyEvent,
	foldEvents,
	foldSettings,
	getChosenAnswer,
	isStruggling,
	lastMistake
} from './project';
import type { CardEvent } from './types';
import { atStartOfStudyDay } from './time';
import type { Card } from './types';

// November 2026, local time
const nov = (day: number, hour = 12, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();

let n = 0;
const nextId = () => `e${String(++n).padStart(4, '0')}`;

function create(answer: string | null = 'first answer'): Card {
	return applyEvent(undefined, {
		id: nextId(),
		cardId: 'c1',
		at: nov(1),
		type: 'card_created',
		prompt: 'Q?',
		answer,
		tags: [],
		parentId: null
	});
}

function review(card: Card, recalled: boolean, at: number, answer = 'an answer'): Card {
	return applyEvent(card, {
		id: nextId(),
		cardId: 'c1',
		at,
		type: 'card_reviewed',
		answer,
		recalled
	});
}

describe('creating', () => {
	it('starts as a new card, due right away, with its answer chosen', () => {
		const card = create();
		expect(card.intervalDays).toBe(0);
		expect(card.dueAt).toBe(nov(1));
		expect(getChosenAnswer(card)?.text).toBe('first answer');
	});
});

describe('scheduling', () => {
	it('a recalled new card comes back on a later study day', () => {
		const card = review(create(), true, nov(1));
		expect(card.intervalDays).toBeGreaterThanOrEqual(1);
		expect(card.dueAt).toBe(atStartOfStudyDay(nov(1), card.intervalDays));
		expect(card.stability).toBeGreaterThan(0);
		expect(card.reps).toBe(1);
	});

	it('grows the interval each time it is recalled on time', () => {
		let card = create();
		const intervals = [];
		for (let day = 1; intervals.length < 4; day += card.intervalDays) {
			card = review(card, true, nov(day));
			intervals.push(card.intervalDays);
		}
		for (let i = 1; i < intervals.length; i++) {
			expect(intervals[i]).toBeGreaterThan(intervals[i - 1] * 2);
		}
	});

	it('a missed card stays due today, loses stability and becomes harder', () => {
		let card = create();
		card = review(card, true, nov(1));
		card = review(card, true, nov(1 + card.intervalDays));
		const before = card;
		card = review(card, false, nov(20, 9));
		expect(card.intervalDays).toBe(0);
		expect(card.dueAt).toBe(nov(20, 9));
		expect(card.stability).toBeLessThan(before.stability);
		expect(card.difficulty).toBeGreaterThan(before.difficulty);
		expect(card.lapses).toBe(1);
	});

	it('a missed card that is then recalled comes back on a later study day', () => {
		let card = create();
		card = review(card, false, nov(1));
		card = review(card, true, nov(1, 12, 10));
		expect(card.intervalDays).toBeGreaterThanOrEqual(1);
		expect(card.dueAt).toBe(atStartOfStudyDay(nov(1, 12, 10), card.intervalDays));
	});

	it('harder cards grow more slowly', () => {
		const grow = (misses: number) => {
			let card = create();
			for (let i = 0; i < misses; i++) card = review(card, false, nov(1));
			card = review(card, true, nov(1));
			card = review(card, true, nov(2));
			card = review(card, true, nov(10));
			return card.intervalDays;
		};
		expect(grow(0)).toBeGreaterThan(grow(2));
	});

	it('recalling a card long after it was due grows the interval more', () => {
		const after = (days: number) => {
			let card = create();
			card = review(card, true, nov(1));
			return review(card, true, nov(1 + days)).intervalDays;
		};
		expect(after(20)).toBeGreaterThan(after(2));
	});

	it('a review after midnight still belongs to the previous study day', () => {
		// 01:30 on Nov 3 belongs to the study day of Nov 2
		const card = review(create(), true, nov(3, 1, 30));
		expect(new Date(card.dueAt).getDate()).toBe(2 + card.intervalDays);
	});
});

describe('answers', () => {
	it('stores every answer', () => {
		let card = create();
		card = review(card, true, nov(1), 'second');
		card = review(card, false, nov(2), 'third');
		expect(card.answers.map((a) => a.text)).toEqual(['first answer', 'second', 'third']);
	});

	it('keeps the original answer chosen after reviews', () => {
		const card = review(create(), true, nov(1), 'better wording');
		expect(getChosenAnswer(card)?.text).toBe('first answer');
	});

	it('for a question-only card, the first non-empty answer becomes the chosen one', () => {
		let card = create(null);
		card = review(card, false, nov(1), '');
		expect(card.answerId).toBeNull();
		card = review(card, true, nov(2), 'now I know');
		expect(getChosenAnswer(card)?.text).toBe('now I know');
	});

	it('answer_chosen switches the chosen answer', () => {
		let card = review(create(), true, nov(1), 'better wording');
		const better = card.answers[1];
		card = applyEvent(card, {
			id: nextId(),
			cardId: 'c1',
			at: nov(2),
			type: 'answer_chosen',
			answerId: better.id
		});
		expect(getChosenAnswer(card)?.text).toBe('better wording');
	});
});

describe('mistakes', () => {
	it('attaches the note to the missed answer and keeps the latest one', () => {
		let card = review(create(), false, nov(1));
		const first = card.answers.at(-1)!.id;
		card = applyEvent(card, {
			id: nextId(),
			cardId: 'c1',
			at: nov(1, 13),
			type: 'mistake_noted',
			answerId: first,
			note: 'mixed up X and Y'
		});
		expect(card.answers.find((a) => a.id === first)?.mistake).toBe('mixed up X and Y');
		expect(lastMistake(card)).toBe('mixed up X and Y');
		expect(review(card, true, nov(2)).answers.at(-1)?.mistake).toBeUndefined();
	});
});

describe('undoing a review', () => {
	const events = (): CardEvent[] => [
		{
			id: 'a',
			cardId: 'c1',
			at: nov(1),
			type: 'card_created',
			prompt: 'Q?',
			answer: 'first answer',
			tags: [],
			parentId: null
		},
		{ id: 'r1', cardId: 'c1', at: nov(1, 13), type: 'card_reviewed', answer: 'x', recalled: true }
	];

	it('folds as if the review never happened, with its note and choice', () => {
		const before = foldEvents(events())!;
		const undone = foldEvents([
			...events(),
			{ id: 'r2', cardId: 'c1', at: nov(2), type: 'card_reviewed', answer: 'y', recalled: false },
			{ id: 'm', cardId: 'c1', at: nov(2, 1), type: 'mistake_noted', answerId: 'r2', note: 'oops' },
			{ id: 'ch', cardId: 'c1', at: nov(2, 2), type: 'answer_chosen', answerId: 'r2' },
			{ id: 'u', cardId: 'c1', at: nov(2, 3), type: 'review_undone', reviewId: 'r2' }
		])!;
		expect(undone).toEqual(before);
	});

	it('works whatever order the undo arrives in', () => {
		const undo: CardEvent = { id: 'u', cardId: 'c1', at: 0, type: 'review_undone', reviewId: 'r1' };
		expect(foldEvents([undo, ...events()])?.lastReviewedAt).toBeNull();
	});
});

describe('skipping', () => {
	const skip = (card: Card, at: number) =>
		applyEvent(card, { id: nextId(), cardId: 'c1', at, type: 'card_edited', skipped: true });

	it('puts a due card off until the next study day, memory untouched', () => {
		const card = review(create(), false, nov(2, 9));
		const skipped = skip(card, nov(2, 10));
		expect(skipped.dueAt).toBe(atStartOfStudyDay(nov(2, 10), 1));
		expect({ ...skipped, dueAt: card.dueAt }).toEqual(card);
	});

	it('never brings a card forward', () => {
		const card = review(create(), true, nov(2));
		expect(skip(card, nov(2, 13)).dueAt).toBe(card.dueAt);
	});

	it('can be undone', () => {
		const created: CardEvent = {
			id: 'a',
			cardId: 'c1',
			at: nov(1),
			type: 'card_created',
			prompt: 'Q?',
			answer: null,
			tags: [],
			parentId: null
		};
		const skipped: CardEvent = {
			id: 's',
			cardId: 'c1',
			at: nov(1, 13),
			type: 'card_edited',
			skipped: true
		};
		const undo: CardEvent = {
			id: 'u',
			cardId: 'c1',
			at: nov(1, 14),
			type: 'review_undone',
			reviewId: 's'
		};
		expect(foldEvents([created, skipped, undo])).toEqual(foldEvents([created]));
	});
});

describe('struggling', () => {
	const edit = (card: Card, at: number, prompt: string) =>
		applyEvent(card, { id: nextId(), cardId: 'c1', at, type: 'card_edited', prompt });

	it('counts misses once per study day', () => {
		let card = create();
		card = review(card, false, nov(1, 12));
		card = review(card, false, nov(1, 12, 10));
		card = review(card, false, nov(2, 2)); // before the day resets at 4 am
		expect(card.missDays).toBe(1);
		card = review(card, false, nov(2, 9));
		expect(card.missDays).toBe(2);
		expect(isStruggling(card)).toBe(false);
	});

	it('is struggling once missed on three study days, recalls in between or not', () => {
		let card = create();
		card = review(card, false, nov(1));
		card = review(card, true, nov(1, 13));
		card = review(card, false, nov(3));
		card = review(card, false, nov(6));
		expect(isStruggling(card)).toBe(true);
	});

	it('starts afresh once the prompt is reworded', () => {
		let card = create();
		for (const day of [1, 2, 3]) card = review(card, false, nov(day));
		expect(edit(card, nov(3, 13), 'Q?').missDays).toBe(3);
		card = edit(card, nov(3, 13), 'A clearer question?');
		expect(card.missDays).toBe(0);
		expect(isStruggling(card)).toBe(false);
	});

	it('starts afresh once another answer is chosen', () => {
		let card = create();
		for (const day of [1, 2, 3]) card = review(card, false, nov(day));
		const other = card.answers.at(-1)!.id;
		card = applyEvent(card, {
			id: nextId(),
			cardId: 'c1',
			at: nov(3, 13),
			type: 'answer_chosen',
			answerId: other
		});
		expect(card.missDays).toBe(0);
	});
});

describe('settings', () => {
	const change = (id: string, at: number, settings: object): CardEvent => ({
		id,
		cardId: 'settings',
		at,
		type: 'settings_changed',
		settings
	});

	it('takes the latest change of each setting, whatever order they arrived in', () => {
		const events = [
			change('b', 3, { retention: 0.85 }),
			change('a', 1, { retention: 0.8, maximumInterval: 90 }),
			change('c', 2, { retention: 0.95 })
		];
		expect(foldSettings(events)).toEqual({ retention: 0.85, maximumInterval: 90 });
	});

	it('makes no card', () => {
		expect(foldEvents([change('a', 1, { retention: 0.8 })])).toBeUndefined();
	});
});

describe('voice answers', () => {
	it('never become the card answer, even on a card without one', () => {
		const card = review(create(null), true, nov(2), '![Voice answer](audio:abc123)');
		expect(card.answerId).toBeNull();
		expect(card.answers).toHaveLength(1);
		const typed = review(card, true, nov(5), 'typed');
		expect(typed.answerId).toBe(typed.answers[1].id);
	});
});
