import { m } from '#lib/paraglide/messages.js';
import { db } from './db/schema';
import { dayPlan, pinnedTags, unusedImages, type DayPlan, type ExportFile } from './db/queries';
import {
	applyStoredSettings,
	rebuildCard,
	refoldAllCards,
	storedExams,
	storedSettings,
	writeEvent,
	writeSuggestion,
	writeExam,
	writeSettings
} from './db/write';
import { CATCH_UP_PER_DAY } from './core/comeback';
import { normalizeSchedulerSettings } from './core/scheduler';
import {
	EXAMS_ID,
	SETTINGS_ID,
	SUGGESTIONS_ID,
	type Effort,
	type Exam,
	type SyncedSettings,
	type TagGuess
} from './core/types';
import { getMeta, setMeta } from './db/meta';
import { shrinkImage } from './images';
import { isWithin, normalizeTag, parseTags } from './tags';
import { sync, type SyncServer } from './sync';
import {
	accountUsage,
	exchangeSignInToken,
	listDevices,
	loginToken,
	revokeDevice
} from './account';

export { startAutoSync, sync as syncNow } from './sync';
export { requestSignInLink } from './account';

const newId = () => crypto.randomUUID();

// Strictly increasing, so events written in the same millisecond keep their order.
let lastAt = 0;
const now = () => (lastAt = Math.max(Date.now(), lastAt + 1));

type NewCard = {
	prompt: string;
	answer?: string | null;
	tags?: string[];
	parentId?: string | null;
};
export type CardPart = { prompt: string; answer: string };

// Tag arrays are copied because Svelte state proxies can't be stored in IndexedDB.
export async function createCard({ prompt, answer = null, tags = [], parentId = null }: NewCard) {
	const cardId = newId();
	await writeEvent({
		id: newId(),
		cardId,
		at: now(),
		type: 'card_created',
		prompt,
		answer: answer?.trim() ? answer : null,
		tags: [...tags],
		parentId
	});
	return cardId;
}

export async function reviewCard(
	cardId: string,
	answer: string,
	recalled: boolean,
	effort?: Effort
) {
	const id = newId();
	await writeEvent({
		id,
		cardId,
		at: now(),
		type: 'card_reviewed',
		answer,
		recalled,
		...(effort && { effort })
	});
	return id;
}

export function undoReview(cardId: string, reviewId: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'review_undone', reviewId });
}

export function chooseAnswer(cardId: string, answerId: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'answer_chosen', answerId });
}

export function editAnswer(cardId: string, answerId: string, text: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'answer_edited', answerId, text });
}

export function noteMistake(cardId: string, answerId: string, note: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'mistake_noted', answerId, note });
}

export function editCard(cardId: string, { prompt, tags }: { prompt?: string; tags?: string[] }) {
	return writeEvent({
		id: newId(),
		cardId,
		at: now(),
		type: 'card_edited',
		prompt,
		tags: tags && [...tags]
	});
}

// Until the next study day; undone with undoReview, like a review.
export async function skipCard(cardId: string) {
	const id = newId();
	await writeEvent({ id, cardId, at: now(), type: 'card_edited', skipped: true });
	return id;
}

export function retireCard(cardId: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'card_edited', retired: true });
}

export function unretireCard(cardId: string) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'card_edited', retired: false });
}

// Several at once, as one write, so a multi-selection retires all of its cards or none.
export function retireCards(cardIds: string[]) {
	return db.transaction('rw', db.events, db.cards, async () => {
		for (const id of cardIds) await retireCard(id);
	});
}

// Adds tags to several cards as one write; a card that already has a tag keeps it once.
export function addTagsToCards(cardIds: string[], tags: string[]) {
	const added = parseTags(tags.join(' '));
	return db.transaction('rw', db.events, db.cards, async () => {
		for (const card of await db.cards.bulkGet(cardIds)) {
			if (!card) continue;
			const next = [...new Set([...card.tags, ...added])];
			if (next.length !== card.tags.length) await editCard(card.id, { tags: next });
		}
	});
}

// Takes exactly these tags off the cards; a tag nested under one of them stays.
export function removeTagsFromCards(cardIds: string[], tags: string[]) {
	const removed = new Set(tags);
	return db.transaction('rw', db.events, db.cards, async () => {
		for (const card of await db.cards.bulkGet(cardIds)) {
			if (!card) continue;
			const next = card.tags.filter((tag) => !removed.has(tag));
			if (next.length !== card.tags.length) await editCard(card.id, { tags: next });
		}
	});
}

