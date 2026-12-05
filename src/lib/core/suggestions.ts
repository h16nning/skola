import { isWithin } from '../tags';
import type { Suggestions } from './project';
import type { Card } from './types';

export type SuggestionGroup = { tag: string; cards: Card[] };

// What the model suggests and nobody has answered: for each tag, the cards it would go on,
// the tag with the most cards first. A suggestion is closed once the card has the tag (or one
// nested under it), once it was dismissed, or once the tag is no longer one in use, as after
// a rename or a delete. Retired cards are left alone.
export function suggestionGroups(
	suggestions: Suggestions,
	cards: readonly Card[],
	tagsInUse: ReadonlySet<string>
): SuggestionGroup[] {
	const groups = new Map<string, Card[]>();
	for (const card of cards) {
		if (card.retired) continue;
		const dismissed = suggestions.dismissed.get(card.id);
		for (const tag of suggestions.suggested.get(card.id) ?? []) {
			if (!tagsInUse.has(tag) || dismissed?.has(tag)) continue;
			if (card.tags.some((has) => isWithin(has, tag))) continue;
			groups.set(tag, [...(groups.get(tag) ?? []), card]);
		}
	}
	return [...groups]
		.map(([tag, list]) => ({ tag, cards: list }))
		.sort((a, b) => b.cards.length - a.cards.length || a.tag.localeCompare(b.tag));
}
