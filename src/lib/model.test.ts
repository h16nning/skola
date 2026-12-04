import { describe, expect, it } from 'vitest';
import {
	answerParts,
	checkAnswer,
	checkLine,
	planCheck,
	planLine,
	sameText,
	spellingLine
} from './model';

describe('sameText', () => {
	it('ignores case, punctuation and spacing', () => {
		expect(sameText('Four.', 'four')).toBe(true);
		expect(sameText('linker  Ventrikel', 'Linker Ventrikel!')).toBe(true);
	});

	it('keeps endings apart, since they may be what the card asks for', () => {
		expect(sameText('Kammer', 'Kammern')).toBe(false);
	});
});

describe('without a model', () => {
	it('answers nothing and says so', async () => {
		expect(await checkAnswer('Capital of France?', 'Paris', 'Lyon')).toBeNull();
	});
});

describe('answerParts', () => {
	it('splits a written list but keeps decimal commas', () => {
		expect(answerParts('Stase, Endothelschaden und Hyperkoagulabilität')).toEqual([
			'Stase',
			'Endothelschaden',
			'Hyperkoagulabilität'
		]);
		expect(answerParts('3,5–5,0 mmol/l')).toEqual(['3,5–5,0 mmol/l']);
		expect(answerParts('- one\n- two')).toEqual(['one', 'two']);
	});
});

describe('checkLine', () => {
	const virchow = 'Stase, Endothelschaden, Hyperkoagulabilität';

	it('says same, or doubts it for an answer with fewer parts', () => {
		const same = { verdict: 'same', missing: [] } as const;
		expect(checkLine(same, 'linker Ventrikel', 'die linke Kammer')).toBe(
			'Same meaning, in other words.'
		);
		expect(checkLine(same, virchow, 'Stase und Endothelschaden')).toBe(
			'Close, but a part may be missing.'
		);
	});

	it('names missing parts the reference has and the answer lacks', () => {
		const check = { verdict: 'incomplete', missing: ['Hyperkoagulabilität'] } as const;
		expect(checkLine(check, virchow, 'Stase und Endothelschaden')).toBe(
			'Missing: Hyperkoagulabilität'
		);
	});

	it('names no part it cannot bear out', () => {
		const typed = { verdict: 'incomplete', missing: ['Stase', 'Endothelschaden'] } as const;
		expect(checkLine(typed, virchow, 'Hyperkoagulabilität, Endothelschaden und Stase')).toBe(
			'Part of it seems to be missing.'
		);
		const all = { verdict: 'incomplete', missing: ['3,5–5,0 mmol/l'] } as const;
		expect(checkLine(all, '3,5–5,0 mmol/l', '3,5 bis 5 mmol pro Liter')).toBe(
			'Part of it seems to be missing.'
		);
	});

	it('says when the answer is wrong, and nothing without a verdict', () => {
		expect(checkLine({ verdict: 'wrong', missing: [] }, 'Protamin', 'Vitamin K')).toBe(
			'Not what the card says.'
		);
		expect(checkLine(null, 'Protamin', 'Vitamin K')).toBe('');
	});
});

describe('spellingLine', () => {
	it('names a slip of spelling, swapped letters included', () => {
		expect(spellingLine('Plasmodium falciparum', 'Plasmodium flaciparum')).toBe(
			'Spelled falciparum, not flaciparum.'
		);
		expect(spellingLine('Kammern', 'Kammer')).toBe('Spelled Kammern, not Kammer.');
		expect(spellingLine('Acetylcystein', 'Acetylcystin')).toBe(
			'Spelled Acetylcystein, not Acetylcystin.'
		);
	});

	it('leaves other words and other answers to the model', () => {
		expect(spellingLine('Plasmodium falciparum', 'Plasmodium vivax')).toBe('');
		expect(spellingLine('linker Ventrikel', 'rechter Ventrikel')).toBe('');
		expect(spellingLine('Protamin', 'Vitamin K')).toBe('');
		expect(spellingLine('Ca', 'Na')).toBe('');
		expect(spellingLine('Protamin', 'Protamin')).toBe('');
	});
});

describe('planCheck', () => {
	const lungs = 'Rippenserienfrakturen\nObstruktive Atemwegserkrankungen\nZwerchfelllähmung';

	it('asks the model only about the parts of a list that differ', () => {
		expect(
			planCheck(
				lungs,
				'Zwerchfelllähmung\nOBstruktive Ventilationsstörungen\nRippenserienfrakturen'
			)
		).toEqual({
			reference: 'Obstruktive Atemwegserkrankungen',
			typed: 'OBstruktive Ventilationsstörungen',
			ofMany: true
		});
	});

	it('settles a list in any order, with slips of spelling, without the model', () => {
		expect(
			planCheck(
				'Stase, Endothelschaden, Hyperkoagulabilität',
				'Hyperkoagulabilität, Stase und Endothelschaden'
			)
		).toEqual({
			line: 'Same as the card.'
		});
		expect(
			planCheck(
				'Stase, Endothelschaden, Hyperkoagulabilität',
				'Stase, Endothelschadn, Hyperkoagulabilität'
			)
		).toEqual({
			line: 'Spelled Endothelschaden, not Endothelschadn.'
		});
		expect(
			planCheck('Stase, Endothelschaden, Hyperkoagulabilität', 'Stase und Endothelschaden')
		).toEqual({
			line: 'Missing: Hyperkoagulabilität.'
		});
	});

	it('leaves a single answer whole', () => {
		expect(planCheck('Protamin', 'Vitamin K')).toEqual({
			reference: 'Protamin',
			typed: 'Vitamin K',
			ofMany: false
		});
		expect(planCheck('Plasmodium falciparum', 'Plasmodium flaciparum')).toEqual({
			line: 'Spelled falciparum, not flaciparum.'
		});
	});

	it('names the differing part when the model finds it wrong', () => {
		const plan = planCheck(lungs, 'Rippenserienfrakturen\nAsthma\nZwerchfelllähmung');
		expect(planLine(plan, { verdict: 'wrong', missing: [] })).toBe(
			'Differs from the card: Obstruktive Atemwegserkrankungen'
		);
		expect(planLine(plan, { verdict: 'same', missing: [] })).toBe('Same meaning, in other words.');
	});
});
