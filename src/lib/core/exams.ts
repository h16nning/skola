import { matchesTags } from '../tags';
import { focusInterval, schedule } from './scheduler';
import { atStartOfStudyDay } from './time';
import type { Card, Effort, Exam } from './types';

// In the last weeks before an exam its cards aim for FOCUS_RETENTION. Before then they keep
// their usual schedule, but a card that would otherwise wait past the exam comes back by the
// time these weeks start.
export const EXAM_RAMP_DAYS = 28;

// When the exam's study day starts; the date is local, like the study day.
export function examDay(exam: Pick<Exam, 'date'>) {
	const [year, month, day] = exam.date.split('-').map(Number);
	return atStartOfStudyDay(new Date(year, month - 1, day, 12).getTime());
}

export function examsFor(card: Pick<Card, 'tags'>, exams: readonly Exam[]) {
	return exams.filter((exam) => matchesTags(card.tags, [exam.tag]));
}

// Exams still ahead of `now`, soonest first.
export function upcomingExams(exams: readonly Exam[], now = Date.now()) {
	const today = atStartOfStudyDay(now);
	return exams.filter((exam) => examDay(exam) >= today).sort((a, b) => examDay(a) - examDay(b));
}

// When a recalled card comes back, given that it is a key card or has exams ahead. FSRS's due
// date stands for every other card, and for new and missed ones, which are due already.
export function focusDue(
	card: Pick<Card, 'tags' | 'key' | 'stability' | 'intervalDays' | 'dueAt' | 'lastReviewedAt'>,
	exams: readonly Exam[]
) {
	const at = card.lastReviewedAt;
	if (at === null || card.intervalDays === 0) return card.dueAt;
	const focused = atStartOfStudyDay(at, focusInterval(card.stability));

	let due = card.dueAt;
	if (card.key) due = Math.min(due, focused);
	for (const exam of examsFor(card, exams)) {
		const day = examDay(exam);
		// Past exams, and cards FSRS expects you to recall well on the day, are left alone.
		if (day <= at || focused >= day) continue;
		due = Math.min(due, Math.max(atStartOfStudyDay(day, -EXAM_RAMP_DAYS), focused));
	}
	return due;
}

const DAY = 24 * 60 * 60 * 1000;

// Days until the card would come back if recalled now, as the review's Got it button shows.
export function recalledInterval(card: Card, exams: readonly Exam[], now: number, effort?: Effort) {
	const next = { ...card, ...schedule(card, true, now, effort), lastReviewedAt: now };
	// Rounded because a day can be 23 or 25 hours long around DST changes.
	return Math.round((focusDue(next, exams) - atStartOfStudyDay(now)) / DAY);
}
