import Dexie from 'dexie';
import { examDay, upcomingExams } from '../core/exams';
import { getChosenAnswer } from '../core/project';
import { retrievability } from '../core/scheduler';
import { atStartOfStudyDay } from '../core/time';
import type { Card, CardEvent, Exam } from '../core/types';
import { imageIds } from '../markdown';
import { matchesTags, tagTree } from '../tags';
import { getMeta } from './meta';
import type { StoredImage } from './schema';
import { db, withoutSynced } from './schema';
import { storedExams } from './write';

export async function pinnedTags() {
	return (await getMeta<string[]>('pinnedTags')) ?? [];
}

// Includes new and missed cards that are still cooling down; see availableAt.
// With tags given, only cards that have at least one of them, or a tag nested under one.
export function todaysQueue(tags: string[] = []) {
	const endOfToday = atStartOfStudyDay(Date.now(), 1);
	const due = db.cards.where('[retired+dueAt]').between([0, Dexie.minKey], [0, endOfToday]);
	return (tags.length ? due.filter((card) => matchesTags(card.tags, tags)) : due).toArray();
}

export function getCard(id: string) {
	return db.cards.get(id);
}

export async function getCards(ids: string[]) {
	return (await db.cards.bulkGet(ids)).filter((card) => card !== undefined);
}

export function cardHistory(cardId: string) {
	return db.events.where('cardId').equals(cardId).sortBy('at');
}

export function childrenOf(cardId: string) {
	return db.cards.where('parentId').equals(cardId).sortBy('createdAt');
}

// `tags` keeps cards with any of them, or with a tag nested under one; none keeps all.
type SearchOptions = { tags?: readonly string[]; includeRetired?: boolean };

export async function searchCards(
	query = '',
	{ tags = [], includeRetired = false }: SearchOptions = {}
) {
	const q = query.trim().toLowerCase();
	const found = await db.cards
		.filter(
			(card) =>
				(includeRetired || card.retired === 0) &&
				matchesTags(card.tags, tags) &&
				(!q || searchText(card).includes(q))
		)
		.sortBy('createdAt');
	return found.reverse();
}

function searchText(card: Card) {
	return `${card.prompt}\n${getChosenAnswer(card)?.text ?? ''}`.toLowerCase();
}

export async function allTags() {
	const keys = await db.cards.orderBy('tags').uniqueKeys();
	return keys as string[];
}

// The tags as a tree for the sidebar, with how many cards sit under each.
export async function tagTreeOf({ includeRetired = false } = {}) {
	const lists: string[][] = [];
	await db.cards.each((card) => {
		if (includeRetired || card.retired === 0) lists.push(card.tags);
	});
	return { tree: tagTree(lists), total: lists.length };
}

export async function getImages(ids: string[]) {
	const images = await db.images.bulkGet(ids);
	return images.filter((image): image is StoredImage => image !== undefined);
}

// Images that no prompt or answer refers to any more, e.g. after the text around them was edited.
export async function unusedImages() {
	const used = new Set<string>();
	await db.cards.each((card) => {
		for (const text of [
			card.prompt,
			...card.answers.flatMap((answer) => [answer.text, answer.mistake ?? ''])
		]) {
			for (const id of imageIds(text)) used.add(id);
		}
	});
	// Compare ids first, so only the unused images' data is read.
	const ids = await db.images.toCollection().primaryKeys();
	const unused = await db.images.bulkGet(ids.filter((id) => !used.has(id)));
	return unused.filter((image) => image !== undefined);
}

export async function syncStatus() {
	const [server, lastSyncedAt, lastError, pendingEvents, pendingImages] = await Promise.all([
		getMeta<{ url: string; token: string }>('syncServer'),
		getMeta<number>('lastSyncedAt'),
		getMeta<string | null>('lastSyncError'),
		db.events.where('synced').equals(0).count(),
		db.images.where('synced').equals(0).count()
	]);
	return {
		url: server?.url ?? '',
		token: server?.token ?? '',
		lastSyncedAt,
		lastError,
		pendingEvents,
		pendingImages
	};
}

export type ExportFile = {
	app: 'duva';
	version: 1;
	events: CardEvent[];
	images: { id: string; createdAt: number; dataUrl: string }[];
};

const toDataUrl = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
		reader.readAsDataURL(blob);
	});

export async function exportData(): Promise<ExportFile> {
	const events = await db.events.toArray();
	const images = await db.images.toArray();
	return {
		app: 'duva',
		version: 1,
		events: events.map(withoutSynced),
		images: await Promise.all(
			images.map(async (image) => ({
				id: image.id,
				createdAt: image.createdAt,
				dataUrl: await toDataUrl(image.blob)
			}))
		)
	};
}

export const allExams = storedExams;

export type ExamReadiness = Exam & {
	cards: number;
	unseen: number;
	dueToday: number;
	recall: number | null;
};

// How well each exam still ahead would go if it were today's FSRS model on the exam's day:
// the average expected recall of its cards, counting cards never reviewed as not known.
export async function examReadiness(now = Date.now()): Promise<ExamReadiness[]> {
	const ahead = upcomingExams(await storedExams(), now);
	if (!ahead.length) return [];
	const endOfToday = atStartOfStudyDay(now, 1);
	const cards = await db.cards.filter((card) => card.retired === 0).toArray();
	return ahead.map((exam) => {
		const day = examDay(exam);
		const mine = cards.filter((card) => matchesTags(card.tags, [exam.tag]));
		const recalls = mine.map((card) => retrievability(card, day) ?? 0);
		return {
			...exam,
			cards: mine.length,
			unseen: mine.filter((card) => card.lastReviewedAt === null).length,
			dueToday: mine.filter((card) => card.dueAt < endOfToday).length,
			recall: recalls.length ? recalls.reduce((sum, r) => sum + r, 0) / recalls.length : null
		};
	});
}
