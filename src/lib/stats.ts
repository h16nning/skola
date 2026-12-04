import { isStruggling } from './core/project';
import { atStartOfStudyDay } from './core/time';
import type { Card, CardEvent } from './core/types';

// A card counts as well known once FSRS expects it to be remembered for three weeks.
export const MATURE_DAYS = 21;
// The heatmap shows this many full weeks before the current one.
export const CALENDAR_WEEKS = 52;
export const FORECAST_DAYS = 7;

export type DayCount = { day: number; reviews: number; recalled: number };

export type Stats = {
	today: { reviews: number; recalled: number; added: number };
	streak: number;
	// Study days from the Monday CALENDAR_WEEKS weeks ago through today, oldest first.
	calendar: DayCount[];
	// Reviewed cards falling due on each of the next FORECAST_DAYS study days, tomorrow first.
	forecast: number[];
	total: { reviews: number; recalled: number; studyDays: number };
	cards: {
		active: number;
		new: number;
		learning: number;
		mature: number;
		struggling: number;
		retired: number;
	};
	upcoming: { tomorrow: number; week: number };
};

type Review = { at: number; recalled: boolean };

// Reviews as they stand: an undone review never happened.
function reviewsOf(events: CardEvent[]): Review[] {
	const undone = new Set(
		events.flatMap((event) => (event.type === 'review_undone' ? [event.reviewId] : []))
	);
	return events.flatMap((event) =>
		event.type === 'card_reviewed' && !undone.has(event.id)
			? [{ at: event.at, recalled: event.recalled }]
			: []
	);
}

export function computeStats(events: CardEvent[], cards: Card[], now = Date.now()): Stats {
	const today = atStartOfStudyDay(now);
	const reviews = reviewsOf(events);

	const byDay = new Map<number, DayCount>();
	for (const review of reviews) {
		const day = atStartOfStudyDay(review.at);
		const count = byDay.get(day) ?? { day, reviews: 0, recalled: 0 };
		count.reviews++;
		if (review.recalled) count.recalled++;
		byDay.set(day, count);
	}
	const on = (day: number) => byDay.get(day) ?? { day, reviews: 0, recalled: 0 };

	// Weeks start on Monday so the heatmap's rows line up with weekdays.
	const weekday = (new Date(today).getDay() + 6) % 7;
	const calendarDays = CALENDAR_WEEKS * 7 + weekday + 1;
	const calendar = Array.from({ length: calendarDays }, (_, i) =>
		on(atStartOfStudyDay(now, i - calendarDays + 1))
	);

	// A day without reviews breaks the streak, but today isn't over yet.
	let streak = 0;
	for (let back = byDay.has(today) ? 0 : 1; byDay.has(atStartOfStudyDay(now, -back)); back++)
		streak++;

	const active = cards.filter((card) => !card.retired);
	const reviewed = active.filter((card) => card.lastReviewedAt !== null);
	const mature = reviewed.filter((card) => card.stability >= MATURE_DAYS).length;
	const tomorrow = atStartOfStudyDay(now, 1);
	const forecast = Array.from({ length: FORECAST_DAYS }, (_, i) => {
		const from = atStartOfStudyDay(now, i + 1);
		const to = atStartOfStudyDay(now, i + 2);
		return reviewed.filter((card) => card.dueAt >= from && card.dueAt < to).length;
	});

	return {
		today: {
			...on(today),
			added: cards.filter((card) => card.createdAt >= today).length
		},
		streak,
		calendar,
		forecast,
		total: {
			reviews: reviews.length,
			recalled: reviews.filter((review) => review.recalled).length,
			studyDays: byDay.size
		},
		cards: {
			active: active.length,
			new: active.length - reviewed.length,
			learning: reviewed.length - mature,
			mature,
			struggling: active.filter(isStruggling).length,
			retired: cards.length - active.length
		},
		upcoming: {
			tomorrow: reviewed.filter(
				(card) => card.dueAt >= tomorrow && card.dueAt < atStartOfStudyDay(now, 2)
			).length,
			week: reviewed.filter(
				(card) => card.dueAt >= tomorrow && card.dueAt < atStartOfStudyDay(now, 8)
			).length
		}
	};
}
