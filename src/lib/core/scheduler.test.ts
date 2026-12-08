import { afterEach, describe, expect, it } from 'vitest';
import {
	availableAt,
	configureScheduler,
	DEFAULT_SCHEDULER_SETTINGS,
	gradeFor,
	missedCooldown,
	NEW_CARD_MEMORY,
	normalizeSchedulerSettings,
	schedule
} from './scheduler';
import { Rating } from 'ts-fsrs';
import type { Card } from './types';

const now = new Date(2026, 10, 10, 12).getTime();
const minute = 60_000;
const card = (changes: Partial<Card>): Card => ({
	id: 'c1',
	prompt: 'Q?',
	tags: [],
	parentId: null,
	answers: [],
	answerId: null,
	intervalDays: 0,
	stability: 0,
	difficulty: 5,
	reps: 0,
	lapses: 0,
	state: 0,
	dueAt: now,
	lastReviewedAt: null,
	missDays: 0,
	lastMissedAt: null,
	retired: 0,
	key: false,
	createdAt: now,
	...changes
});

describe('availableAt', () => {
	const miss = (at: number) => ({ id: `a${at}`, text: 'x', at, recalled: false });

	it('holds a new card back for the cooldown', () => {
		expect(availableAt(card({}))).toBe(now + 5 * minute);
	});

	it('holds a missed card back from when it was missed', () => {
		const missedAt = now + 30 * minute;
		const missed = card({ lastReviewedAt: missedAt, dueAt: missedAt, answers: [miss(missedAt)] });
		expect(availableAt(missed)).toBe(missedAt + 5 * minute);
	});

	it('waits longer after each miss that day', () => {
		const times = [now, now + 10 * minute, now + 30 * minute, now + 80 * minute];
		const after = (n: number) => {
			const at = times[n - 1];
			return availableAt(
				card({ lastReviewedAt: at, dueAt: at, answers: times.slice(0, n).map(miss) })
			);
		};
		expect(after(2)).toBe(times[1] + 15 * minute);
		expect(after(3)).toBe(times[2] + 45 * minute);
		expect(after(4)).toBe(times[3] + 45 * minute);
	});

	it('starts again from the shortest wait on a new day', () => {
		const yesterday = now - 24 * 60 * minute;
		const missed = card({
			lastReviewedAt: now,
			dueAt: now,
			answers: [miss(yesterday), miss(yesterday + minute), miss(now)]
		});
		expect(availableAt(missed)).toBe(now + 5 * minute);
	});

	it('shows how long a miss now would wait', () => {
		expect(missedCooldown(card({ answers: [miss(now)] }), now + minute)).toBe(15);
	});

	it('leaves scheduled cards at their due time', () => {
		expect(availableAt(card({ intervalDays: 3, lastReviewedAt: now - minute }))).toBe(now);
	});
});

describe('scheduler settings', () => {
	afterEach(() => configureScheduler(DEFAULT_SCHEDULER_SETTINGS, { persist: false }));

	const reviewed = () => {
		let next = card({ ...NEW_CARD_MEMORY, dueAt: now });
		let at = now;
		for (let i = 0; i < 4; i++) {
			next = { ...next, ...schedule(next, true, at), lastReviewedAt: at };
			at = next.dueAt + 12 * 60 * minute;
		}
		return { next, at };
	};

	it('gives shorter intervals for a higher target recall', () => {
		configureScheduler({ retention: 0.8 }, { persist: false });
		const { next: low, at } = reviewed();
		const lowInterval = schedule(low, true, at).intervalDays;
		configureScheduler({ retention: 0.95 }, { persist: false });
		const { next: high, at: highAt } = reviewed();
		expect(schedule(high, true, highAt).intervalDays).toBeLessThan(lowInterval);
	});

	it('never waits longer than the longest interval', () => {
		configureScheduler({ maximumInterval: 3 }, { persist: false });
		const { next, at } = reviewed();
		expect(schedule(next, true, at).intervalDays).toBeLessThanOrEqual(3);
	});

	it('keeps values in range', () => {
		expect(normalizeSchedulerSettings({ retention: 1.5, maximumInterval: 0 })).toEqual({
			retention: 0.97,
			maximumInterval: 1
		});
		expect(normalizeSchedulerSettings({})).toEqual(DEFAULT_SCHEDULER_SETTINGS);
	});
});

describe('gradeFor', () => {
	const fluent = { firstKeyMs: 1_500, longestPauseMs: 1_000, typed: 20, deleted: 0 };

	it('grades a miss Again and an untyped recall Good', () => {
		expect(gradeFor('Q?', false, fluent)).toBe(Rating.Again);
		expect(gradeFor('Q?', true)).toBe(Rating.Good);
	});

	it('grades a quick, fluent recall Easy', () => {
		expect(gradeFor('Q?', true, fluent)).toBe(Rating.Easy);
	});

	it('grades a slow start, a long pause or a rewrite Hard', () => {
		expect(gradeFor('Q?', true, { ...fluent, firstKeyMs: 20_000 })).toBe(Rating.Hard);
		expect(gradeFor('Q?', true, { ...fluent, longestPauseMs: 12_000 })).toBe(Rating.Hard);
		expect(gradeFor('Q?', true, { ...fluent, deleted: 10 })).toBe(Rating.Hard);
	});

	it('takes the time to read the prompt off the first key', () => {
		const long = 'x'.repeat(300);
		expect(gradeFor(long, true, { ...fluent, firstKeyMs: 20_000 })).toBe(Rating.Good);
	});

	it('puts an easy recall away longer than a hard one', () => {
		const at = now + 2 * 24 * 60 * minute;
		const seen = card({
			...schedule(card(NEW_CARD_MEMORY), true, now),
			lastReviewedAt: now
		});
		const easy = schedule(seen, true, at, fluent).intervalDays;
		const hard = schedule(seen, true, at, { ...fluent, firstKeyMs: 20_000 }).intervalDays;
		expect(easy).toBeGreaterThan(hard);
	});
});
