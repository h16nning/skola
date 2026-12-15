import { retrievability } from './scheduler';
import { atStartOfStudyDay } from './time';
import type { Card } from './types';

// How many cards from a backlog a day takes on, on top of the cards that fall due that day.
export const CATCH_UP_PER_DAY = 50;

// A reviewed card that fell due on an earlier study day and is still waiting.
export const isBehind = (card: Card, now: number) =>
	card.reps > 0 && card.dueAt < atStartOfStudyDay(now);

// After a break, a day starts in comeback when more cards are behind than one day takes on.
export const needsComeback = (cards: readonly Card[], now: number) =>
	cards.filter((card) => !card.retired && isBehind(card, now)).length > CATCH_UP_PER_DAY;

// In comeback, new cards wait and only `room` of the cards behind come today: those most
// likely still known, since they are cheap to keep and the forgotten ones lose little by waiting.
export function comebackRound(due: readonly Card[], room: number, now: number) {
	const behind = due.filter((card) => isBehind(card, now));
	const recall = new Map(behind.map((card) => [card.id, retrievability(card, now) ?? 0]));
	const taken = behind
		.sort((a, b) => recall.get(b.id)! - recall.get(a.id)!)
		.slice(0, Math.max(0, room));
	const current = due.filter((card) => card.reps > 0 && !isBehind(card, now));
	return { cards: [...current, ...taken], behind: behind.length - taken.length };
}

export const daysToCatchUp = (behind: number) => Math.ceil(behind / CATCH_UP_PER_DAY);