// Renames a tag on every card, retired ones too; tags nested under it move with it, so
// renaming "bio" to "biologie" turns "bio/zelle" into "biologie/zelle". Pinned tags and
// exams follow. Gives the new name, or null when there is nothing to rename to.
export async function renameTag(from: string, to: string) {
	// A tag holds no spaces or commas, so a name that reads as several tags is refused.
	const parsed = parseTags(to);
	const target = parsed.length === 1 ? parsed[0] : null;
	if (!target || target === from) return null;
	const move = (tag: string) => (isWithin(tag, from) ? target + tag.slice(from.length) : tag);
	await db.transaction('rw', db.events, db.cards, async () => {
		const cards = await db.cards
			.filter((card) => card.tags.some((t) => isWithin(t, from)))
			.toArray();
		for (const card of cards) await editCard(card.id, { tags: [...new Set(card.tags.map(move))] });
	});
	await savePinnedTags((await pinnedTags()).map(move));
	for (const exam of await storedExams()) {
		if (!isWithin(exam.tag, from)) continue;
		await removeExam(exam.tag);
		await saveExam({ ...exam, tag: move(exam.tag) });
	}
	return target;
}

// Takes a tag and the tags nested under it off every card; the cards stay. Its pins and
// exams go too.
export async function deleteTag(tag: string) {
	await db.transaction('rw', db.events, db.cards, async () => {
		const cards = await db.cards
			.filter((card) => card.tags.some((t) => isWithin(t, tag)))
			.toArray();
		for (const card of cards)
			await editCard(card.id, { tags: card.tags.filter((t) => !isWithin(t, tag)) });
	});
	await savePinnedTags((await pinnedTags()).filter((t) => !isWithin(t, tag)));
	for (const exam of await storedExams()) if (isWithin(exam.tag, tag)) await removeExam(exam.tag);
}

export function unretireCards(cardIds: string[]) {
	return db.transaction('rw', db.events, db.cards, async () => {
		for (const id of cardIds) await unretireCard(id);
	});
}

export async function extendCard(cardId: string, part: CardPart) {
	const parent = await db.cards.get(cardId);
	return createCard({ ...part, tags: parent?.tags ?? [], parentId: cardId });
}

export function splitCard(cardId: string, parts: CardPart[], tags: string[]) {
	return db.transaction('rw', db.events, db.cards, async () => {
		const ids = [];
		for (const part of parts) ids.push(await createCard({ ...part, tags, parentId: cardId }));
		await retireCard(cardId);
		return ids;
	});
}

export async function addImage(file: Blob) {
	const id = newId().replaceAll('-', '').slice(0, 12);
	await db.images.add({ id, blob: await shrinkImage(file), createdAt: Date.now(), synced: 0 });
	return id;
}

// A voice answer goes in the same store as images and syncs the same way. It is recorded
// small already (mono, low bit rate), so it is kept as it is.
export async function addVoice(blob: Blob) {
	const id = newId().replaceAll('-', '').slice(0, 12);
	await db.images.add({ id, blob, createdAt: Date.now(), synced: 0 });
	return id;
}

// Stored as an event so the change reaches every device; each folds its cards again so
// their due dates follow. Only the settings that changed are written.
export async function saveSettings(changes: Partial<SyncedSettings>) {
	const current = await storedSettings();
	const next = normalizeSchedulerSettings({ ...current, ...changes });
	const changed = Object.fromEntries(
		(Object.keys(next) as (keyof SyncedSettings)[])
			.filter((key) => next[key] !== current[key])
			.map((key) => [key, next[key]])
	) as Partial<SyncedSettings>;
	if (Object.keys(changed).length)
		await writeSettings({
			id: newId(),
			cardId: SETTINGS_ID,
			at: now(),
			type: 'settings_changed',
			settings: changed
		});
	return next;
}

export { applyStoredSettings };

// Sets the exam for a tag; a tag has at most one, so this also moves or renames it.
export function saveExam({ tag, name, date }: Exam) {
	return writeExam({
		id: newId(),
		cardId: EXAMS_ID,
		at: now(),
		type: 'exam_set',
		tag: normalizeTag(tag),
		name: name.trim() || normalizeTag(tag),
		date
	});
}

export function removeExam(tag: string) {
	return writeExam({
		id: newId(),
		cardId: EXAMS_ID,
		at: now(),
		type: 'exam_set',
		tag,
		name: '',
		date: null
	});
}

export function setKey(cardId: string, key: boolean) {
	return writeEvent({ id: newId(), cardId, at: now(), type: 'card_edited', key });
}

// The model's pass over cards, written whether or not it found a tag, so those cards are not
// asked about again on any device.
export function recordTagGuesses(judged: TagGuess[]) {
	return writeSuggestion({
		id: newId(),
		cardId: SUGGESTIONS_ID,
		at: now(),
		type: 'tags_suggested',
		judged
	});
}

