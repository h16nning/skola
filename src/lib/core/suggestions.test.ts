import { describe, expect, it } from 'vitest';
import { foldEvents, foldSuggestions } from './project';
import { suggestionGroups } from './suggestions';
import { SUGGESTIONS_ID, type Card, type CardEvent, type TagGuess } from './types';

let n = 0;
const nextId = () => `e${String(++n).padStart(4, '0')}`;

const suggested = (judged: TagGuess[], at: number): CardEvent => ({
	id: nextId(),
	cardId: SUGGESTIONS_ID,
	at,
	type: 'tags_suggested',
	judged
});

const dismissed = (items: TagGuess[], at: number): CardEvent => ({
	id: nextId(),
	cardId: SUGGESTIONS_ID,
	at,
	type: 'tags_dismissed',
	dismissed: items
});

function card(id: string, tags: string[] = [], retired = false): Card {
	const events: CardEvent[] = [
		{
			id: nextId(),
			cardId: id,
			at: 1,
			type: 'card_created',
			prompt: id,
			answer: null,
			tags,
			parentId: null
		}
	];
	if (retired) events.push({ id: nextId(), cardId: id, at: 2, type: 'card_edited', retired: true });
	return foldEvents(events)!;
}

describe('foldSuggestions', () => {
	it('keeps every card looked at, with none found for most', () => {
		const folded = foldSuggestions([
			suggested(
				[
					{ cardId: 'a', tags: ['bio'] },
					{ cardId: 'b', tags: [] }
				],
				1
			)
		]);
		expect([...folded.judged]).toEqual(['a', 'b']);
		expect(folded.suggested.get('a')).toEqual(['bio']);
	});

	it('takes the latest pass over a card, whatever order the events arrive in', () => {
		const first = suggested([{ cardId: 'a', tags: ['bio'] }], 1);
		const second = suggested([{ cardId: 'a', tags: ['chem'] }], 2);
		expect(foldSuggestions([second, first]).suggested.get('a')).toEqual(['chem']);
		expect(foldSuggestions([first, second]).suggested.get('a')).toEqual(['chem']);
	});

	it('holds a dismissal even for a suggestion made after it', () => {
		const turnedDown = dismissed([{ cardId: 'a', tags: ['bio'] }], 1);
		const late = suggested([{ cardId: 'a', tags: ['bio'] }], 2);
		const folded = foldSuggestions([late, turnedDown]);
		expect(folded.dismissed.get('a')).toEqual(new Set(['bio']));
	});

	it('leaves cards alone: the events fold to no card', () => {
		expect(foldEvents([suggested([{ cardId: 'a', tags: ['bio'] }], 1)])).toBeUndefined();
	});
});

describe('suggestionGroups', () => {
	const inUse = new Set(['bio', 'chem', 'bio/zelle']);

	it('groups cards by tag, the biggest group first', () => {
		const suggestions = foldSuggestions([
			suggested(
				[
					{ cardId: 'a', tags: ['chem'] },
					{ cardId: 'b', tags: ['bio', 'chem'] },
					{ cardId: 'c', tags: ['chem'] }
				],
				1
			)
		]);
		const groups = suggestionGroups(suggestions, [card('a'), card('b'), card('c')], inUse);
		expect(groups.map((g) => [g.tag, g.cards.map((c) => c.id)])).toEqual([
			['chem', ['a', 'b', 'c']],
			['bio', ['b']]
		]);
	});

	it('closes a suggestion once the card has the tag, or one under it', () => {
		const suggestions = foldSuggestions([
			suggested(
				[
					{ cardId: 'a', tags: ['bio'] },
					{ cardId: 'b', tags: ['bio'] }
				],
				1
			)
		]);
		const groups = suggestionGroups(
			suggestions,
			[card('a', ['bio']), card('b', ['bio/zelle'])],
			inUse
		);
		expect(groups).toEqual([]);
	});

	it('leaves out dismissed tags, retired cards and tags no longer in use', () => {
		const suggestions = foldSuggestions([
			suggested(
				[
					{ cardId: 'a', tags: ['bio'] },
					{ cardId: 'b', tags: ['bio'] },
					{ cardId: 'c', tags: ['gone'] }
				],
				1
			),
			dismissed([{ cardId: 'a', tags: ['bio'] }], 2)
		]);
		const cards = [card('a'), card('b', [], true), card('c')];
		expect(suggestionGroups(suggestions, cards, inUse)).toEqual([]);
	});
});
