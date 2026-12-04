import { afterEach, describe, expect, it } from 'vitest';
import {
	availableAt,
	configureScheduler,
	DEFAULT_SCHEDULER_SETTINGS,
	NEW_CARD_MEMORY,
	normalizeSchedulerSettings,
	schedule
} from './scheduler';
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
	it('holds a new card back for the cooldown', () => {
		expect(availableAt(card({}), 5)).toBe(now + 5 * minute);
	});

	it('holds a missed card back from when it was missed', () => {
		const missedAt = now + 30 * minute;
		expect(availableAt(card({ lastReviewedAt: missedAt, dueAt: missedAt }), 5)).toBe(
			missedAt + 5 * minute
		);
	});

	it('leaves scheduled cards at their due time', () => {
		expect(availableAt(card({ intervalDays: 3, lastReviewedAt: now - minute }), 5)).toBe(now);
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