// The tag is turned down for these cards, and stays so.
export function dismissTagSuggestion(tag: string, cardIds: string[]) {
	return writeSuggestion({
		id: newId(),
		cardId: SUGGESTIONS_ID,
		at: now(),
		type: 'tags_dismissed',
		dismissed: cardIds.map((cardId) => ({ cardId, tags: [tag] }))
	});
}

export function savePinnedTags(tags: string[]) {
	return setMeta('pinnedTags', parseTags(tags.join(' ')));
}

export async function keepDayPlan() {
	const [saved, plan] = await Promise.all([getMeta<DayPlan>('dayPlan'), dayPlan()]);
	if (saved?.day !== plan.day) await setMeta('dayPlan', plan);
}

export async function catchUpMore() {
	const plan = await dayPlan();
	await setMeta('dayPlan', { ...plan, extra: plan.extra + CATCH_UP_PER_DAY });
}

// Images no card refers to any more, removed by themselves when the app starts. Only those
// older than a day: an image added to a card still being written isn't in any card yet.
export function removeUnusedImages(olderThanMs = 24 * 60 * 60_000) {
	return db.transaction('rw', db.cards, db.images, async () => {
		const before = Date.now() - olderThanMs;
		const unused = (await unusedImages()).filter((image) => image.createdAt <= before);
		await db.images.bulkDelete(unused.map((image) => image.id));
		return unused.length;
	});
}

// A different server or account starts from scratch: everything is sent to it and read back
// from the start.
export async function saveSyncServer({ url, token, email }: SyncServer) {
	const server: SyncServer = { url: url.trim().replace(/\/+$/, ''), token: token.trim() };
	if (email) server.email = email;
	const previous = await getMeta<SyncServer | null>('syncServer');
	await db.transaction('rw', db.events, db.images, db.meta, async () => {
		if (previous?.url !== server.url || previous?.email !== server.email) {
			await db.events.toCollection().modify({ synced: 0 });
			await db.images.toCollection().modify({ synced: 0 });
			await setMeta('syncCursor', 0);
			await setMeta('missingImages', []);
		}
		await setMeta('syncServer', server);
		await setMeta('lastSyncError', null);
	});
	return sync();
}

// The link from the sign-in mail (or the token in it) becomes this device's sync server.
export async function signIn(link: string) {
	return saveSyncServer(await exchangeSignInToken(loginToken(link)));
}

async function accountServer() {
	const server = await getMeta<SyncServer | null>('syncServer');
	if (!server?.email) throw new Error(m.lib_not_signed_in());
	return server;
}

// Undefined where the server is too old to say.
export async function usageOfAccount() {
	return accountUsage(await accountServer()).catch(() => undefined);
}

export async function accountDevices() {
	return listDevices(await accountServer());
}

export async function signOutDevice(id: string) {
	return revokeDevice(await accountServer(), id);
}

// Cards stay on this device. The server forgets this device's token if it can be reached;
// if not, the token can still be signed out from another device.
export async function signOut() {
	const server = await accountServer();
	const current = await listDevices(server)
		.then((devices) => devices.find((device) => device.current))
		.catch(() => undefined);
	if (current) await revokeDevice(server, current.id).catch(() => {});
	await db.transaction('rw', db.meta, async () => {
		await setMeta('syncServer', null);
		await setMeta('lastSyncedAt', null);
		await setMeta('lastSyncError', null);
	});
}

// Adds what this device doesn't have yet; nothing already here is changed.
export async function importData(file: Blob) {
	const data = await file
		.text()
		.then((text) => JSON.parse(text) as ExportFile)
		.catch(() => null);
	if ((data?.app !== 'skola' && data?.app !== 'duva') || data.version !== 1)
		throw new Error(m.lib_not_skola_export());
	const images = await Promise.all(
		data.images.map(async (image) => ({
			id: image.id,
			createdAt: image.createdAt,
			blob: await (await fetch(image.dataUrl)).blob(),
			synced: 0 as const
		}))
	);

	return db.transaction('rw', db.events, db.cards, db.images, async () => {
		const storedEvents = await db.events.bulkGet(data.events.map((event) => event.id));
		const events = data.events.filter((_, i) => !storedEvents[i]);
		await db.events.bulkAdd(events.map((event) => ({ ...event, synced: 0 as const })));
		for (const cardId of new Set(events.map((event) => event.cardId))) await rebuildCard(cardId);
		if (events.some((event) => event.cardId === SETTINGS_ID)) await applyStoredSettings();
		if (events.some((event) => event.cardId === EXAMS_ID)) await refoldAllCards();

		const storedImages = await db.images.bulkGet(images.map((image) => image.id));
		await db.images.bulkAdd(images.filter((_, i) => !storedImages[i]));
		return events.length;
	});
}
