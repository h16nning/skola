import { hasVoice } from '../markdown';
import { focusDue } from './exams';
import { NEW_CARD_MEMORY, schedule } from './scheduler';
import { atStartOfStudyDay } from './time';
import type { Card, CardEvent, Exam, SyncedSettings } from './types';

// Missing a card on this many study days says more about the card than about memory:
// it is unclear, too big, or easy to confuse, and practice alone won't fix it.
export const STRUGGLING_MISS_DAYS = 3;

export function isStruggling(card: Card) {
	return card.missDays >= STRUGGLING_MISS_DAYS;
}

// A miss counts once per study day, however often the card comes back that day.
function afterMiss(card: Card, at: number) {
	const sameDay =
		card.lastMissedAt !== null && atStartOfStudyDay(card.lastMissedAt) === atStartOfStudyDay(at);
	return { missDays: sameDay ? card.missDays : card.missDays + 1, lastMissedAt: at };
}

// Rewording the card gives it a fresh start.
const REWORDED = { missDays: 0, lastMissedAt: null } satisfies Partial<Card>;

// The due date FSRS gave the card's last review, before any key or exam moved it.
function fsrsDue(card: Card) {
	if (card.lastReviewedAt === null || card.intervalDays === 0) return card.dueAt;
	return atStartOfStudyDay(card.lastReviewedAt, card.intervalDays);
}

// `exams` are those in the log now: adding or moving one folds every card again.
export function applyEvent(
	card: Card | undefined,
	event: CardEvent,
	exams: readonly Exam[] = []
): Card {
	if (event.type === 'card_created') {
		const hasAnswer = event.answer !== null;
		return {
			id: event.cardId,
			prompt: event.prompt,
			tags: event.tags,
			parentId: event.parentId,
			answers: hasAnswer ? [{ id: event.id, text: event.answer!, at: event.at }] : [],
			answerId: hasAnswer ? event.id : null,
			intervalDays: 0,
			...NEW_CARD_MEMORY,
			dueAt: event.at,
			lastReviewedAt: null,
			...REWORDED,
			retired: 0,
			key: false,
			createdAt: event.at
		};
	}

	if (!card) throw new Error(`Card ${event.cardId} not found`);

	switch (event.type) {
		case 'card_reviewed': {
			// A voice answer is never the card's own: the card's answer stays text.
			const isFirstAnswer =
				card.answerId === null && event.answer !== '' && !hasVoice(event.answer);
			const next: Card = {
				...card,
				...schedule(card, event.recalled, event.at, event.effort),
				answers: [
					...card.answers,
					{ id: event.id, text: event.answer, at: event.at, recalled: event.recalled }
				],
				answerId: isFirstAnswer ? event.id : card.answerId,
				lastReviewedAt: event.at,
				...(event.recalled ? {} : afterMiss(card, event.at))
			};
			return { ...next, dueAt: focusDue(next, exams) };
		}
		case 'answer_chosen':
			return {
				...card,
				answerId: event.answerId,
				...(event.answerId !== card.answerId ? REWORDED : {})
			};

		case 'answer_edited':
			return {
				...card,
				answers: card.answers.map((a) => (a.id === event.answerId ? { ...a, text: event.text } : a))
			};

		case 'mistake_noted':
			return {
				...card,
				answers: card.answers.map((a) =>
					a.id === event.answerId ? { ...a, mistake: event.note } : a
				)
			};

		case 'card_edited': {
			const retired = event.retired ?? card.retired === 1;
			const reworded = event.prompt !== undefined && event.prompt !== card.prompt;
			const next: Card = {
				...card,
				...(reworded ? REWORDED : {}),
				prompt: event.prompt ?? card.prompt,
				tags: event.tags ?? card.tags,
				retired: retired ? 1 : 0,
				key: event.key ?? card.key
			};
			// New tags or a key mark can bring the card's exams, or its higher aim, in or out.
			if (event.tags !== undefined || event.key !== undefined)
				next.dueAt = focusDue({ ...next, dueAt: fsrsDue(next) }, exams);
			return {
				...next,
				...(event.skipped ? { dueAt: Math.max(card.dueAt, atStartOfStudyDay(event.at, 1)) } : {})
			};
		}

		// foldEvents drops the undone review before folding; on its own it changes nothing.
		case 'review_undone':
			return card;

		// Kept under SETTINGS_ID, EXAMS_ID and SUGGESTIONS_ID, which never hold a card; see
		// foldSettings, foldExams and foldSuggestions.
		case 'settings_changed':
		case 'exam_set':
		case 'tags_suggested':
		case 'tags_dismissed':
			return card;
	}
}

