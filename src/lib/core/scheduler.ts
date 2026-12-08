import {
	fsrs,
	generatorParameters,
	Rating,
	State,
	type Card as FsrsCard,
	type Grade
} from 'ts-fsrs';
import type { Card, Effort, SyncedSettings } from './types';
import { atStartOfStudyDay } from './time';

// The learner's settings, synced with the cards (see SETTINGS_ID). This window keeps the
// last ones it applied in localStorage, so cards folded before the log is read already use them.
export type SchedulerSettings = SyncedSettings;

export const DEFAULT_SCHEDULER_SETTINGS: SchedulerSettings = {
	retention: 0.9,
	maximumInterval: 36500
};

export const RETENTION_RANGE = { min: 0.7, max: 0.97 } as const;
export const MAXIMUM_INTERVAL_RANGE = { min: 1, max: 36500 } as const;

const STORAGE_KEY = 'skola.scheduler';

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
	Math.min(max, Math.max(min, value));

export function normalizeSchedulerSettings(value: Partial<SchedulerSettings>): SchedulerSettings {
	const retention = Number(value.retention);
	const maximumInterval = Math.round(Number(value.maximumInterval));
	return {
		retention: Number.isFinite(retention)
			? Math.round(clamp(retention, RETENTION_RANGE) * 1000) / 1000
			: DEFAULT_SCHEDULER_SETTINGS.retention,
		maximumInterval: Number.isFinite(maximumInterval)
			? clamp(maximumInterval, MAXIMUM_INTERVAL_RANGE)
			: DEFAULT_SCHEDULER_SETTINGS.maximumInterval
	};
}

function loadSettings(): SchedulerSettings {
	if (typeof localStorage === 'undefined') return DEFAULT_SCHEDULER_SETTINGS;
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as unknown;
		if (saved && typeof saved === 'object') return normalizeSchedulerSettings(saved);
	} catch {
		// Fall back to the defaults below.
	}
	return DEFAULT_SCHEDULER_SETTINGS;
}

// No learning steps: the app brings missed cards back itself after the cooldown, and FSRS
// counts those same-day retries through its short-term stability. Fuzz stays off so every
// device folds the same events to the same schedule.
function createScheduler({ retention, maximumInterval }: SchedulerSettings) {
	return fsrs(
		generatorParameters({
			request_retention: retention,
			maximum_interval: maximumInterval,
			enable_fuzz: false,
			enable_short_term: true,
			learning_steps: [],
			relearning_steps: []
		})
	);
}

// Key cards, and cards with an exam coming up, aim for this recall unless settings ask for more.
export const FOCUS_RETENTION = 0.95;

let settings = loadSettings();
let scheduler = createScheduler(settings);
let focused = createFocused(settings);

function createFocused(settings: SchedulerSettings) {
	return createScheduler({ ...settings, retention: Math.max(settings.retention, FOCUS_RETENTION) });
}

// Days from a review until recall is expected to drop to FOCUS_RETENTION.
export function focusInterval(stability: number) {
	return Math.max(1, focused.next_interval(stability, 0));
}

export function schedulerSettings(): SchedulerSettings {
	return settings;
}

export const sameSchedulerSettings = (a: SchedulerSettings, b: SchedulerSettings) =>
	a.retention === b.retention && a.maximumInterval === b.maximumInterval;

// Applies new values to this window and keeps them for the next start. The caller folds
// the cards again (see refoldAllCards) so their due dates follow.
export function configureScheduler(next: Partial<SchedulerSettings>, { persist = true } = {}) {
	settings = normalizeSchedulerSettings({ ...settings, ...next });
	scheduler = createScheduler(settings);
	focused = createFocused(settings);
	if (persist && typeof localStorage !== 'undefined')
		localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
	return settings;
}

// The desktop settings window is a window of its own: the others pick up its change here.
if (typeof window !== 'undefined')
	window.addEventListener('storage', (event) => {
		if (event.key === STORAGE_KEY) configureScheduler(loadSettings(), { persist: false });
	});

