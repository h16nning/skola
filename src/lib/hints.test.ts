import { describe, expect, it } from 'vitest';
import { closestCard, givesAway, isList, writingHint } from './hints';
import { foldEvents } from './core/project';
import type { Card } from './core/types';

const card = (id: string, prompt: string, answer: string, retired = false): Card => ({
	...foldEvents([
		{
			id: `${id}-c`,
			cardId: id,
			at: 1,
			type: 'card_created',
			prompt,
			answer,
			tags: [],
			parentId: null
		}
	])!,
	retired: retired ? 1 : 0
});

const cards = [
	card('kidney', 'Where does glomerular filtration happen?', 'In the glomerulum of the kidney'),
	card('heart', 'How many chambers does the heart have?', 'Four'),
	card('lung', 'What exchanges gas in the lung?', 'The alveoli')
];

describe('isList', () => {
	it('spots list lines and short comma-separated items', () => {
		expect(isList('- one\n- two\n- three')).toBe(true);
		expect(isList('1. one\n2. two\n3. three')).toBe(true);
		expect(isList('fever, rash, cough, fatigue')).toBe(true);
	});

	it('leaves sentences with commas alone', () => {
		expect(isList('In the kidney, which filters blood, the glomerulum does the work.')).toBe(false);
		expect(isList('- one\n- two')).toBe(false);
	});
});

describe('closestCard', () => {
	it('finds a card about the same thing', () => {
		const draft = { prompt: 'What filters in the glomerulum?', answer: 'Kidney filtration' };
		expect(closestCard(draft, cards)?.id).toBe('kidney');
	});

	it('finds nothing for an unrelated draft or a retired card', () => {
		expect(closestCard({ prompt: 'Capital of France?', answer: 'Paris' }, cards)).toBeUndefined();
		const retired = [card('old', 'Where does glomerular filtration happen?', 'Kidney', true)];
		expect(
			closestCard({ prompt: 'Where does glomerular filtration happen?', answer: '' }, retired)
		).toBeUndefined();
	});
});

describe('writingHint', () => {
	it('says nothing about a short, single question', () => {
		expect(writingHint({ prompt: 'Capital of France?', answer: 'Paris' }, cards)).toBeNull();
	});

	it('names two questions in one prompt', () => {
		const hint = writingHint({ prompt: 'What is X? And why?', answer: 'Y' }, cards);
		expect(hint?.text).toMatch(/Two questions/);
	});

	it('names a list', () => {
		expect(
			writingHint({ prompt: 'Signs?', answer: 'fever, rash, cough, fatigue' }, [])?.text
		).toMatch(/Lists/);
	});

	it('names a long answer', () => {
		const answer = Array.from({ length: 25 }, (_, i) => `word${i}`).join(' ');
		expect(writingHint({ prompt: 'Explain?', answer }, [])?.text).toMatch(/Long answers/);
	});

	it('puts a close card first', () => {
		const hint = writingHint(
			{ prompt: 'Where does glomerular filtration happen? Why?', answer: 'Kidney glomerulum' },
			cards
		);
		expect(hint?.card?.id).toBe('kidney');
	});
});

describe('givesAway', () => {
	it('finds an answer whose words are all in the prompt', () => {
		expect(
			givesAway({
				prompt: 'Wirkmechanismus von Metformin (hemmt Gluconeogenese)?',
				answer: 'hemmt Gluconeogenese'
			})
		).toBe(true);
	});

	it('leaves an answer the prompt does not hold', () => {
		expect(givesAway({ prompt: 'Antidot bei Heparin?', answer: 'Protamin' })).toBe(false);
		expect(givesAway({ prompt: 'Antidot bei Heparin?', answer: '' })).toBe(false);
	});
});

describe('writingHint with a reading', () => {
	const reading = { issue: 'none', definition: false, changes: false } as const;

	it('passes on the model’s issue', () => {
		expect(
			writingHint({ prompt: 'Ist Metformin ein Biguanid?', answer: 'Ja' }, [], undefined, {
				...reading,
				issue: 'yesNo'
			})?.text
		).toMatch(/Yes or no/);
	});

	it('suggests the other way round for a definition last', () => {
		expect(
			writingHint(
				{ prompt: 'Was bedeutet Tachykardie?', answer: 'Herzfrequenz über 100/min' },
				[],
				undefined,
				{ ...reading, definition: true }
			)?.text
		).toMatch(/other way round/);
	});
});