// Every device must fold the same events in the same order, whatever order they arrived in.
// Creation goes first even if another device's clock put a later event before it.
const rank = (event: CardEvent) => (event.type === 'card_created' ? 0 : 1);
const byFoldOrder = (a: CardEvent, b: CardEvent) =>
	rank(a) - rank(b) || a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// An undone review or skip is left out with everything that refers to its answer, wherever the
// undo falls in the order, so the schedule is worked out again as if it never happened.
function withoutUndone(events: CardEvent[]) {
	const undone = new Set(events.flatMap((e) => (e.type === 'review_undone' ? [e.reviewId] : [])));
	if (!undone.size) return events;
	return events.filter((e) => {
		if (e.type === 'card_reviewed') return !undone.has(e.id);
		if (e.type === 'card_edited' && e.skipped) return !undone.has(e.id);
		if (e.type === 'mistake_noted' || e.type === 'answer_chosen' || e.type === 'answer_edited')
			return !undone.has(e.answerId);
		return true;
	});
}

// Returns undefined while the card's card_created event hasn't arrived yet.
export function foldEvents(events: CardEvent[], exams: readonly Exam[] = []): Card | undefined {
	const sorted = withoutUndone(events).sort(byFoldOrder);
	if (sorted[0]?.type !== 'card_created') return undefined;
	return sorted.reduce<Card | undefined>(
		(card, event) => applyEvent(card, event, exams),
		undefined
	);
}

// The settings as the changes in the log leave them, in the same order on every device.
export function foldSettings(events: CardEvent[]): Partial<SyncedSettings> {
	const settings: Partial<SyncedSettings> = {};
	for (const event of [...events].sort(byFoldOrder))
		if (event.type === 'settings_changed') Object.assign(settings, event.settings);
	return settings;
}

// The exams as the changes in the log leave them, soonest first.
export function foldExams(events: CardEvent[]): Exam[] {
	const byTag = new Map<string, Exam | null>();
	for (const event of [...events].sort(byFoldOrder))
		if (event.type === 'exam_set')
			byTag.set(
				event.tag,
				event.date ? { tag: event.tag, name: event.name, date: event.date } : null
			);
	return [...byTag.values()]
		.filter((exam) => exam !== null)
		.sort((a, b) => a.date.localeCompare(b.date) || a.tag.localeCompare(b.tag));
}

export type Suggestions = {
	// Cards the model has looked at.
	judged: Set<string>;
	// The tags it found for each, as of its latest pass.
	suggested: Map<string, string[]>;
	// The tags turned down for each card, which stay turned down.
	dismissed: Map<string, Set<string>>;
};

// The suggestions as the log leaves them, the same on every device. A dismissal holds whatever
// its order against a suggestion, so a device that suggests late can't bring a tag back.
export function foldSuggestions(events: CardEvent[]): Suggestions {
	const result: Suggestions = { judged: new Set(), suggested: new Map(), dismissed: new Map() };
	for (const event of [...events].sort(byFoldOrder)) {
		if (event.type === 'tags_suggested')
			for (const { cardId, tags } of event.judged) {
				result.judged.add(cardId);
				result.suggested.set(cardId, tags);
			}
		else if (event.type === 'tags_dismissed')
			for (const { cardId, tags } of event.dismissed)
				result.dismissed.set(cardId, new Set([...(result.dismissed.get(cardId) ?? []), ...tags]));
	}
	return result;
}

// Skipping only means something for a card that would otherwise come up today.
export function isDueToday(card: Pick<Card, 'retired' | 'dueAt'>, now = Date.now()) {
	return !card.retired && card.dueAt < atStartOfStudyDay(now, 1);
}

export function getChosenAnswer(card: Card) {
	return card.answers.find((a) => a.id === card.answerId);
}

export function lastMistake(card: Card) {
	return card.answers.findLast((a) => a.mistake)?.mistake;
}
