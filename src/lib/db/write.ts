import { foldEvents, foldExams, foldSettings, foldSuggestions } from '../core/project';
import {
	configureScheduler,
	normalizeSchedulerSettings,
	sameSchedulerSettings,
	schedulerSettings
} from '../core/scheduler';
import { EXAMS_ID, SETTINGS_ID, SUGGESTIONS_ID, type CardEvent } from '../core/types';
import { db } from './schema';

// Folds from all stored events rather than onto the cached card, so a local write
// lands in the same place as on a device that receives it later through sync.
export function writeEvent(event: CardEvent) {
	return db.transaction('rw', db.events, db.cards, async () => {
		await db.events.add({ ...event, synced: 0 });
		if (!(await rebuildCard(event.cardId))) throw new Error(`Card ${event.cardId} not found`);
	});
}

// Returns false and leaves the cache alone while the card's card_created event is missing.
export function rebuildCard(cardId: string) {
	return db.transaction('rw', db.events, db.cards, async () => {
		const events = await db.events.where('cardId').equals(cardId).toArray();
		// The extra `synced` field is ignored by the fold.
		const card = foldEvents(events, await storedExams());
		if (!card) return false;
		await db.cards.put(card);
		return true;
	});
}

// Folds every card again from its events, after the scheduler's settings or the exams changed.
export function refoldAllCards() {
	return db.transaction('rw', db.events, db.cards, async () => {
		const exams = await storedExams();
		const byCard = new Map<string, CardEvent[]>();
		await db.events.each((event) => {
			const list = byCard.get(event.cardId);
			if (list) list.push(event);
			else byCard.set(event.cardId, [event]);
		});
		const cards = [...byCard.values()]
			.map((events) => foldEvents(events, exams))
			.filter((c) => !!c);
		await db.cards.bulkPut(cards);
		return cards.length;
	});
}

export async function storedSettings() {
	const events = await db.events.where('cardId').equals(SETTINGS_ID).toArray();
	return normalizeSchedulerSettings(foldSettings(events));
}

// Brings the scheduler in line with the settings in the log, and folds every card again
// when they differ from what this window used. Run at start, after a pull and after a change.
export function applyStoredSettings() {
	return db.transaction('rw', db.events, db.cards, async () => {
		const stored = await storedSettings();
		if (sameSchedulerSettings(stored, schedulerSettings())) return false;
		configureScheduler(stored);
		await refoldAllCards();
		return true;
	});
}

export function writeSettings(event: CardEvent & { type: 'settings_changed' }) {
	return db.transaction('rw', db.events, db.cards, async () => {
		await db.events.add({ ...event, synced: 0 });
		await applyStoredSettings();
	});
}

export async function storedExams() {
	return foldExams(await db.events.where('cardId').equals(EXAMS_ID).toArray());
}

// Every card is folded again, so cards with the exam's tag come up in time for it.
export function writeExam(event: CardEvent & { type: 'exam_set' }) {
	return db.transaction('rw', db.events, db.cards, async () => {
		await db.events.add({ ...event, synced: 0 });
		await refoldAllCards();
	});
}

export async function storedSuggestions() {
	return foldSuggestions(await db.events.where('cardId').equals(SUGGESTIONS_ID).toArray());
}

// Suggestions change no card, so there is nothing to fold again.
export async function writeSuggestion(
	event: CardEvent & { type: 'tags_suggested' | 'tags_dismissed' }
) {
	await db.events.add({ ...event, synced: 0 });
}
