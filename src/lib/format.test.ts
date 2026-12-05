import { describe, expect, it } from 'vitest';
import { atStartOfStudyDay } from './core/time';
import type { Card } from './core/types';
import {
	arrangeCards,
	dueGroup,
	dueLabel,
	formatBytes,
	formatInterval,
	groupByDue,
	sortDetail
} from './format';

const now = new Date(2026, 10, 10, 12).getTime();
const card = (changes: Partial<Card>): Card => ({
	id: 'c1',
	prompt: 'Q?',
	tags: [],
	parentId: null,
	answers: [],
	answerId: null,
	intervalDays: 1,
	stability: 0,
	difficulty: 5,
	reps: 0,
	lapses: 0,
	state: 0,
	dueAt: now,
	lastReviewedAt: now,
	missDays: 0,
	lastMissedAt: null,
	retired: 0,
	key: false,
	createdAt: now,
	...changes
});

describe('dueLabel', () => {
	it('names new and retired cards', () => {
		expect(dueLabel(card({ lastReviewedAt: null }), now)).toBe('new');
		expect(dueLabel(card({ retired: 1 }), now)).toBe('retired');
	});

	it('counts study days until due', () => {
		expect(dueLabel(card({ dueAt: atStartOfStudyDay(now) }), now)).toBe('due today');
		expect(dueLabel(card({ dueAt: atStartOfStudyDay(now, 1) }), now)).toBe('due tomorrow');
		expect(dueLabel(card({ dueAt: atStartOfStudyDay(now, 8) }), now)).toBe('due in 8 days');
	});
});

describe('groupByDue', () => {
	it('groups in a fixed order, soonest due first', () => {
		const day = 24 * 60 * 60 * 1000;
		const start = atStartOfStudyDay(now);
		const cards = [
			card({ id: 'later', dueAt: start + 5 * day }),
			card({ id: 'new', lastReviewedAt: null }),
			card({ id: 'retired', retired: 1 }),
			card({ id: 'soon', dueAt: start + 2 * day }),
			card({ id: 'today', dueAt: start - day }),
			card({ id: 'tomorrow', dueAt: start + day })
		];
		expect(dueGroup(cards[0], now)).toBe('Later');
		expect(groupByDue(cards, now).map(([group, list]) => [group, list.map((c) => c.id)])).toEqual([
			['Today', ['today']],
			['New', ['new']],
			['Tomorrow', ['tomorrow']],
			['Later', ['soon', 'later']],
			['Retired', ['retired']]
		]);
	});
});

describe('arrangeCards', () => {
	const ids = (groups: ReturnType<typeof arrangeCards>) =>
		groups.map(([group, list]) => [group, list.map((c) => c.id)]);
	const cards = [
		card({ id: 'easy', difficulty: 2, stability: 30, lapses: 0 }),
		card({ id: 'new', lastReviewedAt: null, difficulty: 0, stability: 0 }),
		card({ id: 'hard', difficulty: 8, stability: 2, lapses: 3 }),
		card({ id: 'retired', retired: 1, difficulty: 9 })
	];

	it('puts the hardest first, with new and retired cards after', () => {
		expect(ids(arrangeCards(cards, 'difficulty', false, now))).toEqual([
			[null, ['hard', 'easy']],
			['New', ['new']],
			['Retired', ['retired']]
		]);
	});

	it('reverses within each group', () => {
		expect(ids(arrangeCards(cards, 'stability', true, now))[0]).toEqual([null, ['easy', 'hard']]);
	});

	it('keeps new cards in the list where their count means something', () => {
		expect(ids(arrangeCards(cards, 'lapses', false, now))).toEqual([
			[null, ['hard', 'easy', 'new']],
			['Retired', ['retired']]
		]);
	});

	it('puts the cards least likely to be recalled first', () => {
		const day = 24 * 60 * 60 * 1000;
		const recent = card({ id: 'recent', lastReviewedAt: now - day, stability: 10, state: 2 });
		const old = card({ id: 'old', lastReviewedAt: now - 20 * day, stability: 10, state: 2 });
		expect(ids(arrangeCards([recent, old], 'retrievability', false, now))).toEqual([
			[null, ['old', 'recent']]
		]);
		expect(sortDetail(recent, 'retrievability', now)).toMatch(/^recall \d+%$/);
	});

	it('shows the value it sorts by', () => {
		expect(sortDetail(cards[2], 'difficulty')).toBe('difficulty 8.0');
		expect(sortDetail(cards[2], 'lapses')).toBe('3 lapses');
		expect(sortDetail(cards[1], 'difficulty')).toBe('');
	});
});

describe('formatInterval', () => {
	it('shortens longer intervals to months and years', () => {
		expect(formatInterval(0)).toBe('today');
		expect(formatInterval(1)).toBe('1 day');
		expect(formatInterval(12)).toBe('12 days');
		expect(formatInterval(61)).toBe('2 mo');
		expect(formatInterval(550)).toBe('1.5 y');
	});
});

describe('formatBytes', () => {
	it('says sizes the way a person reads them', () => {
		expect(formatBytes(0)).toBe('0 B');
		expect(formatBytes(480 * 1024)).toBe('480 KB');
		expect(formatBytes(12.34 * 1024 * 1024)).toBe('12.3 MB');
		expect(formatBytes(500 * 1024 * 1024)).toBe('500 MB');
		expect(formatBytes(3 * 1024 ** 3)).toBe('3 GB');
	});
});
