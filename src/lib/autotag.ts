import { getChosenAnswer } from './core/project';
import type { Card } from './core/types';
import { recordTagGuesses, syncNow } from './actions';
import { getMeta, setMeta } from './db/meta';
import { tagsToSuggest } from './db/queries';
import { toPlainText } from './markdown';
import { suggestTags } from './model';

// In the background, the model looks at cards it has not seen and finds, among the tags already
// in use, the ones that fit. It never makes a tag up and never tags a card itself: what it
// finds is written to the log as suggestions, which the cards view offers (see
// TagSuggestions.svelte). The log carries them to every device, with a note of which cards
// were looked at, so each card is asked about once however many devices there are.

// The hosted server gives each account a few dozen model calls a day, shared with the checks
// during review, so tagging takes a small part of them: 10 batches of 20 cards a day on this
// device, the rest on the days after.
const BATCH = 20;
const BATCHES_PER_DAY = 10;
const FIRST_AFTER_MS = 20_000;
const EVERY_MS = 5 * 60_000;

const text = (markdown: string) => toPlainText(markdown).trim();

function describe(card: Card) {
	return {
		id: card.id,
		prompt: text(card.prompt),
		answer: text(getChosenAnswer(card)?.text ?? ''),
		tags: card.tags
	};
}

let running = false;

type Budget = { day: string; used: number };

const today = () => new Date().toLocaleDateString('sv');

async function batchesLeft() {
	const budget = await getMeta<Budget>('tagBudget');
	return budget?.day === today() ? BATCHES_PER_DAY - budget.used : BATCHES_PER_DAY;
}

async function spendBatch() {
	const used = BATCHES_PER_DAY - (await batchesLeft()) + 1;
	await setMeta('tagBudget', { day: today(), used });
}

// Looks at cards batch by batch until none are left, the day's batches are used, or the model
// can't be reached, when the next round tries again. Returns how many cards it looked at.
export async function suggestTagsInBackground() {
	if (running) return 0;
	running = true;
	let looked = 0;
	try {
		while ((await batchesLeft()) > 0) {
			const { vocabulary, cards } = await tagsToSuggest(BATCH);
			// With no tags in use there is nothing to choose from.
			if (!vocabulary.length || !cards.length) break;
			await spendBatch();
			const guesses = await suggestTags(vocabulary, cards.map(describe));
			if (!guesses) break;
			const byId = new Map(guesses.map((guess) => [guess.id, guess.tags]));
			await recordTagGuesses(
				cards.map((card) => ({
					cardId: card.id,
					tags: (byId.get(card.id) ?? []).filter((tag) => !card.tags.includes(tag))
				}))
			);
			looked += cards.length;
		}
	} finally {
		running = false;
	}
	return looked;
}

let started = false;

// Syncs first, so suggestions another device has already made are in the log before this one
// asks again. Idle while the page is hidden.
export function startAutoTag() {
	if (started) return;
	started = true;
	const round = async () => {
		if (document.visibilityState !== 'visible') return;
		await syncNow();
		await suggestTagsInBackground().catch(() => 0);
	};
	setTimeout(() => void round(), FIRST_AFTER_MS);
	setInterval(() => void round(), EVERY_MS);
}