export const NEW_CARD_MEMORY = {
	stability: 0,
	difficulty: 0,
	reps: 0,
	lapses: 0,
	state: State.New
} satisfies Partial<Card>;

function toFsrs(card: Card): FsrsCard {
	return {
		due: new Date(card.dueAt),
		stability: card.stability,
		difficulty: card.difficulty,
		elapsed_days: 0,
		scheduled_days: card.intervalDays,
		learning_steps: 0,
		reps: card.reps,
		lapses: card.lapses,
		state: card.state,
		last_review: card.lastReviewedAt === null ? undefined : new Date(card.lastReviewedAt)
	};
}

export type Schedule = Pick<
	Card,
	'intervalDays' | 'dueAt' | 'stability' | 'difficulty' | 'reps' | 'lapses' | 'state'
>;

const READING_MS_PER_CHAR = 50;
export const EFFORT = {
	easy: { thinkingMs: 2_000, pauseMs: 2_000, deleted: 1 },
	hard: { thinkingMs: 10_000, pauseMs: 6_000, deleted: 4 }
} as const;

export function gradeFor(prompt: string, recalled: boolean, effort?: Effort): Grade {
	if (!recalled) return Rating.Again;
	if (!effort) return Rating.Good;
	const thinkingMs = effort.firstKeyMs - prompt.length * READING_MS_PER_CHAR;
	const { easy, hard } = EFFORT;
	if (
		thinkingMs > hard.thinkingMs ||
		effort.longestPauseMs > hard.pauseMs ||
		(effort.deleted >= hard.deleted && effort.deleted * 3 >= effort.typed)
	)
		return Rating.Hard;
	if (
		thinkingMs < easy.thinkingMs &&
		effort.longestPauseMs < easy.pauseMs &&
		effort.deleted <= easy.deleted
	)
		return Rating.Easy;
	return Rating.Good;
}

// FSRS updates the card's memory; the interval is the number of days until recall is
// expected to drop to the target retention set in settings. A missed card drops back to interval 0 and
// stays due today until it is recalled.
export function schedule(card: Card, recalled: boolean, now: number, effort?: Effort): Schedule {
	const { card: next } = scheduler.next(
		toFsrs(card),
		new Date(now),
		gradeFor(card.prompt, recalled, effort)
	);
	const memory = {
		stability: next.stability,
		difficulty: next.difficulty,
		reps: next.reps,
		lapses: next.lapses,
		state: next.state
	};

	if (!recalled) return { ...memory, intervalDays: 0, dueAt: now };

	const intervalDays = Math.max(1, scheduler.next_interval(next.stability, 0));
	return { ...memory, intervalDays, dueAt: atStartOfStudyDay(now, intervalDays) };
}

// The chance of recalling the card right now, from 0 to 1, as FSRS models it; null
// before its first review.
export function retrievability(card: Card, now: number) {
	if (card.lastReviewedAt === null) return null;
	return scheduler.get_retrievability(toFsrs(card), new Date(now), false);
}

// How long a new or missed card waits before it comes up again the same day. Each miss
// that day waits longer: a few minutes adds little to memory.
export const COOLDOWN_MINUTES = [5, 15, 45];

const missesOn = (card: Card, at: number) =>
	card.answers.filter(
		(answer) => !answer.recalled && atStartOfStudyDay(answer.at) === atStartOfStudyDay(at)
	).length;

const cooldownAfter = (misses: number) =>
	COOLDOWN_MINUTES[Math.min(Math.max(misses, 1), COOLDOWN_MINUTES.length) - 1];

export function availableAt(card: Card) {
	if (card.intervalDays > 0) return card.dueAt;
	const since = card.lastReviewedAt ?? card.createdAt;
	return Math.max(card.dueAt, since + cooldownAfter(missesOn(card, since)) * 60_000);
}

export const missedCooldown = (card: Card, now: number) => cooldownAfter(missesOn(card, now) + 1);
