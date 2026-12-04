// Fills a local, throwaway database with synthetic cards for profiling at scale.
// Dev only: the route that calls this exists only under `pnpm dev`, and it refuses to run
// anywhere but localhost or while a sync server is configured, so nothing reaches production.

import { foldEvents } from '../core/project';
import type { CardEvent } from '../core/types';
import { getMeta } from '../db/meta';
import { db, type StoredEvent } from '../db/schema';
import type { SyncServer } from '../sync';

const DAY = 86_400_000;

// Medical-ish vocabulary so word overlap, stemming and stopword pruning behave like the real thing.
const WORDS = `
zelle membran mitochondrium ribosom enzym protein rezeptor ligand hormon insulin glukagon
cortisol adrenalin niere nephron glomerulus tubulus leber hepatozyt galle pankreas
herz ventrikel atrium klappe myokard koronar arterie vene kapillare blutdruck lunge alveole
bronchus surfactant ventilation perfusion diffusion gehirn neuron synapse axon dendrit
myelin kortex thalamus hypothalamus hypophyse rückenmark reflex muskel aktin myosin
sarkomer kalzium natrium kalium chlorid ph puffer bikarbonat atp glykolyse zitratzyklus
atmungskette fettsäure cholesterin lipoprotein antikörper lymphozyt makrophage zytokin
entzündung fieber infektion bakterium virus pilz antibiotikum resistenz impfung antigen
diagnose therapie symptom syndrom prognose dosis wirkung nebenwirkung kontraindikation
`
	.split(/\s+/)
	.filter(Boolean);
const FILLER = 'der die das und oder mit bei von zu im ist wird welche wie was warum'.split(' ');
const QUESTION = ['Was ist', 'Wie wirkt', 'Warum steigt', 'Welche Funktion hat', 'Wo liegt'];
const SUBJECTS = [
	'anatomie',
	'physiologie',
	'biochemie',
	'pharmakologie',
	'pathologie',
	'mikrobiologie'
];

// Seeded, so two runs with the same count give the same collection and profiles compare.
function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export type SeedOptions = { count: number; seed?: number; batch?: number };

export async function assertSafeToSeed() {
	const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
	if (!import.meta.env.DEV || !local) throw new Error('Seeding only runs in dev on localhost.');
	const server = await getMeta<SyncServer>('syncServer');
	if (server?.url) throw new Error(`Sync is set to ${server.url}. Clear it in Settings first.`);
}

export async function seedCards(
	{ count, seed = 1, batch = 1000 }: SeedOptions,
	progress: (done: number) => void = () => {}
) {
	await assertSafeToSeed();
	const random = rng(seed);
	const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
	// A large vocabulary used Zipf-like, as in real notes: a few words everywhere (pruned as
	// stopwords), most rare, so cards share a handful of telling words with a few others.
	const SYLLABLES = 'ka lo mi ne ra tu se pi do gal ber tin mor zy fen lux pra vo dex sul'.split(
		' '
	);
	const vocabulary = [
		...WORDS,
		...Array.from({ length: 15000 }, () =>
			Array.from({ length: 2 + Math.floor(random() * 3) }, () => pick(SYLLABLES)).join('')
		)
	];
	const term = () => vocabulary[Math.floor(vocabulary.length * random() ** 2.5)];
	const words = (min: number, max: number) =>
		Array.from({ length: min + Math.floor(random() * (max - min + 1)) }, () =>
			random() < 0.3 ? pick(FILLER) : term()
		).join(' ');

	// About 300 nested tags: subject/topic/subtopic.
	const tags = SUBJECTS.flatMap((subject) =>
		Array.from({ length: 50 }, (_, i) =>
			i % 5 === 0 ? `${subject}/${pick(WORDS)}` : `${subject}/${pick(WORDS)}/${pick(WORDS)}`
		)
	);

	const now = Date.now();
	const ids: string[] = [];
	let id = 0;
	const newId = () => `seed-${seed}-${(id++).toString(36)}`;

	for (let start = 0; start < count; start += batch) {
		const events: StoredEvent[] = [];
		const byCard: CardEvent[][] = [];
		for (let n = start; n < Math.min(count, start + batch); n++) {
			const cardId = newId();
			const createdAt = now - Math.floor(random() ** 2 * 730 * DAY);
			const list: CardEvent[] = [
				{
					id: newId(),
					cardId,
					at: createdAt,
					type: 'card_created',
					prompt: `${pick(QUESTION)} ${words(3, 18)}?`,
					answer: random() < 0.85 ? words(1, 40) : null,
					tags: [
						...new Set(Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(tags)))
					],
					// A few follow-up cards, so parent and child views have something to show.
					parentId: ids.length && random() < 0.05 ? pick(ids) : null
				}
			];
			// Most cards have a review history; a fifth are still new.
			const reviews = random() < 0.2 ? 0 : Math.floor(random() * 25);
			let at = createdAt;
			for (let r = 0; r < reviews && at < now; r++) {
				at += Math.floor(random() * 30 * DAY * (r + 1)) / 4 + DAY;
				if (at >= now) break;
				list.push({
					id: newId(),
					cardId,
					at,
					type: 'card_reviewed',
					answer: words(1, 20),
					recalled: random() < 0.85
				});
			}
			if (random() < 0.03)
				list.push({ id: newId(), cardId, at: now - DAY, type: 'card_edited', retired: true });
			ids.push(cardId);
			byCard.push(list);
			// Marked synced, so they are never pushed even if sync is set up here later.
			for (const event of list) events.push({ ...event, synced: 1 });
		}
		const cards = byCard.map((list) => foldEvents(list)).filter((card) => !!card);
		await db.transaction('rw', db.events, db.cards, async () => {
			await db.events.bulkAdd(events);
			await db.cards.bulkPut(cards);
		});
		progress(Math.min(count, start + batch));
	}
}

