import Dexie from 'dexie';
import { CATCH_UP_PER_DAY, comebackRound, isBehind, needsComeback } from '../core/comeback';
import { examDay, upcomingExams } from '../core/exams';
import { getChosenAnswer, isStruggling } from '../core/project';
import { suggestionGroups } from '../core/suggestions';
import { retrievability } from '../core/scheduler';
import { atStartOfStudyDay } from '../core/time';
import type { Card, CardEvent, Exam } from '../core/types';
import { imageIds } from '../markdown';
import { forecastOf } from '../stats';
import { matchesTags, tagTree } from '../tags';
import { getMeta } from './meta';
import type { StoredImage } from './schema';
import { db, withoutSynced } from './schema';
import { storedExams, storedSuggestions } from './write';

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

// Settled on the study day's first load, so a comeback lasts the whole day and a normal day
// never turns into one as cards are reviewed. Each "keep going" adds a day's worth.
export type DayPlan = { day: number; comeback: boolean; extra: number };

export async function dayPlan(now = Date.now()): Promise<DayPlan> {
	const day = atStartOfStudyDay(now);
	const saved = await getMeta<DayPlan>('dayPlan');
	if (saved?.day === day) return saved;
	const overdue = await db.cards
		.where('[retired+dueAt]')
		.between([0, Dexie.minKey], [0, day])
		.toArray();
	return { day, comeback: needsComeback(overdue, now), extra: 0 };
}

// Today's queue, cut down by comebackRound in comeback; `behind` is what waits for later days.
export async function todaysRound(tags: string[] = [], now = Date.now()) {
	const [due, plan] = await Promise.all([todaysQueue(tags), dayPlan(now)]);
	if (!plan.comeback) return { cards: due, behind: 0 };
	return comebackRound(due, await roomToday(plan), now);
}

// How many cards behind today still takes on.
async function roomToday(plan: DayPlan) {
	const reviewed = await db.cards.where('lastReviewedAt').aboveOrEqual(plan.day).count();
	return CATCH_UP_PER_DAY + plan.extra - reviewed;
}

// What the start view shows: the cards due today and how many of those are new, over
// every tag, per top-level tag and per exam still ahead (which stand in for their tags).
// In comeback, what a round started there would hold; see todaysRound.
export type TagOverview = { tag: string; due: number; fresh: number; total: number };
export type ExamOverview = TagOverview & { exam: Exam };

export async function startOverview(): Promise<{
	all: TagOverview;
	tags: TagOverview[];
	exams: ExamOverview[];
}> {
	const now = Date.now();
	const endOfToday = atStartOfStudyDay(now, 1);
	const plan = await dayPlan(now);
	const room = plan.comeback ? Math.max(0, await roomToday(plan)) : 0;
	const behind = new Map<TagOverview, number>();
	const ahead = upcomingExams(await storedExams());
	const examTags = new Set(ahead.map((exam) => exam.tag));
	const all: TagOverview = { tag: '', due: 0, fresh: 0, total: 0 };
	const byTag = new Map<string, TagOverview>();
	const byExam: ExamOverview[] = ahead.map((exam) => ({
		exam,
		tag: exam.tag,
		due: 0,
		fresh: 0,
		total: 0
	}));
	const count = (entry: TagOverview, due: boolean, fresh: boolean, late: boolean) => {
		entry.total++;
		if (late) behind.set(entry, (behind.get(entry) ?? 0) + 1);
		else if (due) entry.due++;
		if (fresh) entry.fresh++;
	};
	await db.cards
		.where('retired')
		.equals(0)
		.each((card) => {
			const fresh = card.dueAt < endOfToday && card.reps === 0 && !plan.comeback;
			const due = card.dueAt < endOfToday && (card.reps > 0 || fresh);
			const late = plan.comeback && isBehind(card, now);
			const roots = new Set(card.tags.map((t) => t.split('/')[0]));
			for (const root of roots) {
				if (examTags.has(root)) continue;
				const entry = byTag.get(root) ?? { tag: root, due: 0, fresh: 0, total: 0 };
				count(entry, due, fresh, late);
				byTag.set(root, entry);
			}
			for (const entry of byExam) {
				if (matchesTags(card.tags, [entry.tag])) count(entry, due, fresh, late);
			}
			count(all, due, fresh, late);
		});
	for (const [entry, late] of behind) entry.due += Math.min(room, late);
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
	const tags = [...byTag.values()].sort(
		(a, b) => b.fresh - a.fresh || b.due - a.due || collator.compare(a.tag, b.tag)
	);
	return { all, tags, exams: byExam };
}

export async function upcomingForecast() {
	return forecastOf(await db.cards.where('retired').equals(0).toArray());
}

export async function strugglingCards() {
	const cards = await db.cards.where('retired').equals(0).filter(isStruggling).toArray();
	return cards.sort((a, b) => b.missDays - a.missDays);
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
		getMeta<{ url: string; token: string; email?: string } | null>('syncServer'),
		getMeta<number>('lastSyncedAt'),
		getMeta<string | null>('lastSyncError'),
		db.events.where('synced').equals(0).count(),
		db.images.where('synced').equals(0).count()
	]);
	return {
		url: server?.url ?? '',
		token: server?.token ?? '',
		email: server?.email,
		lastSyncedAt,
		lastError,
		pendingEvents,
		pendingImages
	};
}

export type ExportFile = {
	app: 'skola';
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
		app: 'skola',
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

// The tags the model suggested and nobody has answered yet, the one on most cards first.
export async function openTagSuggestions() {
	const [suggestions, cards] = await Promise.all([storedSuggestions(), db.cards.toArray()]);
	const inUse = new Set(cards.filter((card) => !card.retired).flatMap((card) => card.tags));
	return suggestionGroups(suggestions, cards, inUse);
}

// What the model needs to tag cards: the tags in use, each with a few of its cards' prompts so
// a terse tag has meaning, and the cards it has not looked at yet, untagged ones first.
export async function tagsToSuggest(limit: number) {
	const [suggestions, cards] = await Promise.all([storedSuggestions(), db.cards.toArray()]);
	const live = cards.filter((card) => !card.retired);
	const examples = new Map<string, string[]>();
	for (const card of live)
		for (const tag of card.tags) {
			const list = examples.get(tag) ?? [];
			if (list.length < 3) examples.set(tag, [...list, card.prompt]);
		}
	const todo = live
		.filter((card) => !suggestions.judged.has(card.id))
		.sort((a, b) => Number(!!a.tags.length) - Number(!!b.tags.length) || b.createdAt - a.createdAt);
	return {
		vocabulary: [...examples].map(([tag, prompts]) => ({ tag, prompts })),
		cards: todo.slice(0, limit),
		left: todo.length
	};
}
