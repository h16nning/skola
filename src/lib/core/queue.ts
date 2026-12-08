import type { Card } from './types';

export const SESSION_GAP_MS = 30 * 60_000;

// Written in one sitting, or split or extended from one another.
export function related(a: Card, b: Card) {
	return (
		Math.abs(a.createdAt - b.createdAt) < SESSION_GAP_MS ||
		a.parentId === b.id ||
		b.parentId === a.id ||
		(a.parentId !== null && a.parentId === b.parentId)
	);
}

const topics = (card: Card) => [...new Set(card.tags.map((tag) => tag.split('/')[0]))];

function shuffle<T>(items: T[], random: () => number) {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
}

// Each next card comes from the topic with the most cards left, so no topic is
// saved up for the end.
export function interleave(cards: readonly Card[], random = Math.random) {
	const left = shuffle([...cards], random);
	const count = new Map<string, number>();
	for (const card of left)
		for (const topic of topics(card)) count.set(topic, (count.get(topic) ?? 0) + 1);
	const remaining = (card: Card) => Math.max(0, ...topics(card).map((t) => count.get(t)!));

	const order: Card[] = [];
	while (left.length) {
		const last = order.at(-1);
		const lastTopics = new Set(last ? topics(last) : []);
		const sameTopic = (card: Card) => topics(card).some((topic) => lastTopics.has(topic));
		const fits = (strict: boolean) =>
			left.filter((card) => !last || (!related(card, last) && !(strict && sameTopic(card))));
		const candidates = [fits(true), fits(false), left].find((list) => list.length)!;
		const next = candidates.reduce((best, card) =>
			remaining(card) > remaining(best) ? card : best
		);
		order.push(next);
		left.splice(left.indexOf(next), 1);
		for (const topic of topics(next)) count.set(topic, count.get(topic)! - 1);
	}
	return order;
}