// A handful of real-looking cards for trying the language model (model.ts) by hand: one card
// missed on three days with the answer of the card next to it, one old guideline figure, and
// plain cards due today to type answers into. Ids start with seed-, so Clear removes them.
export async function seedModelCards() {
	await assertSafeToSeed();
	const now = Date.now();
	const created = now - 400 * DAY;
	const lists: CardEvent[][] = [];
	const card = (
		key: string,
		prompt: string,
		answer: string,
		reviews: { daysAgo: number; answer: string; recalled: boolean }[] = []
	) => {
		const cardId = `seed-model-${key}`;
		lists.push([
			{
				id: `${cardId}-c`,
				cardId,
				at: created,
				type: 'card_created',
				prompt,
				answer,
				tags: ['modell'],
				parentId: null
			},
			...reviews.map((review, i): CardEvent => ({
				id: `${cardId}-r${i}`,
				cardId,
				at: now - review.daysAgo * DAY,
				type: 'card_reviewed',
				answer: review.answer,
				recalled: review.recalled
			}))
		]);
	};
	card('heparin', 'Antidot bei Heparin?', 'Protamin', [
		{ daysAgo: 30, answer: 'Vitamin K', recalled: false },
		{ daysAgo: 20, answer: 'Vitamin K', recalled: false },
		{ daysAgo: 10, answer: 'Vitamin K?', recalled: false }
	]);
	card('phenprocoumon', 'Antidot bei Phenprocoumon?', 'Vitamin K', [
		{ daysAgo: 60, answer: 'Vitamin K', recalled: true }
	]);
	card('virchow', 'Virchow-Trias?', 'Stase, Endothelschaden, Hyperkoagulabilität', [
		{ daysAgo: 30, answer: 'Stase, Endothelschaden', recalled: false },
		{ daysAgo: 20, answer: 'Stase und Hyperkoagulabilität', recalled: false },
		{ daysAgo: 10, answer: 'Endothelschaden', recalled: false }
	]);
	card('hba1c', 'HbA1c-Zielwert bei Typ-2-Diabetes laut Leitlinie?', '6,5–7,5 %');
	card('aorta', 'Welche Herzkammer pumpt Blut in die Aorta?', 'linker Ventrikel');
	card('kalium', 'Normales Serum-Kalium?', '3,5–5,0 mmol/l');
	const events = lists.flat().map((event) => ({ ...event, synced: 1 as const }));
	const cards = lists.map((list) => foldEvents(list)).filter((c) => !!c);
	await db.transaction('rw', db.events, db.cards, async () => {
		await db.events.bulkPut(events);
		await db.cards.bulkPut(cards.map((c) => ({ ...c, dueAt: now - DAY })));
	});
}

// Removes the seeded cards and their events from this origin's database; cards made by hand
// stay. Other sites, production included, keep their own database anyway.
export async function clearSeededCards() {
	await assertSafeToSeed();
	await db.transaction('rw', db.events, db.cards, async () => {
		await db.events.where('cardId').startsWith('seed-').delete();
		await db.cards.where('id').startsWith('seed-').delete();
	});
}

export async function localCounts() {
	const [cards, events] = await Promise.all([db.cards.count(), db.events.count()]);
	const estimate = await navigator.storage?.estimate?.();
	return { cards, events, bytes: estimate?.usage ?? 0 };
}
