import type { Effort } from './core/types';

export type EffortTracker = ReturnType<typeof trackEffort>;

export function trackEffort(start = Date.now()) {
	let first: number | null = null;
	let last = start;
	let longestPause = 0;
	let typed = 0;
	let deleted = 0;

	return {
		input(event: InputEvent, at = Date.now()) {
			if (event.inputType.startsWith('insert')) typed += event.data?.length ?? 1;
			else if (event.inputType.startsWith('delete')) deleted += 1;
			else return;
			if (first === null) first = at;
			else longestPause = Math.max(longestPause, at - last);
			last = at;
		},
		result(): Effort | undefined {
			if (first === null) return undefined;
			return { firstKeyMs: first - start, longestPauseMs: longestPause, typed, deleted };
		}
	};
}
