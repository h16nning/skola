import { describe, expect, it } from 'vitest';
import { trackEffort } from './effort';

const input = (inputType: string, data: string | null = null) =>
	({ inputType, data }) as InputEvent;

describe('trackEffort', () => {
	it('measures nothing until something is typed', () => {
		expect(trackEffort(0).result()).toBeUndefined();
	});

	it('measures the first key, the longest pause and the corrections', () => {
		const tracker = trackEffort(0);
		tracker.input(input('insertText', 'a'), 3_000);
		tracker.input(input('insertText', 'b'), 3_500);
		tracker.input(input('deleteContentBackward'), 8_500);
		tracker.input(input('insertText', 'c'), 9_000);
		expect(tracker.result()).toEqual({
			firstKeyMs: 3_000,
			longestPauseMs: 5_000,
			typed: 3,
			deleted: 1
		});
	});

	it('ignores formatting', () => {
		const tracker = trackEffort(0);
		tracker.input(input('formatBold'), 1_000);
		expect(tracker.result()).toBeUndefined();
	});
});
