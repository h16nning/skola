// src/lib/core/types.ts

type BaseEvent = {
	id: string;
	at: number;
};

type CardBaseEvent = BaseEvent & {
	cardId: string;
};

type CardCreatedEvent = CardBaseEvent & {
	type: 'card_created';
	prompt: string;
	answer: string | null;
	tags: string[];
	parentId: string | null;
};

// How the answer was typed, from the card coming up to its reveal; see gradeFor.
export type Effort = {
	firstKeyMs: number;
	longestPauseMs: number;
	typed: number;
	deleted: number;
};

type CardReviewedEvent = CardBaseEvent & {
	type: 'card_reviewed';
	answer: string;
	recalled: boolean;
	effort?: Effort;
};

type AnswerChosenEvent = CardBaseEvent & {
	type: 'answer_chosen';
	answerId: string;
};

// Rewrites the text of an answer, the card's own once it is the chosen one.
type AnswerEditedEvent = CardBaseEvent & {
	type: 'answer_edited';
	answerId: string;
	text: string;
};

type MistakeNotedEvent = CardBaseEvent & {
	type: 'mistake_noted';
	answerId: string;
	note: string;
};

// Takes back a review, or a skip, as if it never happened, with the note and choice made
// on a review's answer.
type ReviewUndoneEvent = CardBaseEvent & {
	type: 'review_undone';
	reviewId: string;
};

type CardEditedEvent = CardBaseEvent & {
	type: 'card_edited';
	prompt?: string;
	tags?: string[];
	retired?: boolean;
	// Puts the card off until the next study day without touching its memory. Kept on
	// card_edited so that versions without skipping ignore it rather than fail to fold.
	skipped?: true;
	// A key card is one you must know: it aims for higher recall; see focusDue.
	key?: boolean;
};

// Settings that follow the learner to every device. They travel in the event log under this
// reserved card id, so the server and older versions pass them along like any other event;
// a fold of this id finds no card_created and yields no card.
export const SETTINGS_ID = 'settings';

export type SyncedSettings = {
	// The chance of recall FSRS aims for when a card comes due, from 0.7 to 0.97.
	retention: number;
	// The longest a card may wait between reviews, in days.
	maximumInterval: number;
};

// Carries only what changed; for each setting, the latest change wins.
type SettingsChangedEvent = BaseEvent & {
	type: 'settings_changed';
	cardId: typeof SETTINGS_ID;
	settings: Partial<SyncedSettings>;
};

// Exams travel in the log the same way, under their own reserved id. An exam belongs to a
// tag: every card with that tag, or one nested under it, is learned for it.
export const EXAMS_ID = 'exams';

export type Exam = {
	tag: string;
	name: string;
	// The day of the exam, as YYYY-MM-DD in local time.
	date: string;
};

// Sets the exam for a tag, or removes it with a null date; the latest change wins.
type ExamSetEvent = BaseEvent & {
	type: 'exam_set';
	cardId: typeof EXAMS_ID;
	tag: string;
	name: string;
	date: string | null;
};

// What the model found for the tags of cards travels in the log too, under its own reserved
// id, so a suggestion made on one device is seen on all, and a dismissal holds everywhere.
export const SUGGESTIONS_ID = 'suggestions';

export type TagGuess = { cardId: string; tags: string[] };

// A pass of the model over cards: for each card it looked at, the tags it already had found to
// fit, none for most. A card named here is not looked at again; the latest pass over it wins.
type TagsSuggestedEvent = BaseEvent & {
	type: 'tags_suggested';
	cardId: typeof SUGGESTIONS_ID;
	judged: TagGuess[];
};

// Tags the learner turned down for cards. They are never suggested for those cards again.
type TagsDismissedEvent = BaseEvent & {
	type: 'tags_dismissed';
	cardId: typeof SUGGESTIONS_ID;
	dismissed: TagGuess[];
};

export type CardEvent =
	| CardCreatedEvent
	| CardReviewedEvent
	| AnswerChosenEvent
	| AnswerEditedEvent
	| MistakeNotedEvent
	| CardEditedEvent
	| ReviewUndoneEvent
	| SettingsChangedEvent
	| ExamSetEvent
	| TagsSuggestedEvent
	| TagsDismissedEvent;

export type Answer = {
	id: string;
	text: string;
	at: number;
	// Whether the card was recalled with this answer; missing on cards folded before it was kept.
	recalled?: boolean;
	mistake?: string;
};

export type Card = {
	id: string;
	prompt: string;
	tags: string[];
	parentId: string | null;
	answers: Answer[];
	answerId: string | null;
	intervalDays: number;
	// FSRS memory state, worked out again from the reviews whenever the card is folded.
	stability: number; // days until recall drops to 90%
	difficulty: number; // 1 (easy) to 10 (hard); 0 before the first review
	reps: number;
	lapses: number;
	state: number; // ts-fsrs State: 0 new, 1 learning, 2 review, 3 relearning
	dueAt: number;
	lastReviewedAt: number | null;
	// Study days with a miss since the card was last reworded; see isStruggling.
	missDays: number;
	lastMissedAt: number | null;
	retired: 0 | 1; // IndexedDB can't index boolean values
	key: boolean;
	createdAt: number;
};
