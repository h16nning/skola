import { describe, expect, it } from 'vitest';
import { CATCH_UP_PER_DAY, comebackRound, daysToCatchUp, needsComeback } from './comeback';
import { atStartOfStudyDay } from './time';
import type { Card } from './types';

const now = new Date(2026, 10, 10, 12).getTime();
const day = 24 * 60 * 60_000;
const today = atStartOfStudyDay(now);
let n = 0;
const card = (changes: Partial<Card>): Card => ({
	id: `c${n++}`,
	prompt: 'Q?',
	tags: [],
	parentId: null,
	answers: [],
	answerId: null,
	intervalDays: 3,
	stability: 3,
	difficulty: 5,
	reps: 2,
	lapses: 0,
	state: 2,
	dueAt: today - 5 * day,
	lastReviewedAt: today - 8 * day,
	missDays: 0,
	lastMissedAt: null,
	retired: 0,
	key: false,
	createdAt: now - 30 * day,
	...changes
});

const behind = (count: number) => Array.from({ length: count }, () => card({}));

describe('needsComeback', () => {
	it('starts once more cards are behind than one day takes on', () => {
		expect(needsComeback(behind(CATCH_UP_PER_DAY), now)).toBe(false);
		expect(needsComeback(behind(CATCH_UP_PER_DAY + 1), now)).toBe(true);
	});

	it('counts neither cards due today, new cards nor retired ones', () => {
		const others = [
			...Array.from({ length: 40 }, () => card({ dueAt: today })),
			...Array.from({ length: 40 }, () => card({ reps: 0, lastReviewedAt: null })),
			...Array.from({ length: 40 }, () => card({ retired: 1 }))
		];
		expect(needsComeback([...others, ...behind(10)], now)).toBe(false);
	});
});

describe('comebackRound', () => {
	it('takes the cards behind most likely still known, up to the room left', () => {
		const strong = card({ stability: 60 });
		const weak = card({ stability: 0.5 });
		const middle = card({ stability: 8 });
		const round = comebackRound([weak, strong, middle], 2, now);
		expect(round.cards).toEqual([strong, middle]);
		expect(round.behind).toBe(1);
	});

	it('keeps cards due today and drops new ones', () => {
		const current = card({ dueAt: today + 60_000 });
		const missedToday = card({ dueAt: now - 60_000 });
		const fresh = card({ reps: 0, lastReviewedAt: null, dueAt: today });
		const round = comebackRound([fresh, current, missedToday, ...behind(3)], 0, now);
		expect(round.cards).toEqual([current, missedToday]);
		expect(round.behind).toBe(3);
	});
});

describe('daysToCatchUp', () => {
	it('rounds up to whole days', () => {
		expect(daysToCatchUp(1)).toBe(1);
		expect(daysToCatchUp(CATCH_UP_PER_DAY + 1)).toBe(2);
	});
});
