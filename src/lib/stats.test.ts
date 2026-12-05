import { describe, expect, it } from 'vitest';
import { foldEvents } from './core/project';
import type { CardEvent } from './core/types';
import { CALENDAR_WEEKS, computeStats } from './stats';

const nov = (day: number, hour = 12) => new Date(2026, 10, day, hour).getTime();

let n = 0;
const id = () => `e${String(++n).padStart(4, '0')}`;

const created = (cardId: string, at: number): CardEvent => ({
	id: id(),
	cardId,
	at,
	type: 'card_created',
	prompt: 'Q?',
	answer: 'A',
	tags: [],
	parentId: null
});

const reviewed = (cardId: string, at: number, recalled = true): CardEvent => ({
	id: id(),
	cardId,
	at,
	type: 'card_reviewed',
	answer: 'A',
	recalled
});

function stats(events: CardEvent[], now: number) {
	const ids = [...new Set(events.map((event) => event.cardId))];
	const cards = ids.map((cardId) => foldEvents(events.filter((e) => e.cardId === cardId))!);
	return computeStats(events, cards, now);
}

describe('stats', () => {
	it('counts today’s reviews and recall', () => {
		const events = [
			created('a', nov(10)),
			reviewed('a', nov(10, 13), false),
			reviewed('a', nov(10, 14))
		];
		const s = stats(events, nov(10, 20));
		expect(s.today).toEqual({
			day: expect.any(Number) as number,
			reviews: 2,
			recalled: 1,
			added: 1
		});
		expect(s.total.reviews).toBe(2);
		// 10 Nov 2026 is a Tuesday: the calendar starts on a Monday and ends today.
		expect(s.calendar).toHaveLength(CALENDAR_WEEKS * 7 + 2);
		expect(new Date(s.calendar[0].day).getDay()).toBe(1);
		expect(s.calendar.at(-1)!.reviews).toBe(2);
	});

	it('leaves out undone reviews', () => {
		const review = reviewed('a', nov(10, 13));
		const events: CardEvent[] = [
			created('a', nov(10)),
			review,
			{ id: id(), cardId: 'a', at: nov(10, 14), type: 'review_undone', reviewId: review.id }
		];
		expect(stats(events, nov(10, 20)).total.reviews).toBe(0);
	});

	it('counts the streak up to yesterday while today has no reviews yet', () => {
		const events = [
			created('a', nov(5)),
			reviewed('a', nov(6)),
			reviewed('a', nov(8)),
			reviewed('a', nov(9)),
			// Before 4 am still counts as the 9th.
			reviewed('a', nov(10, 2))
		];
		expect(stats(events, nov(10, 12)).streak).toBe(2);
		expect(stats([...events, reviewed('a', nov(10, 13))], nov(10, 14)).streak).toBe(3);
		expect(stats(events, nov(12)).streak).toBe(0);
	});

	it('forecasts reviews due on each of the coming days', () => {
		const s = stats([created('a', nov(10)), reviewed('a', nov(10, 13))], nov(10, 20));
		expect(s.forecast).toHaveLength(7);
		expect(s.forecast.reduce((sum, n) => sum + n, 0)).toBe(s.upcoming.week);
	});
});
