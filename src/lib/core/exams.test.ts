import { describe, expect, it } from 'vitest';
import { EXAM_RAMP_DAYS, examDay, focusDue, upcomingExams } from './exams';
import { applyEvent, foldEvents, foldExams } from './project';
import { atStartOfStudyDay } from './time';
import { EXAMS_ID, type Card, type CardEvent, type Exam } from './types';

const DAY = 24 * 60 * 60 * 1000;
const at = (month: number, day: number) => new Date(2027, month - 1, day, 12).getTime();

let n = 0;
const nextId = () => `e${String(++n).padStart(4, '0')}`;

function created(tags: string[] = ['anatomie'], when = at(1, 1)): CardEvent {
	return {
		id: nextId(),
		cardId: 'c1',
		at: when,
		type: 'card_created',
		prompt: 'Q?',
		answer: 'A',
		tags,
		parentId: null
	};
}

const reviewed = (when: number, recalled = true): CardEvent => ({
	id: nextId(),
	cardId: 'c1',
	at: when,
	type: 'card_reviewed',
	answer: 'A',
	recalled
});

const exam: Exam = { tag: 'anatomie', name: 'Semesterabschlussklausur', date: '2027-02-12' };

// A card recalled on several days, so FSRS puts it away for weeks.
function wellKnown(exams: Exam[] = [], tags?: string[]) {
	const events = [created(tags), reviewed(at(1, 1)), reviewed(at(1, 4)), reviewed(at(1, 12))];
	return foldEvents(events, exams)!;
}

describe('foldExams', () => {
	const set = (tag: string, date: string | null, when: number): CardEvent => ({
		id: nextId(),
		cardId: EXAMS_ID,
		at: when,
		type: 'exam_set',
		tag,
		name: tag,
		date
	});

	it('keeps the latest change for each tag, soonest exam first', () => {
		const exams = foldExams([
			set('b', '2027-03-01', 3),
			set('a', '2027-05-01', 1),
			set('a', '2027-02-01', 2),
			set('c', '2027-01-01', 4),
			set('c', null, 5)
		]);
		expect(exams.map((e) => [e.tag, e.date])).toEqual([
			['a', '2027-02-01'],
			['b', '2027-03-01']
		]);
	});
});

describe('focusDue', () => {
	it('leaves a card without exams or key mark on its FSRS schedule', () => {
		const card = wellKnown();
		expect(focusDue(card, [])).toBe(card.dueAt);
	});

	it('brings a card back before its exam when FSRS would let it wait past it', () => {
		const plain = wellKnown();
		const card = wellKnown([exam]);
		expect(plain.dueAt).toBeGreaterThan(examDay(exam));
		expect(card.dueAt).toBeLessThan(examDay(exam));
		expect(card.dueAt).toBeGreaterThanOrEqual(atStartOfStudyDay(examDay(exam), -EXAM_RAMP_DAYS));
	});

	it('counts cards whose tag is nested under the exam tag', () => {
		const card = wellKnown([exam], ['anatomie/knochen']);
		expect(card.dueAt).toBeLessThan(examDay(exam));
	});

	it('shortens intervals in the weeks before the exam', () => {
		const plain = wellKnown();
		const card = wellKnown([{ ...exam, date: '2027-02-20' }]);
		const interval = (c: Card) => c.dueAt - c.lastReviewedAt!;
		expect(interval(card)).toBeLessThan(interval(plain));
	});

	it('ignores an exam that is already over', () => {
		const card = wellKnown([{ ...exam, date: '2027-01-05' }]);
		expect(card.dueAt).toBe(wellKnown().dueAt);
	});

	it('keeps a missed card due now', () => {
		const events = [created(), reviewed(at(1, 1)), reviewed(at(1, 5), false)];
		expect(foldEvents(events, [exam])!.dueAt).toBe(at(1, 5));
	});

	it('gives a key card a shorter interval, and takes it back when unmarked', () => {
		const card = wellKnown();
		const key = applyEvent(card, {
			id: nextId(),
			cardId: 'c1',
			at: at(1, 13),
			type: 'card_edited',
			key: true
		});
		expect(key.key).toBe(true);
		expect(key.dueAt).toBeLessThan(card.dueAt);

		const unmarked = applyEvent(key, {
			id: nextId(),
			cardId: 'c1',
			at: at(1, 14),
			type: 'card_edited',
			key: false
		});
		expect(unmarked.dueAt).toBe(card.dueAt);
	});

	it('moves the card when it gets the exam tag later', () => {
		const card = wellKnown([exam], []);
		const tagged = applyEvent(
			card,
			{ id: nextId(), cardId: 'c1', at: at(1, 13), type: 'card_edited', tags: ['anatomie'] },
			[exam]
		);
		expect(card.dueAt).toBeGreaterThan(examDay(exam));
		expect(tagged.dueAt).toBeLessThan(examDay(exam));
	});
});

describe('upcomingExams', () => {
	it('keeps exams from today on', () => {
		const exams = [exam, { ...exam, tag: 'x', date: '2027-01-01' }];
		expect(upcomingExams(exams, at(2, 12) - DAY / 4)).toEqual([exam]);
		expect(upcomingExams(exams, at(2, 13))).toEqual([]);
	});
});
