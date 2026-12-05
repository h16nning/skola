import { atStartOfStudyDay } from './core/time';
import { retrievability } from './core/scheduler';
import { examDay } from './core/exams';
import type { Card, Exam } from './core/types';

const DAY = 24 * 60 * 60 * 1000;

// Rounded because a day can be 23 or 25 hours long around DST changes.
function daysUntilDue(card: Card, now: number) {
	return Math.round((card.dueAt - atStartOfStudyDay(now)) / DAY);
}

export function dueLabel(card: Card, now = Date.now()) {
	if (card.retired) return 'retired';
	if (card.lastReviewedAt === null) return 'new';
	const days = daysUntilDue(card, now);
	if (days <= 0) return 'due today';
	if (days === 1) return 'due tomorrow';
	return `due in ${days} days`;
}

export const DUE_GROUPS = ['Today', 'New', 'Tomorrow', 'Later', 'Retired'] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];

export function dueGroup(card: Card, now = Date.now()): DueGroup {
	if (card.retired) return 'Retired';
	if (card.lastReviewedAt === null) return 'New';
	const days = daysUntilDue(card, now);
	if (days <= 0) return 'Today';
	return days === 1 ? 'Tomorrow' : 'Later';
}

// Cards in display order: by group, soonest due first; new and retired cards keep their order.
export function groupByDue(cards: Card[], now = Date.now()) {
	const groups = new Map<DueGroup, Card[]>(DUE_GROUPS.map((group) => [group, []]));
	for (const card of cards) groups.get(dueGroup(card, now))!.push(card);
	for (const group of ['Today', 'Tomorrow', 'Later'] as const) {
		groups.get(group)!.sort((a, b) => a.dueAt - b.dueAt);
	}
	return [...groups].filter(([, list]) => list.length);
}

// An interval in days, as short as the review buttons need: today, 3 days, 4 mo, 1.5 y.
export function formatInterval(days: number) {
	if (days <= 0) return 'today';
	if (days === 1) return '1 day';
	if (days < 31) return `${days} days`;
	if (days < 365) return `${Math.round(days / 30.4)} mo`;
	return `${Math.round((days / 365) * 10) / 10} y`;
}

export function formatDate(at: number) {
	return new Date(at).toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

export function formatDateTime(at: number) {
	return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// How the card list can be ordered. Each runs the way you'd most often want first:
// the hardest, weakest-remembered or most-missed cards at the top.
export const CARD_SORTS = {
	due: 'Due Date',
	difficulty: 'Difficulty',
	stability: 'Stability',
	retrievability: 'Recall',
	lapses: 'Lapses',
	reps: 'Reviews',
	reviewed: 'Last Reviewed',
	created: 'Date Added',
	prompt: 'Prompt'
} as const;
export type CardSort = keyof typeof CARD_SORTS;

const prompts = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Recall drifts down by the minute, so it is worked out once per sort, at `now`.
function compare(sort: Exclude<CardSort, 'due'>, now: number): (a: Card, b: Card) => number {
	if (sort !== 'retrievability') return byField[sort];
	const recall = new Map<Card, number>();
	const of = (card: Card) => {
		if (!recall.has(card)) recall.set(card, retrievability(card, now) ?? 1);
		return recall.get(card)!;
	};
	return (a, b) => of(a) - of(b);
}

const byField: Record<Exclude<CardSort, 'due' | 'retrievability'>, (a: Card, b: Card) => number> = {
	difficulty: (a, b) => b.difficulty - a.difficulty,
	stability: (a, b) => a.stability - b.stability,
	lapses: (a, b) => b.lapses - a.lapses,
	reps: (a, b) => b.reps - a.reps,
	reviewed: (a, b) => (b.lastReviewedAt ?? 0) - (a.lastReviewedAt ?? 0),
	created: (a, b) => b.createdAt - a.createdAt,
	prompt: (a, b) => prompts.compare(a.prompt, b.prompt)
};

// FSRS knows nothing about a card before its first review, so these leave new cards
// out of the order and list them after the rest.
const needsReview = new Set<CardSort>(['difficulty', 'stability', 'retrievability', 'reviewed']);

// Cards in groups to show under their headings. By due date they're grouped as in
// review; any other order is one list (null: no heading), with retired cards after it.
export function arrangeCards(
	cards: Card[],
	sort: CardSort = 'due',
	reverse = false,
	now = Date.now()
): [DueGroup | null, Card[]][] {
	const groups: [DueGroup | null, Card[]][] =
		sort === 'due'
			? groupByDue(cards, now)
			: ([null, 'New', 'Retired'] as const)
					.map((group): [DueGroup | null, Card[]] => [
						group,
						cards.filter((card) =>
							card.retired
								? group === 'Retired'
								: needsReview.has(sort) && card.lastReviewedAt === null
									? group === 'New'
									: group === null
						)
					])
					.filter(([, list]) => list.length);
	if (sort !== 'due') {
		// Ties keep the order they came in: newest first.
		for (const [, list] of groups) list.sort(compare(sort, now));
	}
	if (reverse) for (const [, list] of groups) list.reverse();
	return groups;
}

// The value a card is sorted by, shown beside it; nothing where the order speaks for itself.
export function sortDetail(card: Card, sort: CardSort, now = Date.now()) {
	if (card.retired || (needsReview.has(sort) && card.lastReviewedAt === null)) return '';
	switch (sort) {
		case 'difficulty':
			return `difficulty ${card.difficulty.toFixed(1)}`;
		case 'stability':
			return `stable ${formatInterval(Math.round(card.stability))}`;
		case 'retrievability':
			return `recall ${formatPercent(retrievability(card, now) ?? 1)}`;
		case 'lapses':
			return card.lapses === 1 ? '1 lapse' : `${card.lapses} lapses`;
		case 'reps':
			return card.reps === 1 ? '1 review' : `${card.reps} reviews`;
		case 'reviewed':
			return formatDate(card.lastReviewedAt!);
		case 'created':
			return formatDate(card.createdAt);
		default:
			return '';
	}
}

// Recall as a whole percentage, never rounded up to a certain 100%.
export function formatPercent(fraction: number) {
	return `${Math.min(99, Math.round(fraction * 100))}%`;
}

// How far off an exam is: today, tomorrow, in 10 days.
export function examCountdown(exam: Pick<Exam, 'date'>, now = Date.now()) {
	const days = Math.round((examDay(exam) - atStartOfStudyDay(now)) / DAY);
	return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

// A size in bytes for people: "480 KB", "12.3 MB".
export function formatBytes(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	const units = ['KB', 'MB', 'GB', 'TB'];
	let value = bytes / 1024;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return `${value >= 100 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
